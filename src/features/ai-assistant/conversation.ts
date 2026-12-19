import { requestFrom } from '../../lib/wakeWord'
import { asksToUndo } from './undoIntent'

/**
 * Once ORA has been called by name it stays with the person: whatever they say next is a request, with no name needed, until they
 * have been quiet this long, say they are done, or move the pointer over its button. It never opens the chat by itself. It keeps
 * listening while it speaks, so the person can talk over it: what is heard while it speaks is compared with the words it is saying
 * (see overItsVoice) so that its own voice, coming back through the speakers, never cuts it off or becomes a request.
 */
export const CONVERSATION_MS = 50_000

/** It will not wait on a voice that keeps going (a television, people talking) for longer than this after the last request it took. */
export const CONVERSATION_CAP_MS = 5 * 60_000

export const plainWords = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Sounds people make while thinking. Never a request. */
const SOUNDS = new Set(['uh', 'uhh', 'um', 'umm', 'er', 'erm', 'hm', 'hmm', 'mm', 'mmm', 'ah', 'oh', 'huh', 'eh', 'aha'])
/** One or two of these are not a request unless ORA has just asked a question: they are what a room full of talk is made of. */
const SMALL = new Set(['yes', 'yeah', 'yep', 'no', 'nope', 'ok', 'okay', 'so', 'well', 'right', 'hi', 'hello', 'hey', 'testing', 'test', 'sure', 'what', 'really'])

/** Under this the recogniser is guessing; the name overrides it. Browsers that do not report a confidence say 0, which is accepted. */
export const MIN_CONFIDENCE = 0.5
/** What was said this soon after ORA stopped speaking may be its own voice coming back. */
export const ECHO_MS = 4000
/** The same words twice this close together are one sentence heard twice. */
export const REPEAT_MS = 6000
/** A question ORA asked is answered, with a word or two, within this long. */
const ANSWER_MS = 30_000
/** Nobody can hear a question, answer it and have it written down in less than this: a "reply" that soon is the question itself heard back. */
export const QUESTION_ECHO_MS = 1200
/** At least this share of what was heard being words ORA itself said means it is ORA's voice coming back. */
export const ECHO_SHARE = 0.7

/** Words that sound alike, written one way: the recogniser picks whichever it likes for ORA's voice. */
const ALIKE: Record<string, string> = { okay: 'ok', too: 'to', two: 'to', '2': 'to', four: 'for', '4': 'for', won: 'one', '1': 'one', their: 'there', theyre: 'there' }
const alike = (w: string) => ALIKE[w] ?? w

/**
 * Whether two heard words are the same word. The recogniser turns ORA's voice into slightly different words ("okay i added" for
 * "Ok, I've added", "to" for "two"), so a word also matches its own longer form: task and tasks, add and added, you and your.
 */
export function sameWord(a: string, b: string): boolean {
  const x = alike(a)
  const y = alike(b)
  if (x === y) return true
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  return short.length >= 3 && long.startsWith(short) && long.length - short.length <= 3
}

/** The share (0 to 1) of the heard words that are words ORA said. 0 when nothing was heard. */
export function echoShare(heard: readonly string[], spoken: readonly string[]): number {
  if (!heard.length) return 0
  return heard.filter((w) => spoken.some((s) => sameWord(w, s))).length / heard.length
}

/** ORA asked a question, and what is heard now can be the person's answer to it: they have had time to answer, but not too long. */
export function askedQuestion(lastSpoken: string, sinceSpokeMs: number): boolean {
  return /\?\s*$/.test(lastSpoken.trim()) && sinceSpokeMs >= QUESTION_ECHO_MS && sinceSpokeMs < ANSWER_MS
}

export interface Moment {
  /** How sure the recogniser was, 0 to 1. 0 or missing: not known. */
  confidence?: number
  /** What ORA said last, and how long ago it finished. */
  lastSpoken: string
  sinceSpokeMs: number
  /** The last sentence taken, and how long ago. */
  previous: string
  sincePreviousMs: number
}

/**
 * Whether a sentence said without the name, while ORA is listening, is a request. It is not when it is a sound, a word or two of
 * small talk, a guess the recogniser is unsure of, ORA's own voice heard back, or the same sentence again.
 */
