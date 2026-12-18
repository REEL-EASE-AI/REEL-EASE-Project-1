import type { ChatKeep, Length, Style } from './oraSettings'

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
