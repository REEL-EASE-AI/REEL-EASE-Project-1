/**
 * Whether a message is the person taking back what ORA just did ("undo", "undo that", "never mind", "I changed my mind").
 * There is no Undo button: they say it, in the chat or out loud, within 30 seconds of the change.
 *
 * It only matches a message that is nothing but that, so a task that happens to contain the word ("Undo the formatting on the
 * report") or a different request ("Cancel that appointment with Sam") goes to the assistant as usual.
 */
const LEAD = '(?:(?:ok|okay|no|nope|oh|wait|hold on|hey|hmm|uh|um|actually|sorry|please|yes)\\s+)*'
const TAIL = '(?:\\s+(?:please|thanks|thank you))?'
const THAT = '(?:that|it|this|all that|everything|those|those changes?|the change|the last (?:change|one|thing)|what you (?:just )?did)'

const BODIES = [
  `(?:undo|revert|reverse)(?:\\s+${THAT})?`,
  `(?:cancel|scrap|discard|forget|ignore)\\s+${THAT}`,
  `take\\s+${THAT}\\s+back`,
  `put\\s+${THAT}\\s+back(?:\\s+(?:the way it was|as it was))?`,
  `(?:never\\s?mind|nevermind)(?:\\s+(?:that|it))?`,
  `(?:i\\s+)?(?:changed|change) my mind(?:\\s+about\\s+(?:that|it))?`,
  `(?:don'?t|do not)\\s+(?:do|make)\\s+(?:that|it|this)`,
  `(?:i\\s+)?(?:didn'?t|did not)\\s+mean\\s+(?:that|it)`,
  `(?:that|it)(?:\\s+was|'s|\\s+is)\\s+(?:a\\s+)?(?:mistake|wrong|not what i (?:asked|wanted|meant))`,
  `not what i (?:asked|wanted|meant)`,
  `wrong one`,
]

const ASKS = new RegExp(`^${LEAD}(?:${BODIES.join('|')})${TAIL}$`)

export function asksToUndo(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > 0 && t.length <= 70 && ASKS.test(t)
}
