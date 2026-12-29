import type { PostgrestError } from '@supabase/supabase-js'
import { arrivedByRecoveryLink, supabase } from '../lib/supabase'
import type {
  AiAction, Reminder, ScheduleItem, Snapshot, Task, TaskList, User, UserSettings,
} from '../types'
import type { AuthService, Backend, DataService } from './types'
import { ServiceError } from './types'
import { TERMS_VERSION } from '../lib/terms'
import { remoteAssistant } from './assistantRemote'

function client() {
  if (!supabase) throw new ServiceError('Supabase is not configured')
  return supabase
}

function fail(error: PostgrestError | null, fallback: string): never {
  // Useful but non-sensitive: surface a short reason, never raw SQL or ids.
  if (error?.code === '23505') throw new ServiceError('That already exists')
  if (error?.code === '23503') throw new ServiceError('That list no longer exists')
  if (error?.code === '23514') throw new ServiceError('One of the values is not allowed')
  if (error?.message && /fetch|network/i.test(error.message)) throw new ServiceError('Network problem. Check your connection and try again')
  throw new ServiceError(fallback)
}

function ok<T>(res: { data: T | null; error: PostgrestError | null }, fallback: string): T {
  if (res.error || res.data === null) fail(res.error, fallback)
  return res.data
}

// An account that has a password counts as 'email' even if it was first made with a provider, because it can change that password.
const toUser = (u: {
  id: string; email?: string | null; created_at?: string
  app_metadata?: { provider?: string; providers?: string[] }
  user_metadata?: { terms_version?: string; terms_accepted_at?: string }
}): User => ({
  id: u.id, email: u.email ?? '', created_at: u.created_at,
  provider: u.app_metadata?.providers?.includes('email') ? 'email' : u.app_metadata?.provider,
  terms_version: u.user_metadata?.terms_version, terms_accepted_at: u.user_metadata?.terms_accepted_at,
})

// Agreement to the Terms is kept with the account itself, so it exists even before an email is confirmed.
const termsData = () => ({ terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() })

// Set once the page's reset link has been used, so reloading cannot use it again.
let recoveryUsed = false

