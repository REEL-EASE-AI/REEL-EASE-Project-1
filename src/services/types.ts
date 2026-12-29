import type {
  AiAction, ChatMessage, NewScheduleInput, NewTaskInput, Reminder, ScheduleItem, SchedulePatch, Snapshot,
  Task, TaskList, TaskPatch, User, UserSettings,
} from '../types'
import type { UiAction } from '../../supabase/functions/_shared/brain'

export class ServiceError extends Error {
  /** Set when the caller must react in a particular way, for example 'email_not_confirmed'. */
  readonly code?: string
  /** For a refused or failed change: the entry as the server now has it (not applied, or failed), so the card can say so. */
  readonly action?: AiAction
  constructor(message: string, code?: string, action?: AiAction) {
    super(message)
    this.name = 'ServiceError'
    this.code = code
    this.action = action
  }
}

/** How many digits the code that is emailed at sign-up has. */
export const CODE_LENGTH = 6

export type SocialProvider = 'google' | 'discord'

export interface AuthService {
  getUser(): Promise<User | null>
  onChange(cb: (user: User | null) => void): () => void
  /**
   * Refuses unless the person has agreed to the Terms of Service (the agreement is saved with the account).
   * Creates the account and emails a 6-digit code, but does NOT sign anyone in: that happens in confirmEmail.
   */
  register(email: string, password: string, acceptedTerms: boolean): Promise<void>
  /**
   * Needs the 6-digit code from the email and, online, a token from the robot check. Only when both are right is the account confirmed
   * and the person signed in. Demo mode has no robot check and ignores the token. Rejects with code 'human_check_failed' or
   * 'invalid_code' so the screen can say which.
   */
  confirmEmail(email: string, code: string, humanToken: string): Promise<User>
  /** Emails a fresh code for an account that is waiting to be confirmed. */
  resendCode(email: string): Promise<void>
  login(email: string, password: string): Promise<User>
  logout(): Promise<void>
  /** Starts a sign-in with an outside account. Online this leaves the page for the provider and comes back signed in. */
  signInWithProvider(provider: SocialProvider): Promise<void>
  /** Emails a link for choosing a new password. It answers the same whether or not the email has an account, so it cannot be used to find out who does. */
  requestPasswordReset(email: string): Promise<void>
  /** Whether the page was opened from a reset link that is still good. Online the link itself signs the person in for a moment and needs no token; in demo mode the link carries one. */
  checkResetLink(token: string | null): Promise<boolean>
  /** Sets the new password for someone who opened a good reset link. A link works once. Does not leave them signed in: they log in with the new password. */
  resetPassword(newPassword: string, token: string | null): Promise<void>
  /** Checks the current password first, then sets the new one. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>
  /**
   * Asks for a new email address, after checking the password. Online, the address changes only when the link sent to the new one is
   * opened, so this resolves with 'pending'. Demo mode has no mail, so it changes at once and resolves with 'done'.
   */
  changeEmail(password: string, newEmail: string): Promise<'pending' | 'done'>
  /**
   * Deletes the account and everything in it, for good. Checks the password first (an account made with Google or Discord
   * has none, so pass an empty one). Resolves only once the account is gone, and signs this browser out.
   */
  deleteAccount(password: string): Promise<void>
  /**
   * Emails a 6-digit code to the signed-in person's own address, to confirm a phone number they are adding. Demo mode has no mail, so
   * the page shows the code on screen instead (peekPhoneCode). Rejects, and sends nothing, if mail cannot be sent.
   */
  sendPhoneCode(phone: string): Promise<void>
  /** Checks the code emailed for that number. Resolves only if it is right; a wrong, expired or missing code rejects with the code 'invalid_code'. */
  confirmPhoneCode(phone: string, code: string): Promise<void>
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
  updateScheduleItem(id: string, patch: SchedulePatch): Promise<ScheduleItem>
  deleteScheduleItem(id: string): Promise<void>
  createReminder(input: { title: string; remind_at: string; task_id?: string | null }): Promise<Reminder>
  updateReminder(id: string, patch: Partial<Pick<Reminder, 'remind_at' | 'status' | 'title'>>): Promise<Reminder>
  deleteReminder(id: string): Promise<void>
  saveSettings(patch: Partial<UserSettings>): Promise<UserSettings>
  /**
   * Deletes ORA's finished activity entries (applied, dismissed or failed), optionally only those older than a number of days.
   * Proposals still waiting are never deleted by this. Resolves with how many were deleted, once storage confirms it.
   */
  deleteActivity(olderThanDays?: number): Promise<number>
  /**
   * Sends the team a message from the person, with the page they were on. Resolves only once it has been stored, and rejects with a
   * ServiceError otherwise. In demo mode there is no server, so it is only kept in this browser.
   */
  sendFeedback(message: string, page: string): Promise<void>
  /** Records that the person opened Taskflo on this day (YYYY-MM-DD, as their own calendar reads): adds one visit to it. */
  checkIn(day: string): Promise<void>
  /** The visits kept for each day from `since` (YYYY-MM-DD) on, by day. A day with none is not in it. */
  loadCheckIns(since: string): Promise<Record<string, number>>
}

export interface AssistantReply {
  reply: string
  proposals: AiAction[]
  /** Things for the page to do now: open a page, switch light or dark (no saved data, so nothing to undo), or keep or drop a note about the person (saved by the page, undoable in the chat for 30 seconds). */
  ui?: UiAction[]
}

/** How a message reached the assistant. */
export interface SendOptions {
  /** The reply will be read out loud to someone who called ORA by voice, so it should be quick to say. */
  spoken?: boolean
}

export interface AssistantService {
  /** 'ai' = server-side model. 'basic' = built-in commands only, no model. */
  kind: 'ai' | 'basic'
  describe: string
  /**
   * Finds out what is really answering, when that is not known until asked (demo mode, where a model is used only if this computer has a
   * key for one). Resolves with the kind, and the object's own `kind` is updated to match.
   */
  detect?(): Promise<'ai' | 'basic'>
  send(history: ChatMessage[], snapshot: Snapshot, opts?: SendOptions): Promise<AssistantReply>
  /** Makes a change ORA recorded. Resolves only once the database confirms it. */
  apply(actionId: string, snapshot: Snapshot): Promise<AiAction>
  reject(actionId: string): Promise<AiAction>
  /** Records in the activity log that changes were taken back (the app has already put the data back). Only changes that were applied. */
  markUndone(actionIds: string[]): Promise<AiAction[]>
}

export interface NotifyService {
  /**
   * Whether this server can really send email reminders: the function that sends them is deployed and its email service is set up.
   * Demo mode has no server, so it never can. Turning email reminders on is refused unless this is true, so the switch is never on
   * for something that would not happen.
   */
  emailReady(): Promise<boolean>
  /**
   * The public key a browser subscribes to notifications with, when this server can send notifications to a computer or phone that has
   * Taskflo closed. Null when it cannot (demo mode has no server; or the server has no key pair yet): reminders are then shown only
   * while Taskflo is open in a tab.
   */
  pushKey(): Promise<string | null>
  /** Remembers this browser's subscription for the signed-in person, so reminders can be sent to it. Saving the same one again changes nothing. */
  savePush(subscription: { endpoint: string; p256dh: string; auth: string }): Promise<void>
  /** Forgets a browser's subscription (turned off, or signed out on it). */
  removePush(endpoint: string): Promise<void>
}

export interface Backend {
  mode: 'supabase' | 'demo'
  auth: AuthService
  data(userId: string): DataService
  assistant(userId: string): AssistantService
  notify: NotifyService
}
