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

/**
 * What was said after the name: "Aura, what is on today" gives "what is on today". An empty string when only the name was said, and
 * null when the name is not in it at all. Only names written as one word can be found this way (ORA, Aura and the rest of WAKE_NAMES).
 */
export function afterName(transcript: string, names: readonly string[]): string | null {
  const own = (s: string) => plain(s).replace(/[^\p{L}\p{N}]/gu, '')
  const targets = names.map(own).filter((n) => n.length >= MIN_WAKE_LENGTH)
  const words = transcript.trim().split(/\s+/).filter(Boolean)
  for (let i = 0; i < words.length; i++) {
    if (targets.includes(own(words[i]!))) return words.slice(i + 1).join(' ').replace(/^[\s,.:;!?-]+/, '').trim()
  }
  return null
}

/** True if the speech contains any of these ways of writing the name. */
export const heardAnyName = (transcript: string, names: readonly string[]) => names.some((n) => heardName(transcript, n))