const auth: AuthService = {
  async getUser() {
    const { data } = await client().auth.getSession()
    return data.session ? toUser(data.session.user) : null
  },
  onChange(cb) {
    const { data } = client().auth.onAuthStateChange((_e, session) => cb(session ? toUser(session.user) : null))
    return () => data.subscription.unsubscribe()
  },
  async register(email, password, acceptedTerms) {
    if (!acceptedTerms) throw new ServiceError('Accept the Terms of Service to create an account')
    const { data, error } = await client().auth.signUp({ email, password, options: { data: termsData() } })
    if (error) {
      if (/registered|exists/i.test(error.message)) throw new ServiceError('An account with this email already exists')
      if (/rate|too many|seconds/i.test(error.message)) throw new ServiceError('Too many attempts. Wait a minute and try again')
      throw new ServiceError('Could not create the account. Check your details and try again')
    }
    // For an email that already has a confirmed account, Supabase answers with a user that has no identities (and sends nothing).
    if (data.user && data.user.identities?.length === 0) throw new ServiceError('An account with this email already exists')
    if (data.session) {
      // "Confirm email" is off in this project, so there is no code to ask for. Letting the person straight in would skip the check.
      await client().auth.signOut()
      throw new ServiceError('Email confirmation is switched off for this project, so no code can be sent. Turn on "Confirm email" in Supabase (Authentication, Providers, Email)')
    }
  },
  async confirmEmail(email, code, humanToken) {
    // The robot check comes first: Cloudflare confirms the token, using a secret that only the server has.
    const check = await client().functions.invoke('verify-human', { body: { token: humanToken } })
    if (check.error || check.data?.ok !== true) throw new ServiceError('The robot check did not pass. Try again', 'human_check_failed')
    const { data, error } = await client().auth.verifyOtp({ email, token: code, type: 'signup' })
    if (error || !data.user) {
      if (/expired|invalid/i.test(error?.message ?? '')) throw new ServiceError('That code is not right or has expired. Check it, or ask for a new one', 'invalid_code')
      throw new ServiceError('Could not check the code. Try again')
    }
    return toUser(data.user)
  },
  async resendCode(email) {
    const { error } = await client().auth.resend({ type: 'signup', email })
    if (error) {
      if (/rate|seconds|too many/i.test(error.message)) throw new ServiceError('Wait a minute before asking for another code')
      throw new ServiceError('Could not send a new code. Try again')
    }
  },
  async login(email, password) {
    const { data, error } = await client().auth.signInWithPassword({ email, password })
    if (error?.code === 'email_not_confirmed' || /not confirmed/i.test(error?.message ?? '')) {
      throw new ServiceError('Confirm your email to log in', 'email_not_confirmed')
    }
    if (error || !data.user) throw new ServiceError('Email or password is incorrect')
    return toUser(data.user)
  },
  async signInWithProvider(provider) {
    // The provider sends the person back to the log-in page, where the session is picked up and they are let in.
    const { error } = await client().auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/login` } })
    if (error) throw new ServiceError('Could not start the sign-in. Try again, or use your email and password')
  },
  async requestPasswordReset(email) {
    // Supabase answers the same for an email with no account, which is what we want. The link in the email comes back to /reset-password.
    const { error } = await client().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    if (error) {
      if (/rate|seconds|too many/i.test(error.message)) throw new ServiceError('Wait a minute before asking for another link')
      throw new ServiceError('Could not send the link. Check your connection and try again')
    }
  },
  async checkResetLink() {
    // The link signs the person in by itself, so a good one means a session, and this page having been opened from it.
    if (!arrivedByRecoveryLink || recoveryUsed) return false
    const { data } = await client().auth.getSession()
    return Boolean(data.session)
  },
  async resetPassword(newPassword) {
    if (!arrivedByRecoveryLink || recoveryUsed || !(await client().auth.getSession()).data.session) {
      throw new ServiceError('This link has expired or was already used. Ask for a new one', 'invalid_link')
    }
    const { error } = await client().auth.updateUser({ password: newPassword })
    if (error) {
      if (/same|different/i.test(error.message)) throw new ServiceError('Choose a password you have not used before')
      if (/weak|short|least|characters/i.test(error.message)) throw new ServiceError('That password is too weak. Use at least 8 characters')
      throw new ServiceError('Could not set the new password. Try again, or ask for a new link')
    }
    // The link has done its job: it works once, and the person logs in with the new password.
    recoveryUsed = true
    await client().auth.signOut()
  },
  async logout() {
    const { error } = await client().auth.signOut()
    if (error) throw new ServiceError('Could not sign out. Try again')
  },
  async changeEmail(password, newEmail) {
    const { data } = await client().auth.getUser()
    const email = data.user?.email
    if (!email) throw new ServiceError('Sign in again to change your email')
    const check = await client().auth.signInWithPassword({ email, password })
    if (check.error) throw new ServiceError(/invalid/i.test(check.error.message) ? 'Your password is incorrect' : 'Could not check your password. Try again')
    const { error } = await client().auth.updateUser({ email: newEmail })
    if (error) {
      if (/registered|exists|already/i.test(error.message)) throw new ServiceError('An account with this email already exists')
      if (/rate|seconds|too many/i.test(error.message)) throw new ServiceError('Wait a minute before trying again')
      throw new ServiceError('Could not change the email. Try again')
    }
    return 'pending'
  },
  async deleteAccount(password) {
    const { data } = await client().auth.getUser()
    const email = data.user?.email
    if (!email) throw new ServiceError('Sign in again to delete your account')
    const hasPassword = data.user?.app_metadata?.providers?.includes('email')
    if (hasPassword) {
      const check = await client().auth.signInWithPassword({ email, password })
      if (check.error) throw new ServiceError(/invalid/i.test(check.error.message) ? 'Your password is incorrect' : 'Could not check your password. Try again')
    }
    const { error } = await client().functions.invoke('delete-account')
    if (error) throw new ServiceError('Your account could not be deleted right now, and nothing was deleted. Try again in a moment')
    await client().auth.signOut({ scope: 'local' }).catch(() => undefined) // the account is gone, so there is little left to sign out of
  },
  async sendPhoneCode() {
    // The code goes to the person's own address through the project's email sign-in code, for an account that already exists.
    const { data } = await client().auth.getUser()
    const email = data.user?.email
    if (!email) throw new ServiceError('Sign in again to confirm your phone number')
    const { error } = await client().auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
    if (error) {
      if (/rate|seconds|too many/i.test(error.message)) throw new ServiceError('Wait a minute before asking for another code')
      throw new ServiceError('Could not email a code right now, so the number was not saved. Try again in a moment')
    }
  },
  async confirmPhoneCode(_phone, code) {
    const { data } = await client().auth.getUser()
    const email = data.user?.email
    if (!email) throw new ServiceError('Sign in again to confirm your phone number')
    const { error } = await client().auth.verifyOtp({ email, token: code.trim(), type: 'email' })
    if (error) {
      if (/expired|invalid/i.test(error.message)) throw new ServiceError('That code is not right or has expired. Check it, or ask for a new one', 'invalid_code')
      throw new ServiceError('Could not check the code. Try again')
    }
  },
  async changePassword(current, next) {
    const { data } = await client().auth.getUser()
    const email = data.user?.email
    if (!email) throw new ServiceError('Sign in again to change your password')
    // Prove the person at the keyboard knows the current password before changing it.
    const check = await client().auth.signInWithPassword({ email, password: current })
    if (check.error) {
      throw new ServiceError(/invalid/i.test(check.error.message) ? 'Your current password is incorrect' : 'Could not check your password. Try again')
    }
    const { error } = await client().auth.updateUser({ password: next })
    if (error) {
      if (/same|different/i.test(error.message)) throw new ServiceError('Choose a password you have not used before')
      if (/weak|short|least|characters/i.test(error.message)) throw new ServiceError('That password is too weak. Use at least 8 characters')
      throw new ServiceError('Could not change the password. Try again')
    }
  },
}

const TASK_COLS = 'id,list_id,text,is_completed,completed_at,due_at,priority,created_at'
const SCHED_COLS = 'id,title,kind,starts_at,ends_at,task_id,source,venue'
const REM_COLS = 'id,task_id,title,remind_at,status'
const SET_COLS = 'display_name,avatar_url,cover_style,username,bio,phone,browser_notifications,day_start,day_end,ora_settings,preferences'
const ACT_COLS = 'id,kind,summary,payload,status,error,created_at'

const DEFAULT_SETTINGS: UserSettings = {
  display_name: null, avatar_url: null, browser_notifications: false, day_start: '09:00', day_end: '17:00',
}
const hhmm = (t: string) => t.slice(0, 5)

/** Pauses before each new try at something that did not arrive: a connection that was dropped, a busy moment on the server. */
export const RETRY_AFTER_MS = [400, 1500, 3500]
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

interface Answer { error: PostgrestError | null; status: number }

/** An answer that is no answer: the request never got there or back (status 0), or the server was busy or in the way. A new try can work. */
const transient = (r: Answer) => !!r.error && (
  r.status === 0 || r.status === 408 || r.status === 425 || r.status === 429 || r.status >= 500 || /fetch|network|timeout|abort|load failed/i.test(r.error.message)
)

/** The sign-in itself is not accepted any more (it ran out, or it was ended elsewhere): no number of tries will do, a new one is needed. */
const sessionEnded = (r: Answer) => !!r.error && (r.status === 401 || r.error.code === 'PGRST301' || r.error.code === 'PGRST303' || /jwt/i.test(r.error.message))

/** Asks, and asks again after a short wait when the answer did not come (see RETRY_AFTER_MS). A request that throws counts as one that did not come. */
async function ask<T extends Answer>(run: () => PromiseLike<T>): Promise<T> {
  const once = async (): Promise<T> => {
    try { return await run() } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : 'fetch failed', details: '', hint: '', code: '' }, status: 0 } as unknown as T
    }
  }
  let res = await once()
  for (const ms of RETRY_AFTER_MS) {
    if (!transient(res)) break
    await wait(ms)
    res = await once()
  }
  return res
}

/** The database column is called ora_settings; the app calls the same thing settings.ora. */
type SettingsRow = Omit<UserSettings, 'ora' | 'preferences'> & { ora_settings?: UserSettings['ora'] | null; preferences?: UserSettings['preferences'] | null }
function fromRow(r: SettingsRow): UserSettings {
  const { ora_settings, preferences, ...rest } = r
  return { ...rest, day_start: hhmm(r.day_start), day_end: hhmm(r.day_end), ...(ora_settings ? { ora: ora_settings } : {}), ...(preferences ? { preferences } : {}) }
}
function toRow(patch: Partial<UserSettings>): Record<string, unknown> {
  const { ora, ...rest } = patch
  return ora === undefined ? rest : { ...rest, ora_settings: ora }
}

function dataFor(userId: string): DataService {
  const db = () => client()
  return {
    async load(): Promise<Snapshot> {
      // Each of the six is asked on its own and asked again if the answer did not come, so one dropped connection does not take the page down.
      const fetchAll = () => Promise.all([
        ask(() => db().from('lists').select('id,name,created_at').order('created_at')),
        ask(() => db().from('tasks').select(TASK_COLS).order('created_at')),
        ask(() => db().from('schedule_items').select(SCHED_COLS).order('starts_at')),
        ask(() => db().from('reminders').select(REM_COLS).order('remind_at')),
        ask(() => db().from('user_settings').select(SET_COLS).maybeSingle()),
        ask(() => db().from('ai_actions').select(ACT_COLS).order('created_at', { ascending: false }).limit(50)),
      ])
      let [lists, tasks, schedule, reminders, settings, actions] = await fetchAll()
      const needed = () => [lists, tasks, schedule, settings]
      if (needed().some(sessionEnded)) {
        // The sign-in is asked to be renewed once. If it cannot be, the person is signed out, so they land on the log-in page and not on a page that can never load.
        const renewed = await client().auth.refreshSession().then((r) => !r.error, () => false)
        if (renewed) [lists, tasks, schedule, reminders, settings, actions] = await fetchAll()
        if (!renewed || needed().some(sessionEnded)) {
          await client().auth.signOut({ scope: 'local' }).catch(() => undefined)
          throw new ServiceError('Your session has ended. Log in again', 'session_ended')
        }
      }
      // The lists, tasks, events and settings are the page. Reminders and the assistant's activity are extras: if they still will not come, the page opens
      // without them and the load is tried again a little later (partial), rather than the whole page being lost.
      for (const r of needed()) {
        if (r.error) fail(r.error, 'Could not load your data. Check your connection and try again')
      }
      const s = settings.data as SettingsRow | null
      const partial = !!(reminders.error || actions.error)
      return {
        lists: lists.data as TaskList[],
        tasks: tasks.data as Task[],
        schedule: schedule.data as ScheduleItem[],
        reminders: reminders.error ? [] : (reminders.data as Reminder[]),
        settings: s ? fromRow(s) : DEFAULT_SETTINGS,
        actions: actions.error ? [] : (actions.data as AiAction[]),
        ...(partial ? { partial: true as const } : {}),
      }
    },
    async createList(name) {
      return ok(await db().from('lists').insert({ name, user_id: userId }).select('id,name,created_at').single(), 'Could not create the list')
    },
    async renameList(id, name) {
      return ok(await db().from('lists').update({ name }).eq('id', id).select('id,name,created_at').single(), 'Could not rename the list')
    },
    async deleteList(id) {
      const { error } = await db().from('lists').delete().eq('id', id)
      if (error) fail(error, 'Could not delete the list')
    },
    async createTask(input) {
      return ok(
        await db().from('tasks').insert({ ...input, user_id: userId }).select(TASK_COLS).single(),
        'Could not add the task',
      ) as Task
    },
    async updateTask(id, patch) {
      return ok(await db().from('tasks').update(patch).eq('id', id).select(TASK_COLS).single(), 'Could not update the task') as Task
    },
    async deleteTask(id) {
      const { error } = await db().from('tasks').delete().eq('id', id)
      if (error) fail(error, 'Could not delete the task')
    },
    async createScheduleItem(input) {
      return ok(
        await db().from('schedule_items').insert({ source: 'user', ...input, user_id: userId }).select(SCHED_COLS).single(),
        'Could not save the schedule item',
      ) as ScheduleItem
    },
    async updateScheduleItem(id, patch) {
      return ok(await db().from('schedule_items').update(patch).eq('id', id).select(SCHED_COLS).single(), 'Could not update the event') as ScheduleItem
    },
    async deleteScheduleItem(id) {
      const { error } = await db().from('schedule_items').delete().eq('id', id)
      if (error) fail(error, 'Could not remove the schedule item')
    },
    async createReminder(input) {
      return ok(
        await db().from('reminders').insert({ ...input, user_id: userId }).select(REM_COLS).single(),
        'Could not save the reminder',
      ) as Reminder
    },
    async updateReminder(id, patch) {
      const extra = patch.status === 'sent' ? { sent_at: new Date().toISOString() } : {}
      return ok(await db().from('reminders').update({ ...patch, ...extra }).eq('id', id).select(REM_COLS).single(), 'Could not update the reminder') as Reminder
    },
    async deleteReminder(id) {
      const { error } = await db().from('reminders').delete().eq('id', id)
      if (error) fail(error, 'Could not remove the reminder')
    },
    async saveSettings(patch) {
      const res = await db().from('user_settings').upsert({ user_id: userId, ...toRow(patch) }, { onConflict: 'user_id' }).select(SET_COLS).single()
      // The one thing in the settings that must be unique is the username.
      if (res.error?.code === '23505') throw new ServiceError('That username is taken')
      return fromRow(ok(res, 'Could not save your settings') as SettingsRow)
    },
    async sendFeedback(message, page) {
      const { error } = await db().from('feedback').insert({ message, page })
      if (error) fail(error, 'Your feedback could not be sent. Check your connection and try again')
    },
    async checkIn(day) {
      const { error } = await client().rpc('check_in', { p_day: day })
      if (error) fail(error, 'Could not record the visit')
    },
    async loadCheckIns(since) {
      const { data, error } = await db().from('check_ins').select('day,visits').gte('day', since)
      if (error) fail(error, 'Could not load your check-ins')
      return Object.fromEntries((data ?? []).map((r) => [r.day as string, r.visits as number]))
    },
    async deleteActivity(olderThanDays) {
      let q = db().from('ai_actions').delete().neq('status', 'proposed')
      if (olderThanDays) q = q.lt('created_at', new Date(Date.now() - olderThanDays * 86_400_000).toISOString())
      const { data, error } = await q.select('id')
      if (error) fail(error, 'Could not delete the activity')
      return data?.length ?? 0
    },
  }
}

export const supabaseBackend: Backend = {
  mode: 'supabase',
  auth,
  data: dataFor,
  assistant: () => remoteAssistant(client()),
  notify: {
    // Asks the function that sends the emails whether it is deployed and has its email service. Any failure to get an answer is "no".
    async emailReady() {
      const { data, error } = await client().functions.invoke('send-reminders', { body: { op: 'status' } })
      return !error && data?.configured === true
    },
    // The same function holds the key pair for notifications; the public half is all a browser is given.
    async pushKey() {
      const { data, error } = await client().functions.invoke('send-reminders', { body: { op: 'push' } })
      return !error && typeof data?.publicKey === 'string' && data.publicKey ? data.publicKey : null
    },
    async savePush(s) {
      const { error } = await client().rpc('save_push_subscription', { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth })
      if (error) throw new Error('Could not save this browser for notifications')
    },
    async removePush(endpoint) {
      await client().from('push_subscriptions').delete().eq('endpoint', endpoint)
    },
  },
}
