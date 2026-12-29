import type {
  AiAction, NewScheduleInput, NewTaskInput, Reminder, ScheduleItem, SchedulePatch, Snapshot, Task, TaskList,
  TaskPatch, User, UserSettings,
} from '../types'
import type { AuthService, Backend, DataService } from './types'
import { CODE_LENGTH, ServiceError } from './types'
import { TERMS_VERSION } from '../lib/terms'
import { checkListName, checkTaskText } from '../lib/validation'
import { localAssistant } from './assistantLocal'
import { withDemoModel } from './assistantDemoAi'

/**
 * Demo mode: everything lives in this browser's localStorage so the app can be tried
 * without a Supabase project. It is clearly labelled in the UI and never used in production.
 */

const USERS_KEY = 'taskflow.demo.users'
const SESSION_KEY = 'taskflow.demo.session'
const dataKey = (uid: string) => `taskflow.demo.data.${uid}`

interface StoredUser extends User {
  hash: string
}

const publicUser = (u: StoredUser): User => ({
  id: u.id, email: u.email, created_at: u.created_at, terms_version: u.terms_version, terms_accepted_at: u.terms_accepted_at,
})
const MUST_ACCEPT = 'Accept the Terms of Service to create an account'

// Links for forgotten passwords: a long random token in the link, one per email, good for an hour and for one use.
// Only an email that has an account gets one. Demo mode has no mail server, so the panel shows the link on screen and says so.
const RESET_KEY = 'taskflow.demo.resets'
const RESET_LIFETIME_MS = 60 * 60 * 1000
interface Reset { email: string; expires: number }
function readResets(): Record<string, Reset> {
  try {
    return JSON.parse(localStorage.getItem(RESET_KEY) ?? '{}')
  } catch {
    return {}
  }
}
const writeResets = (r: Record<string, Reset>) => localStorage.setItem(RESET_KEY, JSON.stringify(r))
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

/** The link that would have been emailed, for the demo panel to show. Null if the email has no account, or the link was used or has expired. */
export function peekDemoResetLink(email: string): string | null {
  const key = email.trim().toLowerCase()
  const found = Object.entries(readResets()).find(([, r]) => r.email === key && Date.now() <= r.expires)
  return found ? `${window.location.origin}/reset-password?token=${found[0]}` : null
}

// Accounts that have signed up but not yet entered their emailed code. They cannot log in until they do.
const PENDING_KEY = 'taskflow.demo.pending'
const CODE_LIFETIME_MS = 10 * 60 * 1000
const MAX_WRONG_CODES = 5
interface Pending { user: StoredUser; code: string; expires: number; wrong: number }

function readPending(): Record<string, Pending> {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}')
  } catch {
    return {}
  }
}
const writePending = (p: Record<string, Pending>) => localStorage.setItem(PENDING_KEY, JSON.stringify(p))
const pendingKey = (email: string) => email.trim().toLowerCase()

function newCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** CODE_LENGTH
  return String(n).padStart(CODE_LENGTH, '0')
}

/**
 * Demo mode has no mail server, so no email can be sent. The sign-up panel shows the code on screen instead and says so.
 * (Online, the code only ever arrives by email.)
 */
export function peekDemoCode(email: string): string | null {
  return readPending()[pendingKey(email)]?.code ?? null
}

// A phone number waiting for the code emailed to its owner, one per account.
const PHONE_KEY = 'taskflow.demo.phonecode'
interface PhonePending { phone: string; code: string; expires: number; wrong: number }
function readPhoneCodes(): Record<string, PhonePending> {
  try {
    return JSON.parse(localStorage.getItem(PHONE_KEY) ?? '{}')
  } catch {
    return {}
  }
}
const writePhoneCodes = (p: Record<string, PhonePending>) => localStorage.setItem(PHONE_KEY, JSON.stringify(p))

/** Demo mode has no mail server, so the page shows the code for a phone number on screen and says so, as it does at sign-up. */
export function peekPhoneCode(userId: string): string | null {
  return readPhoneCodes()[userId]?.code ?? null
}

const uid = () => crypto.randomUUID()
const nowIso = () => new Date().toISOString()

async function hash(password: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`taskflow-demo:${password}`))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