export function worthTaking(text: string, m: Moment): boolean {
  const words = plainWords(text)
  if (!words.length) return false
  const asked = askedQuestion(m.lastSpoken, m.sinceSpokeMs)
  // A single digit is no request, unless ORA has just asked something ("What time?" "9").
  if (words.join('').length < 2 && !(asked && /\d/.test(text))) return false
  if (m.confidence !== undefined && m.confidence > 0 && m.confidence < MIN_CONFIDENCE) return false
  if (words.every((w) => SOUNDS.has(w))) return false
  if (!asked && words.length <= 2 && words.every((w) => SOUNDS.has(w) || SMALL.has(w))) return false
  // "undo" or "stop" right after it said "I've undone that" is the person, not its voice: those words are short and alike (undo, undone), but a person takes longer than that to answer.
  const order = (asksToUndo(text) || isStopOnly(text)) && m.sinceSpokeMs >= QUESTION_ECHO_MS
  if (!asked && !order && m.lastSpoken && m.sinceSpokeMs < ECHO_MS && echoShare(words, plainWords(m.lastSpoken)) >= ECHO_SHARE) return false
  // The same words again are one request, unless it has answered in between: then it is a second one ("undo", "undo").
  if (m.sincePreviousMs < REPEAT_MS && m.sinceSpokeMs >= m.sincePreviousMs && plainWords(m.previous).join(' ') === words.join(' ')) return false
  return true
}

const PLEASANT = new Set(['thanks', 'thank', 'you', 'so', 'much', 'very', 'ok', 'okay', 'great', 'perfect', 'cool', 'nice', 'awesome', 'good', 'bye', 'goodbye', 'cheers', 'im', 'i', 'am', 'all', 'that', 'thats', 'is', 'see', 'later', 'for', 'now', 'night', 'have', 'a', 'day', 'no', 'more', 'nothing', 'else', 'its', 'it'])
/** Only these make a short sentence a goodbye. Words like "all", "done" or "later" are answers and questions too, so they never do alone. */
const ANCHORS = new Set(['thanks', 'thank', 'bye', 'goodbye', 'cheers'])
const QUESTION_WORDS = new Set(['is', 'are', 'was', 'were', 'did', 'does', 'do', 'has', 'have', 'can', 'what', 'which', 'who', 'how', 'when', 'where', 'why'])

/**
 * Whether what was said is the person finishing: thanks, goodbye, "that's all", "stop listening". The conversation ends quietly.
 * "Thanks, add milk" is a request, and so is any longer sentence that happens to contain one of these words.
 */
export function endsConversation(text: string): boolean {
  const words = plainWords(text)
  if (!words.length || words.length > 6) return false
  const said = words.join(' ')
  if (/^(please )?(stop|quit|end|cancel) (listening|the conversation|the call)$/.test(said)) return true
  if (/^(go away|leave me alone|goodbye ora|bye ora)$/.test(said)) return true
  if (/^(ok |okay |no |yes )?(thats|that is|its) (it|all)( for now)?$/.test(said)) return true
  if (/^((im|i am) (done|finished)( for now)?|good night( ora)?|see you( later)?)$/.test(said)) return true
  if (QUESTION_WORDS.has(words[0]!)) return false // "is it done?" is a question, not a goodbye
  return words.every((w) => PLEASANT.has(w)) && words.some((w) => ANCHORS.has(w))
}

// ---------------------------------------------------------------------------------------------------------------------
// Talking over it. While ORA speaks the microphone stays open, and the browser writes down whatever it hears, which includes ORA's own
// voice coming out of the speakers. Everything below tells the two apart from the words alone, so it can be tested without a microphone.
// A wrong cut of its own answer is much worse than a missed interruption, so when in doubt it is its own voice.
// ---------------------------------------------------------------------------------------------------------------------

