/**
 * Whether a message is only the person asking what Taskflo AI (ORA) has learned about them ("what do you know about me"). That is
 * answered from the saved notes themselves, exactly, not by the model, so it can never say more or less than is really kept.
 *
 * It matches only a message that is nothing but that, so "what do you know about the dentist" goes to the assistant as usual.
 */
const ASKS = /^(?:(?:ok|okay|hey|so|ora|tell me|show me|list)\s+)*what (?:do |did |have |are )?you (?:know|learned|learnt|remember|remembered|noted|kept|got)(?: about me| on me| so far| of me)?$|^(?:what is|whats|what's|what are) (?:in )?(?:my notes|the notes|your notes)$/

export function asksWhatYouKnow(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > 0 && t.length <= 60 && ASKS.test(t)
}