function readUsers(): StoredUser[] {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]')
  } catch {
    return []
  }
}

export const DEMO_EMAIL = 'demo@taskflow.test'
export const DEMO_PASSWORD = 'TaskFlow-demo-1'

const listeners = new Set<(u: User | null) => void>()
const emit = (u: User | null) => listeners.forEach((l) => l(u))

async function ensureDemoUser(): Promise<void> {
  const users = readUsers()
  if (users.some((u) => u.email === DEMO_EMAIL)) return
  const user: StoredUser = { id: uid(), email: DEMO_EMAIL, hash: await hash(DEMO_PASSWORD), created_at: nowIso() }
  localStorage.setItem(USERS_KEY, JSON.stringify([...users, user]))
  localStorage.setItem(dataKey(user.id), JSON.stringify(seed()))
}

function at(dayOffset: number, h: number, m = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

function seed(): Snapshot {
  const home: TaskList = { id: uid(), name: 'Home and errands', created_at: nowIso() }
  const work: TaskList = { id: uid(), name: 'Website launch', created_at: nowIso() }
  const mk = (list_id: string, text: string, extra: Partial<Task> = {}): Task => ({
    id: uid(), list_id, text, is_completed: false, completed_at: null, due_at: null, priority: null, created_at: nowIso(), ...extra,
  })
  // Sample tasks are backdated so the productivity chart has a realistic spread.
  const made = (n: number) => ({ created_at: at(-n, 9) })
  const done = (n: number, created = n + 2) => ({ ...made(created), is_completed: true, completed_at: at(-n, 16) })
  const tasks: Task[] = [
    mk(work.id, 'Finish the pricing page copy', { ...made(2), due_at: at(0, 15), priority: 'high' }),
    mk(work.id, 'Send the invoice to Marlow Studio', { ...made(4), due_at: at(-1, 12), priority: 'medium' }),
    mk(work.id, 'Review analytics setup', { ...made(1), due_at: at(2, 11), priority: 'low' }),
    mk(work.id, 'Write the launch announcement', { ...done(1, 5), priority: 'medium' }),
    mk(work.id, 'Choose the final logo', done(3)),
    mk(home.id, 'Call Sandra about Friday dinner', { ...made(3), due_at: at(0, 18) }),
    mk(home.id, 'Visit the bank', { ...made(2), due_at: at(1, 10), priority: 'medium' }),
    mk(home.id, 'Book the car service', made(5)),
    mk(home.id, 'Buy a birthday card', done(2)),
    mk(home.id, 'Renew library books', done(5, 6)),
  ]
  return {
    lists: [work, home],
    tasks,
    schedule: [
      { id: uid(), title: 'Dentist', kind: 'appointment', starts_at: at(0, 13), ends_at: at(0, 14), task_id: null, source: 'user' },
      { id: uid(), title: 'Call with Marlow Studio', kind: 'appointment', starts_at: at(1, 14), ends_at: at(1, 14, 30), task_id: null, source: 'user' },
    ],
    reminders: [{ id: uid(), task_id: tasks[0].id, title: 'Finish the pricing page copy', remind_at: at(0, 14, 30), status: 'pending' }],
    settings: { display_name: 'Demo user', browser_notifications: false, day_start: '09:00', day_end: '17:00' },
    actions: [],
  }
}

const auth: AuthService = {
  async getUser() {
    await ensureDemoUser()
    const id = localStorage.getItem(SESSION_KEY)
    const u = readUsers().find((x) => x.id === id)
    return u ? publicUser(u) : null
  },
  onChange(cb) {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  },
  async register(email, password, acceptedTerms) {
    if (!acceptedTerms) throw new ServiceError(MUST_ACCEPT)
    await ensureDemoUser()
    if (readUsers().some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new ServiceError('An account with this email already exists')
    }
    const user: StoredUser = {
      id: uid(), email, hash: await hash(password), created_at: nowIso(), terms_version: TERMS_VERSION, terms_accepted_at: nowIso(),
    }
    // Signing up again with the same email before confirming simply starts over with the new details.
    writePending({ ...readPending(), [pendingKey(email)]: { user, code: newCode(), expires: Date.now() + CODE_LIFETIME_MS, wrong: 0 } })
  },
  async confirmEmail(email, code) {
    // No robot check here: there is no server to run one. Only the online version has it.
    const all = readPending()
    const key = pendingKey(email)
    const p = all[key]
    if (!p) throw new ServiceError('There is no sign-up waiting for this email. Create your account first', 'invalid_code')
    if (Date.now() > p.expires) throw new ServiceError('That code has expired. Ask for a new one', 'invalid_code')
    if (p.wrong >= MAX_WRONG_CODES) throw new ServiceError('Too many wrong codes. Ask for a new one', 'invalid_code')
    if (code.trim() !== p.code) {
      p.wrong += 1
      writePending(all)
      throw new ServiceError(p.wrong >= MAX_WRONG_CODES ? 'Too many wrong codes. Ask for a new one' : 'That code is not right. Check it and try again', 'invalid_code')
    }
    const users = readUsers()
    if (users.some((u) => u.email.toLowerCase() === key)) throw new ServiceError('An account with this email already exists')
    localStorage.setItem(USERS_KEY, JSON.stringify([...users, p.user]))
    localStorage.setItem(
      dataKey(p.user.id),
      JSON.stringify({ lists: [], tasks: [], schedule: [], reminders: [], actions: [],
        settings: { display_name: null, browser_notifications: false, day_start: '09:00', day_end: '17:00' } } satisfies Snapshot),
    )
    delete all[key]
    writePending(all)
    localStorage.setItem(SESSION_KEY, p.user.id)
    const pub = publicUser(p.user)
    emit(pub)
    return pub
  },
  async resendCode(email) {
    const all = readPending()
    const p = all[pendingKey(email)]
    if (!p) throw new ServiceError('There is no sign-up waiting for this email. Create your account first')
    all[pendingKey(email)] = { ...p, code: newCode(), expires: Date.now() + CODE_LIFETIME_MS, wrong: 0 }
    writePending(all)
  },
  async login(email, password) {
    await ensureDemoUser()
    const u = readUsers().find((x) => x.email.toLowerCase() === email.toLowerCase())
    if (!u) {
      // Right password but the emailed code was never entered: the account exists, it just is not confirmed yet.
      const p = readPending()[pendingKey(email)]
      if (p && p.user.hash === (await hash(password))) throw new ServiceError('Confirm your email to log in', 'email_not_confirmed')
    }
    if (!u || u.hash !== (await hash(password))) throw new ServiceError('Email or password is incorrect')
    localStorage.setItem(SESSION_KEY, u.id)
    const pub = publicUser(u)
    emit(pub)
    return pub
  },
  async requestPasswordReset(email) {
    await ensureDemoUser()
    const key = email.trim().toLowerCase()
    if (!readUsers().some((u) => u.email.toLowerCase() === key)) return // nothing is made, and nothing says so
    // Asking again replaces the link: an older one stops working.
    const kept = Object.fromEntries(Object.entries(readResets()).filter(([, r]) => r.email !== key))
    writeResets({ ...kept, [newToken()]: { email: key, expires: Date.now() + RESET_LIFETIME_MS } })
  },
  async checkResetLink(token) {
    const r = token ? readResets()[token] : undefined
    return Boolean(r) && Date.now() <= r!.expires
  },
  async resetPassword(newPassword, token) {
    const all = readResets()
    const r = token ? all[token] : undefined
    if (!token || !r || Date.now() > r.expires) throw new ServiceError('This link has expired or was already used. Ask for a new one', 'invalid_link')
    if (newPassword.length < 8) throw new ServiceError('Use at least 8 characters')
    const users = readUsers()
    const me = users.find((u) => u.email.toLowerCase() === r.email)
    if (!me) throw new ServiceError('This link has expired or was already used. Ask for a new one', 'invalid_link')
    me.hash = await hash(newPassword)
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users))
    } catch {
      throw new ServiceError('Could not save: browser storage is full or blocked')
    }
    delete all[token]
    writeResets(all) // the link is spent
  },
  async signInWithProvider(provider) {
    // There is no server here to talk to Google or Discord, and pretending would be a lie.
    const name = { google: 'Google', discord: 'Discord' }[provider]
    throw new ServiceError(`Signing in with ${name} needs the online version of Taskflo (Supabase). In demo mode, use your email and password or the demo account.`)
  },
  async logout() {
    localStorage.removeItem(SESSION_KEY)
    emit(null)
  },
  async changeEmail(password, newEmail) {
    const users = readUsers()
    const me = users.find((x) => x.id === localStorage.getItem(SESSION_KEY))
    if (!me) throw new ServiceError('Sign in again to change your email')
    if (me.hash !== (await hash(password))) throw new ServiceError('Your password is incorrect')
    const email = newEmail.trim()
    if (email.toLowerCase() === me.email.toLowerCase()) throw new ServiceError('That is already your email')
    if (users.some((u) => u.id !== me.id && u.email.toLowerCase() === email.toLowerCase()) || readPending()[pendingKey(email)]) {
      throw new ServiceError('An account with this email already exists')
    }
    me.email = email
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users))
    } catch {
      throw new ServiceError('Could not save: browser storage is full or blocked')
    }
    emit(publicUser(me))
    return 'done'
  },
  async sendPhoneCode(phone) {
    const me = readUsers().find((x) => x.id === localStorage.getItem(SESSION_KEY))
    if (!me) throw new ServiceError('Sign in again to confirm your phone number')
    try {
      writePhoneCodes({ ...readPhoneCodes(), [me.id]: { phone, code: newCode(), expires: Date.now() + CODE_LIFETIME_MS, wrong: 0 } })
    } catch {
      throw new ServiceError('Could not send a code: browser storage is full or blocked')
    }
  },
  async confirmPhoneCode(phone, code) {
    const me = readUsers().find((x) => x.id === localStorage.getItem(SESSION_KEY))
    if (!me) throw new ServiceError('Sign in again to confirm your phone number')
    const all = readPhoneCodes()
    const p = all[me.id]
    if (!p || p.phone !== phone) throw new ServiceError('There is no code waiting for this number. Ask for a new one', 'invalid_code')
    if (Date.now() > p.expires) throw new ServiceError('That code has expired. Ask for a new one', 'invalid_code')
    if (p.wrong >= MAX_WRONG_CODES) throw new ServiceError('Too many wrong codes. Ask for a new one', 'invalid_code')
    if (code.trim() !== p.code) {
      p.wrong += 1
      writePhoneCodes(all)
      throw new ServiceError(p.wrong >= MAX_WRONG_CODES ? 'Too many wrong codes. Ask for a new one' : 'That code is not right. Check it and try again', 'invalid_code')
    }
    delete all[me.id] // a code works once
    writePhoneCodes(all)
  },
  async deleteAccount(password) {
    const users = readUsers()
    const me = users.find((x) => x.id === localStorage.getItem(SESSION_KEY))
    if (!me) throw new ServiceError('Sign in again to delete your account')
    if (me.hash !== (await hash(password))) throw new ServiceError('Your password is incorrect')
    // Everything this browser keeps for the person goes: the account, its data, and what the chat and the device settings saved.
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users.filter((u) => u.id !== me.id)))
    } catch {
      throw new ServiceError('Could not delete: browser storage is full or blocked')
    }
    for (const store of [localStorage, sessionStorage]) {
      const mine: string[] = []
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i)
        if (k?.endsWith(`.${me.id}`)) mine.push(k)
      }
      mine.forEach((k) => store.removeItem(k))
    }
    writePhoneCodes(Object.fromEntries(Object.entries(readPhoneCodes()).filter(([id]) => id !== me.id)))
    localStorage.removeItem(SESSION_KEY)
    emit(null)
  },
  async changePassword(current, next) {
    const users = readUsers()
    const me = users.find((x) => x.id === localStorage.getItem(SESSION_KEY))
    if (!me) throw new ServiceError('Sign in again to change your password')
    if (me.hash !== (await hash(current))) throw new ServiceError('Your current password is incorrect')
    if (next.length < 8) throw new ServiceError('Use at least 8 characters')
    me.hash = await hash(next)
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users))
    } catch {
      throw new ServiceError('Could not save: browser storage is full or blocked')
    }
  },
}

