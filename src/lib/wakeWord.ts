/** Letters and numbers only, lower case, accents gone: "Taskflo AI", "task flo A.I." and "Täsk-Flo ai" all look alike. */
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
const wordsOf = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * What speech recognition writes down when it hears the twin's name, ORA. It has no way to know a name, so it writes the
 * nearest words it knows. "Aura" sounds exactly like ORA and is the usual one; the others are common misspellings.
 */
export const WAKE_NAMES = ['ORA', 'Aura', 'Orah', 'Ohra', 'Oura', 'Orra']

/** Too short a name would fire on ordinary speech ("Al", "Bo"), so such a name is never matched. */
export const MIN_WAKE_LENGTH = 3
/** A name said without its tail ("Taskflo" for "Taskflo AI") must still be this long, or it is too common a word to react to. */
const MIN_CORE_LENGTH = 5
/** Only a name this long may be spread over several words ("task flow ai"). A short one must be one word: "or a" must never wake "ORA". */
const MIN_JOINED_LENGTH = 6

/**
 * What counts as the name being said. The whole name, and also the name without a trailing one or two letter word:
 * speech recognition often mangles a tail like "AI" (it may hear "ay", "eye" or "I"), and people shorten it anyway.
 */
function spellings(name: string): string[] {
  const words = wordsOf(name)
  const full = words.join('')
  const spelled = [full]
  const head = [...words]
  while (head.length > 1 && head[head.length - 1].length <= 2) head.pop()
  const core = head.join('')
  if (core !== full && core.length >= MIN_CORE_LENGTH) spelled.push(core)
  return spelled
}

/**
 * Did the speech contain the name, said as a whole word? A long name may be run together from several words, because
 * speech recognition decides for itself where the spaces go (it may hear "Taskflo AI" as "task flo A I"). Whole words
 * only: the name "Max" is not heard in "maximum".
 */
export function heardName(transcript: string, name: string): boolean {
  const targets = spellings(name)
  if (targets[0].length < MIN_WAKE_LENGTH) return false
  const heard = wordsOf(transcript)
  for (let start = 0; start < heard.length; start++) {
    let joined = ''
    for (let end = start; end < heard.length && end < start + 6; end++) {
      joined += heard[end]
      if (targets.some((t) => t === joined && (end === start || t.length >= MIN_JOINED_LENGTH))) return true
      if (joined.length >= Math.max(...targets.map((t) => t.length))) break
    }
  }
  return false
}

/** Words that may come before the name ("hey ORA") or follow it ("ORA, hello") without being part of the request. */
const GREETINGS = new Set(['hi', 'hello', 'hey', 'hallo', 'yo'])
const FILLERS = new Set([...GREETINGS, 'okay', 'ok', 'please', 'um', 'uh', 'hm', 'hmm', 'so', 'and'])
const trimStart = (s: string) => s.replace(/^[\s,.:;!?-]+/, '').trim()
const trimEnd = (s: string) => s.replace(/[\s,.:;-]+$/, '').trim()

/** A call by name: what was asked, and how it was greeted ("hi", "hello", or nothing). */
export interface Called {
  /** What was asked, without the name or the greeting. An empty string when only the name was said. */
  request: string
  greeting: string
}

/**
 * Was the twin called by name, and what was asked? The name counts only when it begins the sentence ("Aura, what is on today",
 * "hey ORA, add milk") or ends it ("what is on today, Aura"); said in the middle of a sentence ("I love the aura of this place") it is
 * not a call. A greeting or a filler next to the name is not part of the request, so "hi ORA" and "ORA, hello" are only the name.
 * Null when the name was not used to call. Only names written as one word can be found this way (ORA, Aura and the rest of WAKE_NAMES).
 */
export function requestFrom(transcript: string, names: readonly string[]): Called | null {
  const own = (s: string) => plain(s).replace(/[^\p{L}\p{N}]/gu, '')
  const targets = names.map(own).filter((n) => n.length >= MIN_WAKE_LENGTH)
  const words = transcript.trim().split(/\s+/).filter(Boolean)
  const isName = (w: string) => targets.includes(own(w))
  const isFiller = (w: string) => isName(w) || FILLERS.has(own(w))
  const greetingIn = (ws: string[]) => ws.map(own).find((w) => GREETINGS.has(w)) ?? ''

  // The name first, after nothing but greetings: "hey ora, add milk".
  let at = 0
  while (at < words.length && !isName(words[at]!) && FILLERS.has(own(words[at]!))) at++
  if (at < words.length && isName(words[at]!)) {
    const rest = words.slice(at + 1)
    let skip = 0
    while (skip < rest.length && isFiller(rest[skip]!)) skip++
    return { request: trimStart(rest.slice(skip).join(' ')), greeting: greetingIn([...words.slice(0, at), ...rest.slice(0, skip)]) }
  }
  // The name last, with nothing after it but fillers: "what is on today, aura".
  let last = words.length - 1
  while (last >= 0 && !isName(words[last]!) && FILLERS.has(own(words[last]!))) last--
  if (last > 0 && isName(words[last]!)) {
    return { request: trimEnd(words.slice(0, last).join(' ')), greeting: greetingIn(words.slice(last + 1)) }
  }
  return null
}

/** True if the speech contains any of these ways of writing the name. */
export const heardAnyName = (transcript: string, names: readonly string[]) => names.some((n) => heardName(transcript, n))
