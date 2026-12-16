import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type {
  AiAction, Reminder, ScheduleItem, Snapshot, Task, TaskList, User, UserSettings,
} from '../types'
import type { AuthService, Backend, DataService } from './types'
import { ServiceError } from './types'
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
const toUser = (u: { id: string; email?: string | null; created_at?: string; app_metadata?: { provider?: string; providers?: string[] } }): User => ({
  id: u.id, email: u.email ?? '', created_at: u.created_at,
  provider: u.app_metadata?.providers?.includes('email') ? 'email' : u.app_metadata?.provider,
})

const auth: AuthService = {
  async getUser() {
    const { data } = await client().auth.getSession()
    return data.session ? toUser(data.session.user) : null
  },
  onChange(cb) {
    const { data } = client().auth.onAuthStateChange((_e, session) => cb(session ? toUser(session.user) : null))
    return () => data.subscription.unsubscribe()
  },
  async register(email, password) {
    const { data, error } = await client().auth.signUp({ email, password })
    if (error) {
      if (/registered|exists/i.test(error.message)) throw new ServiceError('An account with this email already exists')
      throw new ServiceError(error.message)
    }
    // With email confirmation on, Supabase returns a user without a session.
    if (!data.session || !data.user) throw new ServiceError('Check your inbox to confirm your email, then sign in')
    return toUser(data.user)
  },
  async login(email, password) {
    const { data, error } = await client().auth.signInWithPassword({ email, password })
    if (error || !data.user) throw new ServiceError('Email or password is incorrect')
    return toUser(data.user)
  },
  async signInWithProvider(provider) {
    // The provider sends the person back to the log-in page, where the session is picked up and they are let in.
    const { error } = await client().auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/login` } })
    if (error) throw new ServiceError('Could not start the sign-in. Try again, or use your email and password')
  },
  async logout() {
    const { error } = await client().auth.signOut()
    if (error) throw new ServiceError('Could not sign out. Try again')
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
const SCHED_COLS = 'id,title,kind,starts_at,ends_at,task_id,source'
const REM_COLS = 'id,task_id,title,remind_at,status'
const SET_COLS = 'display_name,avatar_url,cover_style,twin_name,twin_avatar_url,browser_notifications,day_start,day_end'
const ACT_COLS = 'id,kind,summary,payload,status,error,created_at'

const DEFAULT_SETTINGS: UserSettings = {
  display_name: null, avatar_url: null, cover_style: null, twin_name: null, twin_avatar_url: null, browser_notifications: false, day_start: '09:00', day_end: '17:00',
}
const hhmm = (t: string) => t.slice(0, 5)

function dataFor(userId: string): DataService {
  const db = () => client()
  return {
    async load(): Promise<Snapshot> {
      const [lists, tasks, schedule, reminders, settings, actions] = await Promise.all([
        db().from('lists').select('id,name,created_at').order('created_at'),
        db().from('tasks').select(TASK_COLS).order('created_at'),
        db().from('schedule_items').select(SCHED_COLS).order('starts_at'),
        db().from('reminders').select(REM_COLS).order('remind_at'),
        db().from('user_settings').select(SET_COLS).maybeSingle(),
        db().from('ai_actions').select(ACT_COLS).order('created_at', { ascending: false }).limit(50),
      ])
      for (const r of [lists, tasks, schedule, reminders, settings, actions]) {
        if (r.error) fail(r.error, 'Could not load your data. Check your connection and try again')
      }
      const s = settings.data as UserSettings | null
      return {
        lists: lists.data as TaskList[],
        tasks: tasks.data as Task[],
        schedule: schedule.data as ScheduleItem[],
        reminders: reminders.data as Reminder[],
        settings: s ? { ...s, day_start: hhmm(s.day_start), day_end: hhmm(s.day_end) } : DEFAULT_SETTINGS,
        actions: actions.data as AiAction[],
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
      const row = ok(
        await db().from('user_settings').upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' }).select(SET_COLS).single(),
        'Could not save your settings',
      ) as UserSettings
      return { ...row, day_start: hhmm(row.day_start), day_end: hhmm(row.day_end) }
    },
  }
}

export const supabaseBackend: Backend = {
  mode: 'supabase',
  auth,
  data: dataFor,
  assistant: () => remoteAssistant(client()),
}