export function demoData(userId: string): DataService {
  const read = (): Snapshot => {
    const raw = localStorage.getItem(dataKey(userId))
    if (!raw) throw new ServiceError('No data found for this account')
    return JSON.parse(raw) as Snapshot
  }
  const write = (s: Snapshot) => {
    try {
      localStorage.setItem(dataKey(userId), JSON.stringify(s))
    } catch {
      throw new ServiceError('Could not save: browser storage is full or blocked')
    }
  }
  const mutate = <T,>(fn: (s: Snapshot) => T): T => {
    const s = read()
    const result = fn(s)
    write(s)
    return result
  }
  const need = <T extends { id: string }>(arr: T[], id: string, what: string): T => {
    const found = arr.find((x) => x.id === id)
    if (!found) throw new ServiceError(`That ${what} no longer exists`)
    return found
  }

  return {
    async load() {
      return read()
    },
    async createList(name) {
      const c = checkListName(name)
      if (!c.ok) throw new ServiceError(c.error!)
      return mutate((s) => {
        const list: TaskList = { id: uid(), name: c.value, created_at: nowIso() }
        s.lists.push(list)
        return list
      })
    },
    async renameList(id, name) {
      const c = checkListName(name)
      if (!c.ok) throw new ServiceError(c.error!)
      return mutate((s) => {
        const l = need(s.lists, id, 'list')
        l.name = c.value
        return { ...l }
      })
    },
    async deleteList(id) {
      mutate((s) => {
        need(s.lists, id, 'list')
        s.lists = s.lists.filter((l) => l.id !== id)
        const gone = new Set(s.tasks.filter((t) => t.list_id === id).map((t) => t.id))
        s.tasks = s.tasks.filter((t) => t.list_id !== id) // cascade
        s.reminders = s.reminders.filter((r) => !r.task_id || !gone.has(r.task_id))
      })
    },
    async createTask(input: NewTaskInput) {
      const c = checkTaskText(input.text)
      if (!c.ok) throw new ServiceError(c.error!)
      return mutate((s) => {
        need(s.lists, input.list_id, 'list')
        const t: Task = {
          id: uid(), list_id: input.list_id, text: c.value, is_completed: false, completed_at: null,
          due_at: input.due_at ?? null, priority: input.priority ?? null, created_at: nowIso(),
        }
        s.tasks.push(t)
        return t
      })
    },
    async updateTask(id, patch: TaskPatch) {
      if (patch.text !== undefined) {
        const c = checkTaskText(patch.text)
        if (!c.ok) throw new ServiceError(c.error!)
        patch = { ...patch, text: c.value }
      }
      return mutate((s) => {
        const t = need(s.tasks, id, 'task')
        if (patch.list_id) need(s.lists, patch.list_id, 'list')
        Object.assign(t, patch)
        if (patch.is_completed !== undefined) t.completed_at = patch.is_completed ? nowIso() : null
        return { ...t }
      })
    },
    async deleteTask(id) {
      mutate((s) => {
        need(s.tasks, id, 'task')
        s.tasks = s.tasks.filter((t) => t.id !== id)
        s.reminders = s.reminders.filter((r) => r.task_id !== id)
      })
    },
    async createScheduleItem(input: NewScheduleInput) {
      if (new Date(input.ends_at) <= new Date(input.starts_at)) throw new ServiceError('The end time must be after the start')
      return mutate((s) => {
        const item: ScheduleItem = { id: uid(), task_id: null, source: 'user', ...input }
        s.schedule.push(item)
        return item
      })
    },
    async updateScheduleItem(id, patch: SchedulePatch) {
      return mutate((s) => {
        const item = need(s.schedule, id, 'schedule item')
        const next = { ...item, ...patch }
        if (new Date(next.ends_at) <= new Date(next.starts_at)) throw new ServiceError('The end time must be after the start')
        Object.assign(item, patch)
        return { ...item }
      })
    },
    async deleteScheduleItem(id) {
      mutate((s) => {
        need(s.schedule, id, 'schedule item')
        s.schedule = s.schedule.filter((x) => x.id !== id)
      })
    },
    async createReminder(input) {
      return mutate((s) => {
        const r: Reminder = { id: uid(), task_id: input.task_id ?? null, title: input.title, remind_at: input.remind_at, status: 'pending' }
        s.reminders.push(r)
        return r
      })
    },
    async updateReminder(id, patch) {
      return mutate((s) => {
        const r = need(s.reminders, id, 'reminder')
        Object.assign(r, patch)
        return { ...r }
      })
    },
    async deleteReminder(id) {
      mutate((s) => {
        need(s.reminders, id, 'reminder')
        s.reminders = s.reminders.filter((r) => r.id !== id)
      })
    },
    async saveSettings(patch) {
      // A username belongs to one account: refuse one that another account in this browser already has.
      const wanted = patch.username?.toLowerCase()
      if (wanted) {
        for (const u of readUsers()) {
          if (u.id === userId) continue
          try {
            const theirs = (JSON.parse(localStorage.getItem(dataKey(u.id)) ?? 'null') as Snapshot | null)?.settings.username
            if (theirs?.toLowerCase() === wanted) throw new ServiceError('That username is taken')
          } catch (e) {
            if (e instanceof ServiceError) throw e
          }
        }
      }
      return mutate((s) => {
        s.settings = { ...s.settings, ...patch } as UserSettings
        return s.settings
      })
    },
    async sendFeedback(message, page) {
      const key = `taskflow.demo.feedback.${userId}`
      let kept: unknown[] = []
      try { kept = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[] } catch { /* damaged: start again */ }
      try {
        localStorage.setItem(key, JSON.stringify([...kept, { message, page, created_at: nowIso() }]))
      } catch {
        throw new Error('Could not save: browser storage is full or blocked')
      }
    },
    async checkIn(day) {
      const key = `taskflow.demo.check-ins.${userId}`
      let kept: Record<string, number> = {}
      try { kept = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number> } catch { /* damaged: start again */ }
      try {
        localStorage.setItem(key, JSON.stringify({ ...kept, [day]: Math.min((kept[day] ?? 0) + 1, 1000) }))
      } catch {
        throw new Error('Could not save: browser storage is full or blocked')
      }
    },
    async loadCheckIns(since) {
      try {
        const kept = JSON.parse(localStorage.getItem(`taskflow.demo.check-ins.${userId}`) ?? '{}') as Record<string, number>
        return Object.fromEntries(Object.entries(kept).filter(([day]) => day >= since))
      } catch {
        return {}
      }
    },
    async deleteActivity(olderThanDays) {
      return mutate((s) => {
        const cutoff = olderThanDays ? Date.now() - olderThanDays * 86_400_000 : Infinity
        const keep = s.actions.filter((a) => a.status === 'proposed' || Date.parse(a.created_at) >= cutoff)
        const gone = s.actions.length - keep.length
        s.actions = keep
        return gone
      })
    },
  }
}

