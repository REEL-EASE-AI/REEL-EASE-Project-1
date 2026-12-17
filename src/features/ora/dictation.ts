import type { OraAccount } from './oraSettings'

/**
 * Cleans up what the recogniser heard, the way a careful assistant would write it down: it always takes out filler sounds and
 * tidies the punctuation and capitals, and it uses the person's own words and corrections. Pure: the same text and settings always
 * give the same result, and nothing is ever added that was not said, except punctuation and capital letters.
 *
 * Order matters: pronunciations first (they turn what the recogniser keeps getting wrong into what was meant), then fillers,
 * then punctuation, and the vocabulary last so a name keeps its own capitals ("iPhone" stays "iPhone" at the start of a sentence).
 */
export type DictationOptions = Pick<OraAccount, 'vocabulary' | 'pronunciations'> & { lang?: string }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The phrase on its own: not in the middle of a longer word. (\b does not work for accented letters, so this does it by hand.) */
const whole = (phrase: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(phrase).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu')

// Only sounds that are never words in English ("mm" is left alone: it is a unit). Not used for other languages: "um" is a German
// word and a Portuguese one.
const FILLERS = /(?<![\p{L}\p{N}])(?:u+m+|u+h+m*|erm?|h+m+)(?![\p{L}\p{N}'’-])[,.]?\s*/giu
/** The text before a full stop ends in an initialism ("a.m", "e.g") or a title ("Dr", "Mr"): the stop does not end a sentence. */
const ABBREVIATION = /(?:^|[\s(])(?:(?:\p{L}\.)+\p{L}|mr|mrs|ms|dr|prof|st|vs|etc)$/iu
const QUESTION_WORDS = new Set([
  'who', 'whom', 'whose', 'what', 'when', 'where', 'why', 'how', 'which',
  'can', 'could', 'will', 'would', 'shall', 'should', 'do', 'does', 'did', 'is', 'are', 'am', 'was', 'were', 'have', 'has', 'may',
])

export function processDictation(input: string, o: DictationOptions): string {
  let t = input.replace(/\s+/g, ' ').trim()
  if (!t) return ''
  const english = !o.lang || o.lang.toLowerCase().startsWith('en')

  for (const p of o.pronunciations) t = t.replace(whole(p.heard), () => p.write)

  if (english) {
    t = t.replace(FILLERS, ' ').replace(/\s+/g, ' ').trim()
    if (!t) return ''
  }

  t = t
    .replace(/\s+([,.;:!?])/g, '$1') // no space before punctuation
    .replace(/([,;:!?])(?=[\p{L}\p{N}])/gu, '$1 ') // one space after it (not after a full stop: "3.5" and "a.m." stay as they are)
    .replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, lead: string, c: string, at: number, whole: string) =>
      // sentences start with a capital, unless the stop only ends an abbreviation ("a.m.", "e.g.", "Dr.")
      lead.startsWith('.') && ABBREVIATION.test(whole.slice(0, at)) ? m : lead + c.toLocaleUpperCase())
  if (english) t = t.replace(/(?<![\p{L}\p{N}'’])i(?=$|[\s,.;:!?]|'|’)/gu, 'I') // the word "I"
  if (!/[.!?…]["')\]]?$/.test(t)) {
    const first = t.split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}]/gu, '') ?? ''
    t += english && QUESTION_WORDS.has(first) ? '?' : '.'
  }

  for (const v of o.vocabulary) t = t.replace(whole(v), () => v)
  return t
}
