import type { ChatMessage } from '../../types'
import type { ChatKeep } from '../ora/oraSettings'

/**
 * Where the current conversation is kept, as ORA's settings say: for as long as this tab is open, not at all, or on this
 * device until it is cleared. Only the chosen place ever holds it: saving to one removes it from the others, so changing the
 * choice to "do not keep it" also deletes what was kept.
 *
 * Besides the conversation in progress there is a history: the conversations that were finished (a new chat was started, or
 * the old one sat idle for the chosen time). It is kept in the same place, and goes the same way when that choice changes.
 */
const KEY = 'taskflow.chat'
const key = (userId: string) => `${KEY}.${userId}`
const historyKey = (userId: string) => `${KEY}.history.${userId}`
const MAX_KEPT = 40
/** How many finished conversations are remembered. The oldest go first. */
const MAX_PAST = 30
const TITLE_MAX = 40

/** A conversation nobody has used for this many minutes is over: it moves to the history and the next message starts a new one. */
export const CHAT_IDLE_MINUTES = 3
/** How often the chat looks at the clock to see whether that time has passed. */
export const CHAT_IDLE_CHECK_MS = 5_000

/** Sent on the window when the chat is cleared from somewhere else (ORA settings), so an open chat empties too. */
export const CHAT_CLEARED = 'taskflow:chat-cleared'
/** Sent on the window whenever the conversation is written, so a page showing it (Settings, ORA, History) stays current. */
export const CHAT_SAVED = 'taskflow:chat-saved'

interface Stored { at: number; messages: ChatMessage[] }

/** A finished conversation. Its id is the id of its first message, so keeping the same one twice never lists it twice. */
export interface PastChat { id: string; at: number; messages: ChatMessage[] }

