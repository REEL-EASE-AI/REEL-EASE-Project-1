// ORA's account settings and the rules built on them. Shared by the browser and the `ai-assistant` Edge Function (Deno), so the
// two cannot disagree about what is allowed. It imports nothing, so it runs in both.
//
// What the server does with these (see ai-assistant/index.ts): it reads them from the user's own row, never from the request,
// and makes a change only when the app asks for it (op 'apply'), and never while ORA is paused: the model only records what it was
// asked to change, and has no say in whether it is made. The browser uses the same module to show what will happen, but the server
// is the one that enforces it.

export const STYLES = ['professional', 'natural', 'friendly', 'concise'] as const
export const LENGTHS = ['short', 'balanced', 'detailed'] as const
export const SENSITIVITIES = ['low', 'normal', 'high'] as const
export const CHAT_KEEPS = ['tab', 'none', 'device'] as const
export type Style = (typeof STYLES)[number]
export type Length = (typeof LENGTHS)[number]
export type Sensitivity = (typeof SENSITIVITIES)[number]
export type ChatKeep = (typeof CHAT_KEEPS)[number]

/** The choices offered for each number. Anything else is put back to the default. */
export const KEEP_DAYS = [0, 7, 30, 90] as const // 0 = keep
export const CHAT_END_MINUTES = [0, 30, 120] as const // 0 = never

export const MAX_TERMS = 100
export const MAX_TERM_LENGTH = 40
export const MAX_PRONUNCIATIONS = 50

export interface Pronunciation { heard: string; write: string }

export interface OraAccount {
  // Listening and recognition
  /** Speech recognition language, a tag such as "en-NG". Empty means the browser's own. */
  language: string
  sensitivity: Sensitivity
  noiseReduction: boolean
  echoCancellation: boolean
  vocabulary: string[]
  pronunciations: Pronunciation[]
  // Replies
  /** The language ORA replies in, a language code such as "fr". Empty means the language you write or speak in. */
  replyLanguage: string
  style: Style
  length: Length
  // Conversation and memory
  chatEndsMin: number
  chatKeep: ChatKeep
  // Assistant and activity
  activityKeepDays: number
}

export const DEFAULT_ORA: OraAccount = {
  language: '',
  sensitivity: 'normal',
  noiseReduction: false,
  echoCancellation: false,
  vocabulary: [],
  pronunciations: [],
  replyLanguage: '',
  style: 'natural',
  length: 'balanced',
  chatEndsMin: 0,
  chatKeep: 'tab',
  activityKeepDays: 0,
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback)
const pickNum = <T extends number>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/
const tag = (v: unknown) => (typeof v === 'string' && TAG.test(v.trim()) ? v.trim() : '')

/** Takes whatever was stored (or sent) and gives back settings that are valid, whatever was wrong with it. */
export function normaliseOra(raw: unknown): OraAccount {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const seen = new Set<string>()
  const vocabulary: string[] = []
  for (const v of Array.isArray(r.vocabulary) ? r.vocabulary : []) {
    const t = text(v, MAX_TERM_LENGTH)
    if (t && !seen.has(t.toLowerCase()) && vocabulary.length < MAX_TERMS) { seen.add(t.toLowerCase()); vocabulary.push(t) }
  }
  const pronunciations: Pronunciation[] = []
  for (const p of Array.isArray(r.pronunciations) ? r.pronunciations : []) {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const heard = text(o.heard, MAX_TERM_LENGTH)
    const write = text(o.write, MAX_TERM_LENGTH)
    if (heard && write && pronunciations.length < MAX_PRONUNCIATIONS) pronunciations.push({ heard, write })
  }

  return {
    language: tag(r.language),
    sensitivity: pick(r.sensitivity, SENSITIVITIES, DEFAULT_ORA.sensitivity),
    noiseReduction: bool(r.noiseReduction, DEFAULT_ORA.noiseReduction),
    echoCancellation: bool(r.echoCancellation, DEFAULT_ORA.echoCancellation),
    vocabulary,
    pronunciations,
    replyLanguage: tag(r.replyLanguage),
    style: pick(r.style, STYLES, DEFAULT_ORA.style),
    length: pick(r.length, LENGTHS, DEFAULT_ORA.length),
    chatEndsMin: pickNum(r.chatEndsMin, CHAT_END_MINUTES, DEFAULT_ORA.chatEndsMin),
    chatKeep: pick(r.chatKeep, CHAT_KEEPS, DEFAULT_ORA.chatKeep),
    activityKeepDays: pickNum(r.activityKeepDays, KEEP_DAYS, DEFAULT_ORA.activityKeepDays),
  }
}

/** How many of the latest messages ORA is shown with a new one. Enough to understand "change it to Friday". Not a setting. */
export const CONTEXT_MESSAGES = 20
export function trimContext<T>(messages: T[]): T[] { return messages.slice(-CONTEXT_MESSAGES) }

/** The name of a language in English ("French", "Nigerian English"), for telling the model. */
export function languageName(code: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code } catch { return code }
}

const STYLE_NOTE: Record<Style, string> = {
  professional: 'Use a professional, courteous tone.',
  natural: '',
  friendly: 'Use a warm, friendly tone (still no exclamation marks).',
  concise: 'Be as brief as you can while staying clear.',
}
const LENGTH_NOTE: Record<Length, string> = {
  short: 'Keep every reply to one or two short sentences, unless a list is needed.',
  balanced: '',
  detailed: 'Explain more fully, with the reasons behind a suggestion.',
}

/**
 * Lines added to the model's instructions from the person's settings. These shape the tone and length of replies only. They
 * cannot widen what the model may do: permissions are decided by `decide`, in code, and the model is not told them.
 */
export function promptNotes(ora: OraAccount): string {
  const lines = [
    STYLE_NOTE[ora.style],
    LENGTH_NOTE[ora.length],
    'If a request is unclear, ask one short question before proposing anything. Never guess a date or a time.',
    ora.replyLanguage ? `Reply in ${languageName(ora.replyLanguage)}.` : '',
    ora.vocabulary.length ? `The user's own names and terms, to be spelled exactly like this: ${ora.vocabulary.join('; ')}.` : '',
  ].filter(Boolean)
  return lines.join('\n- ')
}

/** The first word of the name the person gave in Settings, tidied, or an empty string: a name is never made up, and never taken from an email address. */
export function firstName(v: unknown): string {
  const word = (typeof v === 'string' ? v : '').trim().split(/\s+/)[0] ?? ''
  return word.replace(/[^\p{L}\p{M}'’-]/gu, '').slice(0, 30)
}