/** Persist an AI action record (demo mode keeps the audit trail beside the data). */
export function demoActions(userId: string) {
  const key = dataKey(userId)
  const read = (): Snapshot => JSON.parse(localStorage.getItem(key)!) as Snapshot
  return {
    add(a: AiAction) {
      const s = read()
      s.actions = [a, ...s.actions].slice(0, 50)
      localStorage.setItem(key, JSON.stringify(s))
    },
    update(id: string, patch: Partial<AiAction>): AiAction {
      const s = read()
      const a = s.actions.find((x) => x.id === id)
      if (!a) throw new ServiceError('That change no longer exists')
      Object.assign(a, patch)
      localStorage.setItem(key, JSON.stringify(s))
      return { ...a }
    },
    get(id: string): AiAction | undefined {
      return read().actions.find((x) => x.id === id)
    },
  }
}

export const demoBackend: Backend = {
  mode: 'demo',
  auth,
  data: demoData,
  assistant: (userId) => {
    const store = demoActions(userId)
    return withDemoModel(localAssistant(userId, demoData(userId), store), store)
  },
  // There is no server here to send an email, and saying otherwise would be a lie.
  // No server in demo mode: no email, and no notifications once the page is closed (those shown while it is open need none of this).
  notify: { emailReady: async () => false, pushKey: async () => null, savePush: async () => undefined, removePush: async () => undefined },
}
