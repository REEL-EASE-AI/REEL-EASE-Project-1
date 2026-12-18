import type { OraAccount } from '../../supabase/functions/_shared/ora'
import type { Preferences } from '../lib/preferences'

export type Priority = 'low' | 'medium' | 'high'

export interface User {
  id: string
  email: string
  /** When the account was created, if the backend knows. */
  created_at?: string
  /** How they sign in: 'email' for a password, or 'google', 'github', 'discord'. Absent means a password (demo mode). */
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
  /** A phone number as the person wrote it. Not verified, and nothing is sent to it. */
  phone?: string | null
  /** Whether ORA's waiting dot is shown. Absent until it is changed: the default applies. */
  preferences?: Partial<Preferences>
  /** What the user calls their assistant. Absent or null means "TaskFlow AI". */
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

export interface AiAction {
  id: string
  kind: ActionKind
  summary: string
  payload: Record<string, unknown>
  status: 'proposed' | 'applied' | 'rejected' | 'failed'
  error: string | null
  created_at: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  proposals?: AiAction[]
  /** Ids of proposals that were applied the moment they were made, because the person's own rules allow it. */
  autoApplied?: string[]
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
}

export interface Snapshot {
  lists: TaskList[]
  tasks: Task[]
  schedule: ScheduleItem[]
  reminders: Reminder[]
  settings: UserSettings
  actions: AiAction[]
}
