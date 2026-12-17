import type { ActionKind } from '../../types'
import type { AutoKind, ChatKeep, Length, Level, Style } from './oraSettings'

export const LEVEL_NAMES: Record<Level, string> = { 1: 'Suggest only', 2: 'Approval required', 3: 'Conditional autonomy' }

/** What each kind of change is called, for a person. */
export const KIND_LABELS: Record<ActionKind, string> = {
  create_tasks: 'Add tasks',
  update_task: 'Edit a task',
  complete_task: 'Mark a task done',
  reopen_task: 'Reopen a task',
  delete_task: 'Delete a task',
  create_reminder: 'Set a reminder',
  accept_plan: 'Add a plan to your schedule',
}
export const AUTO_LABELS: Record<AutoKind, { title: string; hint: string }> = {
  create_tasks: { title: 'Add tasks', hint: 'New tasks in your lists.' },
  create_reminder: { title: 'Set reminders', hint: 'A reminder at a time you gave.' },
  update_task: { title: 'Edit tasks', hint: 'Change a task’s text, date or priority.' },
  complete_task: { title: 'Mark tasks done', hint: 'Tick a task off.' },
  reopen_task: { title: 'Reopen tasks', hint: 'Bring a finished task back.' },
  accept_plan: { title: 'Add a plan to your schedule', hint: 'Time blocks ORA suggested for your day.' },
}

export const STYLE_OPTIONS: Array<{ value: Style; label: string }> = [
  { value: 'professional', label: 'Professional' }, { value: 'natural', label: 'Natural' },
  { value: 'friendly', label: 'Friendly' }, { value: 'concise', label: 'Concise' },
]
export const LENGTH_OPTIONS: Array<{ value: Length; label: string }> = [
  { value: 'short', label: 'Short' }, { value: 'balanced', label: 'Balanced' }, { value: 'detailed', label: 'Detailed' },
]
export const KEEP_OPTIONS: Array<{ value: ChatKeep; label: string }> = [
  { value: 'tab', label: 'Until this tab is closed' }, { value: 'none', label: 'Do not keep it' }, { value: 'device', label: 'On this device until I clear it' },
]

export const minutesLabel = (m: number) => (m === 0 ? 'Never' : m < 60 ? `${m} minutes` : m < 1440 ? `${m / 60} ${m === 60 ? 'hour' : 'hours'}` : m === 1440 ? '1 day' : `${m / 1440} days`)
export const daysLabel = (d: number) => (d === 0 ? 'Keep until I delete' : `${d} days`)

/** "2 minutes ago", "yesterday", or the date. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 172800) return 'yesterday'
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
