import type {
  AiAction, NewScheduleInput, NewTaskInput, Reminder, ScheduleItem, Snapshot, Task, TaskList,
  TaskPatch, User, UserSettings,
} from '../types'
import type { AuthService, Backend, DataService } from './types'
import { ServiceError } from './types'
import { checkListName, checkTaskText } from '../lib/validation'
import { localAssistant } from './assistantLocal'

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
    return u ? { id: u.id, email: u.email, created_at: u.created_at } : null
  },
  onChange(cb) {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  },
  async register(email, password) {
    await ensureDemoUser()
    const users = readUsers()
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new ServiceError('An account with this email already exists')
    }
    const user: StoredUser = { id: uid(), email, hash: await hash(password), created_at: nowIso() }
    localStorage.setItem(USERS_KEY, JSON.stringify([...users, user]))
    localStorage.setItem(
      dataKey(user.id),
      JSON.stringify({ lists: [], tasks: [], schedule: [], reminders: [], actions: [],
        settings: { display_name: null, browser_notifications: false, day_start: '09:00', day_end: '17:00' } } satisfies Snapshot),
    )
    localStorage.setItem(SESSION_KEY, user.id)
    const pub = { id: user.id, email, created_at: user.created_at }
    emit(pub)
    return pub
  },
  async login(email, password) {
    await ensureDemoUser()
    const u = readUsers().find((x) => x.email.toLowerCase() === email.toLowerCase())
    if (!u || u.hash !== (await hash(password))) throw new ServiceError('Email or password is incorrect')
    localStorage.setItem(SESSION_KEY, u.id)
    const pub = { id: u.id, email: u.email, created_at: u.created_at }
    emit(pub)
    return pub
  },
  async signInWithProvider(provider) {
    // There is no server here to talk to Google, GitHub or Discord, and pretending would be a lie.
    const name = { google: 'Google', github: 'GitHub', discord: 'Discord' }[provider]
    throw new ServiceError(`Signing in with ${name} needs the online version of TaskFlow (Supabase). In demo mode, use your email and password or the demo account.`)
  },
  async logout() {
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
      return mutate((s) => {
        s.settings = { ...s.settings, ...patch } as UserSettings
        return s.settings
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
      if (!a) throw new ServiceError('That proposal no longer exists')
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
  assistant: (userId) => localAssistant(userId, demoData(userId), demoActions(userId)),
}
