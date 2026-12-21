/**
 * The few things ORA says out loud that no model wrote: a word while an answer is slow, and the apologies for one that did not come.
 * Each is said a different way from the time before, so a conversation does not hear the same sentence twice running.
 */
export type LineKind = 'wait' | 'slow' | 'failed'

export const LINES: Record<LineKind, readonly string[]> = {
  // Said once, only when an answer by voice is slow: short, and nothing that promises a result.
  wait: ['One moment.', 'Let me check.', 'Hang on a second.', 'Give me a second.', 'Just a moment.'],
  // Said when it has given up waiting. A late answer is still shown in the chat, and the line says only that.
  slow: [
    'Sorry, that is taking too long. If it comes through, it will be in the chat.',
    'This is taking longer than it should. If an answer comes, it will show up in the chat.',
    'Sorry, I have not got an answer yet. If one comes, you will see it in the chat.',
  ],
  // Said when the request could not be answered at all.
  failed: [
    'Sorry, I could not get that through. Try me again.',
    'Hmm, that did not work. Could you say it again in a moment?',
    'Sorry, something got in the way. Try that once more.',
  ],
}

/** How long a spoken answer may take before ORA says a word, in milliseconds: most answers come before it, and then nothing is said. */
export const WAIT_WORD_MS = 3_500

const last: Partial<Record<LineKind, number>> = {}

/** One of the lines for this kind, never the one said last time for it. `random` is for tests. */
export function lineFor(kind: LineKind, random: () => number = Math.random): string {
  const all = LINES[kind]
  let i = Math.min(all.length - 1, Math.floor(random() * all.length))
  if (all.length > 1 && i === last[kind]) i = (i + 1) % all.length
  last[kind] = i
  return all[i]!
}

/** The tag in front of a reply of ORA's that the person talked over before it was finished: the model is told what it means. */
export const CUT_TAG = '[They talked over this before you finished it]'

/**
 * The messages that go to the model, with the reply that was cut off marked as such. `cut` is what was being said when it was stopped (null when nothing
 * was). Only the latest reply from ORA that begins with those words is marked, and a reply that was not in the chat (a greeting) marks nothing.
 */
export function markCutOff<T extends { role: string; content: string }>(messages: readonly T[], cut: string | null): T[] {
  const head = (cut ?? '').trim().slice(0, 24)
  if (!head) return [...messages]
  let at = -1
  for (let i = messages.length - 1; i >= 0; i--) { if (messages[i]!.role === 'assistant') { at = i; break } }
  if (at < 0 || !messages[at]!.content.includes(head)) return [...messages]
  return messages.map((m, i) => (i === at ? { ...m, content: `${CUT_TAG} ${m.content}` } : m))
}