/** What it means when someone says it over ORA: stop. "Stop the timer" is a request, so these count only as whole phrases, and bare. */
const STOP = /\b(?:stop talking|stop it|stop|wait|hold on|hang on|hold up|one (?:sec|second|moment)|just (?:a )?(?:sec|second|moment)|enough|pause|be quiet|quiet|shush|shut up|(?:ok|okay|no)(?: (?:ok|okay|no))+)\b/g
/** Words that may sit beside a stop word without being a request: "ok stop", "wait please". */
const STOP_FILLERS = new Set(['ok', 'okay', 'no', 'please', 'now', 'ora', 'aura', 'a', 'one', 'just', 'second', 'sec', 'moment', 'minute', 'that', 'this', 'it', 'is', 'thats', 'speaking', 'talking', 'reading', 'alright', 'sorry'])

/** Whether the whole sentence is only "stop": the voice stops and ORA listens, and nothing is sent to be answered. */
export function isStopOnly(text: string): boolean {
  const said = plainWords(text).join(' ')
  if (!said || !STOP.test(said)) return false
  STOP.lastIndex = 0
  return said.replace(STOP, ' ').split(' ').filter(Boolean).every((w) => STOP_FILLERS.has(w))
}

/** Heard while ORA is talking, 3 or more words in a row that are not its own are a person; fewer is the recogniser misreading its voice. */
const OVER_RUN = 3

/** What something heard while ORA speaks was: its own voice, its name, a word that means stop, or the person talking. */
export type Over = 'echo' | 'name' | 'stop' | 'words'

/**
 * Tells the person from ORA's own voice. `guesses` are the recogniser's alternatives for what it just heard, the best first, and
 * `spoken` is what ORA is saying. Its name, or "stop" and the like, count unless ORA's own words contain them; anything else counts
 * only as a run of words that are not ORA's: a few in a row while the sentence is still coming in, two once it is finished.
 */
export function overItsVoice(guesses: readonly string[], v: { spoken: string; names: readonly string[]; final: boolean; confidence?: number }): Over {
  const spoken = plainWords(v.spoken)
  const nameSpoken = v.names.some((n) => spoken.includes(plainWords(n).join('')))
  if (!nameSpoken && guesses.some((g) => requestFrom(g, v.names))) return 'name'
  const heard = plainWords(guesses[0] ?? '')
  if (!heard.length) return 'echo'
  const said = heard.join(' ')
  // ("ok" and "okay" are the same word here: it may say one and the recogniser write the other)
  const alike = (s: string) => s.replace(/\bokay\b/g, 'ok')
  const ours = ` ${alike(spoken.join(' '))} `
  for (const m of said.matchAll(STOP)) if (!ours.includes(` ${alike(m[0])} `)) return 'stop'
  // A word it said may be written as two ("to day" for "today").
  const mine = heard.map((w, i) => spoken.some((s) => sameWord(w, s) || (i + 1 < heard.length && s === w + heard[i + 1]) || (i > 0 && s === heard[i - 1]! + w)))
  const foreign = heard.filter((_, i) => !mine[i])
  if (foreign.length && endsConversation(said) && endsConversation(foreign.join(' '))) return 'stop'
  let run = 0
  let best = 0
  mine.forEach((m) => { run = m ? 0 : run + 1; best = Math.max(best, run) })
  if (!v.final) return best >= OVER_RUN ? 'words' : 'echo'
  if (v.confidence !== undefined && v.confidence > 0 && v.confidence < MIN_CONFIDENCE) return 'echo'
  if (best >= 2) return 'words'
  return heard.length === 1 && best === 1 && heard[0]!.length >= 4 ? 'words' : 'echo'
}

/** The words a person said that run on from, or into, ORA's own: the recogniser joins the two into one sentence. A run of 4 or more of ORA's words at either end is taken off. */
const ECHO_RUN = 4
export function withoutEcho(text: string, spokenText: string): string {
  const spoken = plainWords(spokenText)
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (!spoken.length || !tokens.length) return text
  const mine = tokens.map((t) => { const w = plainWords(t)[0]; return w !== undefined && spoken.some((s) => sameWord(w, s)) })
  const n = tokens.length
  let lead = 0
  while (lead < n && mine[lead]) lead++
  if (lead === n) return n >= ECHO_RUN ? '' : text
  let trail = 0
  while (trail < n && mine[n - 1 - trail]) trail++
  return tokens.slice(lead >= ECHO_RUN ? lead : 0, trail >= ECHO_RUN ? n - trail : n).join(' ')
}
