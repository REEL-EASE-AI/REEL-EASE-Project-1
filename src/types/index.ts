import type { OraAccount } from '../../supabase/functions/_shared/ora'
import type { Preferences } from '../lib/preferences'

export type Priority = 'low' | 'medium' | 'high'

export interface User {
  id: string
  email: string
  /** When the account was created, if the backend knows. */
  created_at?: string
  /** How they sign in: 'email' for a password, or 'google', 'discord'. Absent means a password (demo mode). */
  provider?: string
  /** The version of the Terms of Service they agreed to, and when. Absent until they have agreed. */
  terms_version?: string
  terms_accepted_at?: string
}

export interface TaskList {
  id: string
  name: string
  created_at: string
}

export interface Task {
  id: string
  list_id: string
  text: string
  is_completed: boolean
  completed_at: string | null
  due_at: string | null
  priority: Priority | null
  created_at: string
}

export interface ScheduleItem {
  id: string
  title: string
  kind: 'appointment' | 'block'
  starts_at: string
  ends_at: string
  task_id: string | null
  source: 'user' | 'ai'
  /** Where it takes place, when the person said. */
  venue?: string | null
}

export interface Reminder {
  id: string
  task_id: string | null
  title: string
  remind_at: string
  status: 'pending' | 'sent' | 'cancelled'
}

export interface UserSettings {
  display_name: string | null
  /** The user's own picture as a small data URL. Absent or null means "show initials". */
  avatar_url?: string | null
  /** Id of the chosen profile cover (see features/settings/covers.ts). Absent or null means the default. */
  cover_style?: string | null
  /** A unique name for the account: lowercase letters, digits and underscores. Absent or null means none. */
  username?: string | null
  /** A short bio shown under the name on the profile (one paragraph, up to 160 characters). Absent or null means none. */
  bio?: string | null
  /** A phone number with its country code ("+2348132452315"), saved once the code emailed to the account has confirmed it. One saved before that existed is as the person wrote it. Nothing is sent to it. */
  phone?: string | null
  /** Whether ORA's waiting dot is shown, whether due reminders are announced, whether they are emailed, and the time zone. Absent until one is changed: the defaults apply. */
  preferences?: Partial<Preferences>
  /** What the user calls their assistant. Absent or null means "Taskflo AI (ORA)". */
  /** The assistant's picture as a small data URL. Absent or null means initials. */
  browser_notifications: boolean
  day_start: string // HH:MM
  day_end: string // HH:MM
  /** ORA's settings that follow the account (permissions, language, replies, retention). Absent until one is changed: the defaults apply. */
  ora?: OraAccount
}

export type ActionKind =
  | 'create_tasks'
  | 'update_task'
  | 'complete_task'
  | 'reopen_task'
  | 'delete_task'
  | 'create_reminder'
  | 'accept_plan'
  | 'create_list'
  | 'rename_list'
  | 'delete_list'
  | 'create_event'
  | 'delete_event'
  | 'delete_reminder'
  | 'update_settings'

export interface AiAction {
  id: string
  kind: ActionKind
  summary: string
  payload: Record<string, unknown>
  /** `proposed` is a change not yet made (rare now: it is made as soon as it is asked for); `undone` is one the person took back within 30 seconds. */
  status: 'proposed' | 'applied' | 'rejected' | 'failed' | 'undone'
  error: string | null
  created_at: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  proposals?: AiAction[]
  /** Said and answered on this page only (what it knows about the person): never sent to the model with later messages. */
  local?: boolean
}

export interface NewTaskInput {
  list_id: string
  text: string
  due_at?: string | null
  priority?: Priority | null
}

export interface TaskPatch {
  text?: string
  is_completed?: boolean
  due_at?: string | null
  priority?: Priority | null
  list_id?: string
}

export interface NewScheduleInput {
  title: string
  kind: 'appointment' | 'block'
  starts_at: string
  ends_at: string
  task_id?: string | null
  source?: 'user' | 'ai'
  venue?: string | null
}

/** What can be changed on an event that is already on the calendar. */
export type SchedulePatch = Partial<Pick<ScheduleItem, 'title' | 'kind' | 'starts_at' | 'ends_at' | 'venue'>>

export interface Snapshot {
  lists: TaskList[]
  tasks: Task[]
  schedule: ScheduleItem[]
  reminders: Reminder[]
  settings: UserSettings
  actions: AiAction[]
  /** Set when the reminders or the assistant's activity could not be got (the rest was): the page opens without them, and the load is tried again soon. */
  partial?: true
}
