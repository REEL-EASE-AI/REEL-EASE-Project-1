import type {
  AiAction, ChatMessage, NewScheduleInput, NewTaskInput, Reminder, ScheduleItem, Snapshot,
  Task, TaskList, TaskPatch, User, UserSettings,
} from '../types'

export class ServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ServiceError'
  }
}

export type SocialProvider = 'google' | 'github' | 'discord'

export interface AuthService {
  getUser(): Promise<User | null>
  onChange(cb: (user: User | null) => void): () => void
  register(email: string, password: string): Promise<User>
  login(email: string, password: string): Promise<User>
  logout(): Promise<void>
  /** Starts a sign-in with an outside account. Online this leaves the page for the provider and comes back signed in. */
  signInWithProvider(provider: SocialProvider): Promise<void>
  /** Checks the current password first, then sets the new one. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>
}

/** Every write resolves only after storage confirms it, and rejects with ServiceError otherwise. */
export interface DataService {
  load(): Promise<Snapshot>
  createList(name: string): Promise<TaskList>
  renameList(id: string, name: string): Promise<TaskList>
  deleteList(id: string): Promise<void>
  createTask(input: NewTaskInput): Promise<Task>
  updateTask(id: string, patch: TaskPatch): Promise<Task>
  deleteTask(id: string): Promise<void>
  createScheduleItem(input: NewScheduleInput): Promise<ScheduleItem>
  deleteScheduleItem(id: string): Promise<void>
  createReminder(input: { title: string; remind_at: string; task_id?: string | null }): Promise<Reminder>
  updateReminder(id: string, patch: Partial<Pick<Reminder, 'remind_at' | 'status' | 'title'>>): Promise<Reminder>
  deleteReminder(id: string): Promise<void>
  saveSettings(patch: Partial<UserSettings>): Promise<UserSettings>
}

export interface AssistantReply {
  reply: string
  proposals: AiAction[]
}

export interface AssistantService {
  /** 'ai' = server-side model. 'basic' = built-in commands only, no model. */
  kind: 'ai' | 'basic'
  describe: string
  send(history: ChatMessage[], snapshot: Snapshot): Promise<AssistantReply>
  /** Performs an approved proposal. Resolves only once the database confirms it. */
  apply(actionId: string, snapshot: Snapshot): Promise<AiAction>
  reject(actionId: string): Promise<AiAction>
}

export interface Backend {
  mode: 'supabase' | 'demo'
  auth: AuthService
  data(userId: string): DataService
  assistant(userId: string): AssistantService
}
