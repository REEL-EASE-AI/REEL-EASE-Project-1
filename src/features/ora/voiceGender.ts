/**
 * Female or male voice. A browser's speech voices do not say whether they are a woman's or a man's, so it is worked out from the
 * name the voice goes by ("Microsoft Zira", "Google UK English Female", "Samantha"). A voice that does not say, or whose name
 * is not known here, is left out of both: ORA would rather offer fewer voices than the wrong one. The sound is never changed to
 * make it fit (pitch is not used to turn one into the other).
 */
export type VoiceGender = 'female' | 'male'

const FEMALE = new Set([
  'zira', 'hazel', 'susan', 'heera', 'catherine', 'linda', 'aria', 'jenny', 'jane', 'nancy', 'sara', 'sonia', 'libby', 'ezinne', 'neerja', 'natasha',
  'clara', 'emily', 'leah', 'molly', 'michelle', 'maisie', 'elsa', 'ana', 'amber', 'ashley', 'cora', 'elizabeth', 'monica', 'jessa', 'sharon',
  'samantha', 'karen', 'moira', 'tessa', 'victoria', 'fiona', 'veena', 'allison', 'ava', 'kate', 'serena', 'nicky', 'zoe', 'joelle', 'noelle', 'martha',
  'vicki', 'siri', 'paulina', 'luciana', 'amelie', 'anna', 'laura', 'lekha',
  'mia', 'olivia', 'emma', 'grace', 'hedda', 'katja', 'elke', 'denise', 'eloise', 'brigitte', 'hortense', 'julie', 'helena', 'sabina', 'irina',
  'svetlana', 'huihui', 'yaoyao', 'ayumi', 'haruka', 'sayaka', 'heami', 'sunhi', 'tracy', 'hanhan',
])
const MALE = new Set([
  'david', 'mark', 'george', 'james', 'richard', 'ravi', 'sean', 'guy', 'davis', 'jason', 'tony', 'ryan', 'thomas', 'abeo', 'prabhat', 'mitchell', 'connor',
  'luke', 'william', 'brandon', 'christopher', 'eric', 'steffan', 'roger', 'andrew', 'brian', 'liam', 'alex', 'daniel', 'oliver', 'tom', 'evan', 'nathan',
  'aaron', 'gordon', 'lee', 'arthur', 'rishi', 'jorge', 'diego', 'juan', 'luca', 'yannick', 'markus', 'stefan', 'hans',
  'michael', 'conrad', 'claude', 'paul', 'pablo', 'raul', 'cosimo', 'filip', 'pavel', 'adam', 'kangkang', 'zhiwei', 'ichiro', 'naoki', 'daichi', 'keita', 'injoon', 'jacob',
])
/** Novelty and robot voices: never chosen for ORA by themselves. */
const ROBOTIC = new Set(['albert', 'bad', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'fred', 'good', 'hysterical', 'junior', 'organ', 'princess', 'ralph', 'trinoids', 'whisper', 'wobble', 'zarvox', 'superstar', 'jester'])

const wordsOf = (name: string) => name.toLowerCase().split(/[^a-z\u00c0-\u024f]+/).filter(Boolean)

/** What this voice's name says about whether it is a woman's or a man's, or null when it does not say or is not known. */
export function guessGender(voice: Pick<SpeechSynthesisVoice, 'name'>): VoiceGender | null {
  const words = wordsOf(voice.name)
  if (words.some((w) => ROBOTIC.has(w))) return null
  const female = words.includes('female') || words.includes('woman') || words.includes('girl')
  const male = words.includes('male') || words.includes('man') || words.includes('boy')
  if (female !== male) return female ? 'female' : 'male'
  if (female && male) return null
  const f = words.some((w) => FEMALE.has(w))
  const m = words.some((w) => MALE.has(w))
  if (f === m) return null
  return f ? 'female' : 'male'
}

/**
 * Whether a voice chosen by name goes with the kind that is chosen. A voice whose kind is not known goes with either. When the two
 * disagree (an older save, from before there was a setting for it), the kind wins, so "female" is never spoken by a man's voice.
 */
export const fitsGender = (voice: Pick<SpeechSynthesisVoice, 'name'>, gender: VoiceGender): boolean => {
  const guess = guessGender(voice)
  return guess === null || guess === gender
}

const baseLang = (tag: string) => tag.toLowerCase().split(/[-_]/)[0]
const sameTag = (a: string, b: string) => a.toLowerCase().replace('_', '-') === b.toLowerCase().replace('_', '-')

/**
 * The voices of this gender in the language (every region of it), best first. A voice on this computer always comes before one that
 * sends the text to its maker, whatever region the other is for; then the exact region, then the nicer-sounding ones. Online voices are
 * left out while offline.
 */
export function voicesFor(voices: readonly SpeechSynthesisVoice[], gender: VoiceGender, lang: string, online = true): SpeechSynthesisVoice[] {
  const base = baseLang(lang)
  const score = (v: SpeechSynthesisVoice) =>
    (v.localService ? 16 : 0) + (sameTag(v.lang, lang) ? 8 : 0) + (/natural|neural/i.test(v.name) ? 2 : 0) + (/premium|enhanced/i.test(v.name) ? 1 : 0) + (v.default ? 1 : 0)
  return voices
    .filter((v) => baseLang(v.lang) === base && guessGender(v) === gender && (online || v.localService))
    .map((v, i) => ({ v, i, s: score(v) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v)
}

/** The best voice of this gender for the language, or null when this browser has none. */
export const bestVoiceFor = (voices: readonly SpeechSynthesisVoice[], gender: VoiceGender, lang: string, online = true): SpeechSynthesisVoice | null =>
  voicesFor(voices, gender, lang, online)[0] ?? null
