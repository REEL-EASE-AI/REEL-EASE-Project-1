import { CONVERSATION_MS } from './conversation'

/** At least this many of the latest messages go along with something said aloud: a quick request is not a continuation of an old chat. */
export const SPOKEN_FLOOR = 6
/** A conversation by voice carries all of itself along, up to this many messages (the server keeps the latest few word for word and shortens the rest, so a long call is not forgotten and does not slow the answer). */
export const SPOKEN_CAP = 30
/** Sentences this far apart are one conversation: the time it keeps listening, and time for the answer and for saying it. */
export const THREAD_GAP_MS = CONVERSATION_MS + 30_000

/** The conversation by voice that is going on: the message it began with, and when it last moved. */
export interface Thread { from: string; at: number }

/**
 * The conversation by voice a new spoken message belongs to: the one going on, while it is recent and its first message is still in the
 * chat, else a new one that begins with this message.
 */
export function threadFor(cur: Thread | null, newId: string, before: ReadonlyArray<{ id: string }>, now: number): Thread {
  return cur && now - cur.at <= THREAD_GAP_MS && before.some((m) => m.id === cur.from) ? { ...cur, at: now } : { from: newId, at: now }
}

/**
 * The messages that go along with something said aloud: the last few, or, in a conversation by voice, the whole of it (up to a cap), so
 * it can talk about what was said a minute ago. `from` is the message that began the conversation by voice (null: none). It starts on a person's turn.
 */
export function spokenContext<T extends { id: string; role: string }>(messages: readonly T[], from: string | null): T[] {
  const at = from ? messages.findIndex((m) => m.id === from) : -1
  const floorStart = Math.max(0, messages.length - SPOKEN_FLOOR)
  let start = Math.max(at < 0 ? floorStart : Math.min(at, floorStart), messages.length - SPOKEN_CAP, 0)
  while (start < messages.length - 1 && messages[start]!.role === 'assistant') start++
  return messages.slice(start)
}