/** What a conversation is called in the list: its first message, tidied and shortened. */
export function chatTitle(messages: ChatMessage[]): string {
  const first = (messages.find((m) => m.role === 'user') ?? messages[0])?.content ?? ''
  const text = first.replace(/\s+/g, ' ').trim().replace(/[.,;:!?\s]+$/, '')
  if (!text) return 'Untitled conversation'
  const title = text[0]!.toUpperCase() + text.slice(1)
  if (title.length <= TITLE_MAX) return title
  const cut = title.slice(0, TITLE_MAX)
  const space = cut.lastIndexOf(' ')
  return `${(space > TITLE_MAX * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

function readPast(st: Storage | null, userId: string): PastChat[] {
  if (!st) return []
  try {
    const v = JSON.parse(st.getItem(historyKey(userId)) ?? 'null') as unknown
    if (!Array.isArray(v)) return []
    return v.filter((p): p is PastChat => !!p && typeof (p as PastChat).id === 'string' && Array.isArray((p as PastChat).messages) && (p as PastChat).messages.length > 0)
      .map((p) => ({ id: p.id, at: Number.isFinite(p.at) ? p.at : 0, messages: p.messages }))
  } catch { return [] }
}

/** Puts a finished conversation at the top of the history, in the chosen place only. Nothing to say, or nowhere to keep it, does nothing. */
function addPast(userId: string, keep: ChatKeep, messages: ChatMessage[], at: number) {
  const st = store(keep)
  if (!st || !messages.length) return
  const first = messages[0]!
  const past = [{ id: first.id, at, messages: messages.slice(-MAX_KEPT) }, ...readPast(st, userId).filter((p) => p.id !== first.id)].slice(0, MAX_PAST)
  try { st.setItem(historyKey(userId), JSON.stringify(past)) } catch { /* storage full or blocked: it is simply not kept */ }
}

/** The finished conversations, newest first. */
export function loadHistory(userId: string, keep: ChatKeep): PastChat[] {
  return readPast(store(keep), userId)
}

/** Moves a conversation that has just ended into the history. */
export function archiveChat(userId: string, keep: ChatKeep, messages: ChatMessage[], at = Date.now()) {
  addPast(userId, keep, messages, at)
  window.dispatchEvent(new Event(CHAT_SAVED))
}

function store(keep: ChatKeep): Storage | null {
  try { return keep === 'device' ? localStorage : keep === 'tab' ? sessionStorage : null } catch { return null }
}

function parse(raw: string | null): Stored | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as unknown
    if (Array.isArray(v)) return { at: Date.now(), messages: v as ChatMessage[] } // saved before the time was kept with it
    if (v && typeof v === 'object' && Array.isArray((v as Stored).messages)) {
      const s = v as Stored
      return { at: Number.isFinite(s.at) ? s.at : Date.now(), messages: s.messages }
    }
  } catch { /* a damaged value is the same as none */ }
  return null
}

/** The saved conversation, unless it has been idle for longer than `endsMin` minutes (0 = never ends by itself). */
export function loadChat(userId: string, keep: ChatKeep, endsMin: number, now = Date.now()): ChatMessage[] {
  const st = store(keep)
  if (!st) return []
  let stored: Stored | null = null
  try { stored = parse(st.getItem(key(userId))) } catch { return [] }
  if (!stored) return []
  if (endsMin && now - stored.at > endsMin * 60_000) {
    addPast(userId, keep, stored.messages, stored.at)
    try { st.removeItem(key(userId)) } catch { /* nothing to remove */ }
    return []
  }
  return stored.messages
}

/** Keeps the conversation in the chosen place, and nowhere else. `at` is when anything last happened in it. */
export function saveChat(userId: string, keep: ChatKeep, messages: ChatMessage[], at = Date.now()) {
  for (const where of ['tab', 'device'] as const) {
    const st = store(where)
    if (!st) continue
    try {
      if (where === keep && messages.length) st.setItem(key(userId), JSON.stringify({ at, messages: messages.slice(-MAX_KEPT) } satisfies Stored))
      else if (where === keep) st.removeItem(key(userId)) // an empty conversation is not kept; the history stays
      else { st.removeItem(key(userId)); st.removeItem(historyKey(userId)) } // the places that were not chosen keep nothing
    } catch { /* storage full or blocked: it is simply not kept */ }
  }
  window.dispatchEvent(new Event(CHAT_SAVED))
}

/**
 * Deletes one conversation for good: a finished one from the history, or the one in progress (which also tells an open chat to
 * empty). Nothing else is touched.
 */
export function deleteChat(userId: string, keep: ChatKeep, id: string) {
  const st = store(keep)
  if (!st) return
  let current: Stored | null = null
  try { current = parse(st.getItem(key(userId))) } catch { /* unreadable: nothing in progress to delete */ }
  if (current?.messages[0]?.id === id) {
    try { st.removeItem(key(userId)) } catch { /* nothing to remove */ }
    window.dispatchEvent(new Event(CHAT_CLEARED)) // the open chat shows it, so it empties too
  }
  const past = readPast(st, userId).filter((p) => p.id !== id)
  try {
    if (past.length) st.setItem(historyKey(userId), JSON.stringify(past))
    else st.removeItem(historyKey(userId))
  } catch { /* storage blocked: nothing more can be done */ }
  window.dispatchEvent(new Event(CHAT_SAVED))
}

/** Forgets the conversation, and the history, everywhere they could be kept, and tells any open chat to empty. */
export function clearChat(userId: string) {
  for (const where of ['tab', 'device'] as const) {
    try { store(where)?.removeItem(key(userId)); store(where)?.removeItem(historyKey(userId)) } catch { /* nothing to remove */ }
  }
  window.dispatchEvent(new Event(CHAT_CLEARED))
}

/** Whether any conversation, current or finished, is being kept right now (for the Settings screen to say so). */
export function hasKeptChat(userId: string): boolean {
  return (['tab', 'device'] as const).some((w) => { try { return store(w)?.getItem(key(userId)) != null || store(w)?.getItem(historyKey(userId)) != null } catch { return false } })
}
