/** Letters and numbers only, lower case, accents gone: "TaskFlow AI", "task flow A.I." and "Täsk-Flow ai" all look alike. */
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
const wordsOf = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const squash = (s: string) => wordsOf(s).join('')

/** Too short a name would fire on ordinary speech ("Al", "Bo"), so listening is not offered for it. */
export const MIN_WAKE_LENGTH = 3

/**
 * Did the speech contain the name, said as a whole? Speech recognition decides for itself where the spaces go in a
 * name (it may hear "TaskFlow AI" as "task flow A I"), so a run of up to six words counts if, joined up, it spells the
 * name. Whole words only: the name "Max" is not heard in "maximum".
 */
export function heardName(transcript: string, name: string): boolean {
  const target = squash(name)
  if (target.length < MIN_WAKE_LENGTH) return false
  const heard = wordsOf(transcript)
  for (let start = 0; start < heard.length; start++) {
    let joined = ''
    for (let end = start; end < heard.length && end < start + 6; end++) {
      joined += heard[end]
      if (joined === target) return true
      if (joined.length >= target.length) break
    }
  }
  return false
}
