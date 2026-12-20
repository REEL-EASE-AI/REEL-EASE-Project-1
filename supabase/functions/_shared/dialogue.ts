/**
 * Understanding a turn before the model answers it. This file has no imports, so it runs in the browser, in Deno (the Edge function) and
 * in Node (the dev server and the tests) alike.
 *
 * What is worked out here, from the conversation and not from single keywords, is deterministic and testable:
 *   - the state of the dialogue (casual talk, a question, an explanation, advice, an instruction, a correction, a yes or no, ...),
 *   - the mood the words show (frustrated, tired, excited, ...), only from what was said, never kept anywhere,
 *   - the question it asked last that this message may be the answer to,
 *   - which of the person's own tasks, lists, events or reminders were mentioned lately (so "it" and "the previous one" can be resolved),
 *   - a shortened memory of the older part of a long conversation.
 * It then tells the model how to take the message, and, when the message is plainly not an instruction (a feeling, a thought, a request to
 * explain something), takes away the tools that change the person's data for that one reply, so chatting can never create or delete a task.
 * When in doubt nothing is taken away.
 */

export type Mood = 'frustrated' | 'excited' | 'confused' | 'uncertain' | 'disappointed' | 'urgent' | 'satisfied' | 'tired' | 'casual'

export type State =
  | 'casual' | 'information' | 'explanation' | 'advice' | 'task' | 'clarification'
  | 'correction' | 'follow_up' | 'problem_solving' | 'continuation' | 'cancellation' | 'confirmation'

export interface Msg { role: 'user' | 'assistant'; content: string }
export interface Item { id: string; text: string }

/** Lower case, curly quotes straight, symbols gone, spaces collapsed. A question mark is kept: it matters. */
const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}\s'?]/gu, ' ').replace(/\s+/g, ' ').trim()
const clip = (s: string, n: number) => {
  if (s.length <= n) return s
  let cut = s.slice(0, n - 1)
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1) // not in the middle of an emoji
  return `${cut.trimEnd()}\u2026`
}
/** One line, without control characters or quote marks: what goes into the instructions as a name or a quotation cannot add a line or end its quotation. */
const oneLine = (s: string) => s.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/"/g, "'").replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------------------------------------------------
// Mood
// ---------------------------------------------------------------------------------------------------------------------

const MOODS: Array<[Mood, RegExp]> = [
  ['frustrated', /\b(?:frustrat\w*|annoy\w*|fed up|sick of|irritat\w*|infuriat\w*|furious|angry|hate (?:this|it)|ugh+|argh+|so stupid|ridiculous|(?:it|this|that|nothing|everything|app|page|button|screen|site|website)(?:'s| is| still| still is)? (?:still )?(?:not|isn'?t|won'?t|doesn'?t|does not) (?:working|work)|not working (?:properly|right|again|anymore)|nothing (?:is )?(?:working|works)|(?:tried|trying|tried to) .{0,40}(?:times|again)|again and again|over and over|keeps? (?:failing|crashing|breaking)|still (?:broken|wrong|failing))\b/],
  ['disappointed', /\b(?:disappoint\w*|let down|bummed|gutted|didn'?t (?:work out|get (?:it|the|in|through))|gave up|fell through|failed|no luck|so close)\b/],
  ['tired', /\b(?:exhaust\w*|tired|worn out|drained|long day|burn(?:t|ed) out|knackered|wiped out|no energy|sleepy)\b/],
  ['confused', /\b(?:confus\w*|don'?t (?:understand|get it|get this)|do not understand|no idea (?:what|how|why)|makes? no sense|i'?m lost|lost me|what does that mean)\b/],
  ['urgent', /\b(?:urgent\w*|asap|immediately|hurry|running late|no time|in a rush|due in (?:an|a few|\d+) (?:hour|minute)s?)\b/],
  ['excited', /\b(?:finally|can'?t wait|so excited|excited|amazing|great news|i did it|we did it|nailed it|got the job|(?:i|we|they|he|she) passed (?:the |my |an? )?(?:exam|test|interview|course|audit|class|module|assessment|finals?|bar)|aced|thrilled|best day|good news)\b/],
  ['uncertain', /\b(?:not sure|unsure|i guess|i don'?t know (?:if|whether|what|which)|wondering (?:if|whether)|torn between|can'?t decide|on the fence|not certain)\b/],
  ['satisfied', /\b(?:perfect|that works|exactly what i|love it|nice one|brilliant|that'?s (?:great|good|fine)|sounds good|happy with)\b/],
]

/** The moods the words show, strongest first (at most two). Only what was said counts: nothing is guessed from anything else. */
/** "Not perfect", "not happy with it", "isn't great": praise that is taken back is not read as praise. */
const NEGATED = /\b(?:not|never|no|isn'?t|wasn'?t|aren'?t|don'?t|doesn'?t|didn'?t|hardly)\s+(?:(?:very|really|that|so|quite|exactly)\s+)?(?:perfect|happy with|love it|great|good|fine|brilliant|what i)\b/g

export function readMood(text: string): Mood[] {
  const t = norm(text).replace(NEGATED, ' ')
  const out: Mood[] = []
  for (const [mood, re] of MOODS) if (re.test(t) && out.length < 2) out.push(mood)
  return out.length ? out : ['casual']
}

// ---------------------------------------------------------------------------------------------------------------------
// The state of the dialogue
// ---------------------------------------------------------------------------------------------------------------------

const DAYS = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday'
const FILLERS = `no|nope|wait|sorry|never mind|forget it|hmm|ah|erm|ora|taskflo|taskflow|please|ok|okay|and|also|then|now|just|hey|hi|hello|thanks|thank you|great|cool|nice|sure|yeah|yes|well|so|oh|um|uh|actually|right|tomorrow|tonight|today|next \\w+|this \\w+|on (?:${DAYS})|${DAYS}`
const LEAD = `(?:(?:${FILLERS})\\s+)*`
// "Never mind" and the like, only when that is all there is: "never mind, add milk" is an instruction.
const CANCEL = new RegExp(`^(?:(?:ok|okay|no|oh|actually|wait|please|sorry)\\s+)*(?:never ?mind|forget (?:it|that|about it)|scrap (?:it|that)|cancel (?:it|that)|drop (?:it|that)|leave it|don'?t bother|do not bother|skip (?:it|that))(?:\\s+(?:please|thanks|thank you|now|for now|then|all of it))?\\s*\\??$`)
// A correction says so in its words ("make that Friday", "I meant", "instead"), or opens with "actually" and then does not go on to a new instruction.
const CORRECT_STRONG = new RegExp(`\\b(?:i mean|i meant|make (?:it|that|them) (?:for |on |at |to )?(?:${DAYS}|tomorrow|today|tonight|noon|midnight|\\d+\\w*|high|low|medium|urgent|earlier|later|first|next \\w+)|change (?:it|that|them) to|not (?:that|this)\\b|instead|scratch that)\\b`)
const CORRECT_LEAD = /^(?:(?:no|nope|oh|ok|okay|sorry|um|uh|hmm)\s+)*(?:actually|no wait|wait no)\b/
const CONFIRM_YES = /^(?:(?:ok|okay|well|so|oh)\s+)*(?:yes|yeah|yep|yup|sure|ok|okay|correct|exactly|go ahead|do it|please do|that'?s (?:right|correct)|sounds good)\b/
const CONFIRM_NO = /^(?:no|nope|not now|no thanks|no thank you|don'?t(?: do (?:it|that))?|do not(?: do (?:it|that))?)\s*$/
const CONTINUE = /^(?:go on|continue|keep going|carry on|tell me more|go ahead and continue)\b|^(?:and then|then what|what else|more|next|and)(?:\s+(?:please|one|step))?\s*\??$/
const CLARIFY = /\b(?:what do you mean|what does that mean|i don'?t understand (?:that|what you)|can you (?:repeat|say that again|explain that)|say that again|come again|pardon|huh)\b|^which one do you mean|^(?:which one|what|which|sorry)\?$/
const VERBS = '(?:add|create|make|set|schedule|remind|delete|remove|cancel|move|change|rename|complete|finish|mark|reopen|reschedule|plan|organi[sz]e|sort|reorder|prioriti[sz]e|put|turn|switch|open|update|edit|clear|book|assign|archive|duplicate|merge|postpone|snooze|show|list)'
const ACTION = new RegExp(`\\b${VERBS}\\b`)
// Verbs that are tasks in someone's day more than they are things to do in the app ("call Sandra", "buy milk"): they count against calling a message chat.
const MORE = '(?:call|buy|pay|send|email|text|tell|ask|get|bring|pick|take|fix|write|renew|block|grab|order|return|pack|clean|check|find|start|prepare|submit|review|read|study|practi[sc]e|cook|water|feed|walk|drive|message|ring|phone|invite|print|book|cancel)'
const MORE_RE = new RegExp(`\\b${MORE}\\b`)
// ...and the plain commands among them, which start a message that is an instruction ("call Sandra at 5", "buy milk"): not "write", "read" or "tell", which start requests for text.
const MORE_START = '(?:call|buy|pay|send|email|text|bring|pick|renew|block|grab|order|fix|invite|ring|phone|print|return|pack|clean|cook|water|feed|walk)'
// More plain commands for putting something somewhere or taking it away ("pencil in", "bump", "chuck", "tick off").
const EXTRA = '(?:pencil|slot|chuck|dump|tick|knock|whack|jot|swap|shift|bump|push|pull|flag|pin|tag|mute|silence|undo|unpin|uncheck|park|defer|delay|ditch|bin|trash|erase|squeeze|drop|skip|forward|notify|ping|nudge)'
const STARTS_WITH_ANY = new RegExp(`^${LEAD}(?:${VERBS.slice(3, -1)}|${MORE_START.slice(3, -1)}|${EXTRA.slice(3, -1)}|do (?:it|that|this|them)|go ahead)\\b`)
// Those, and a few more that only count against calling a message chat.
const EXTRA_RE = new RegExp(`\\b(?:${EXTRA.slice(3, -1)}|log|star|note|file|save|record|enter|track|copy|sync|insert|attach|resume|pause)\\b`)
// A time or a day in a message makes it something to do, not just something said.
const TIMEISH = /\b(?:tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|noon|midnight|asap)\b|\bat \d|\b\d{1,2} ?(?:am|pm)\b|\b\d{1,2}[:.]\d{2}\b|\bnext \w+|\bin \d+ \w+|\bon the \d|\bby (?:\w+day|tomorrow|noon|tonight|the end)\b|\bthis (?:morning|afternoon|evening)\b|\blater\b|\bo'?clock\b|\bat (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/
const VERB_WORDS = new Set('add create make set schedule remind delete remove cancel move change rename complete finish mark reopen reschedule plan organise organize sort reorder prioritise prioritize put turn switch open update edit clear book assign archive duplicate merge postpone snooze show list'.split(' '))
const OBJECT_WORDS = new Set('a an the my this that it them these those new all every our me to on off up'.split(' '))
const NOT_COMMANDING = new Set(["i", "i'm", "i've", "i'll", "i'd", 'we', "we've", "we'll", "we're", 'they', 'he', 'she', 'who', 'you', "you've", "you'd"])
/** A verb that does something in the app, followed by what it is done to ("add a", "delete the", "remove it"), and not said about themselves ("I set a record"). */
function directsSomething(t: string): boolean {
  const w = t.split(' ')
  for (let i = 0; i < w.length - 1; i++) if (VERB_WORDS.has(w[i]!) && OBJECT_WORDS.has(w[i + 1]!) && (i === 0 || !NOT_COMMANDING.has(w[i - 1]!))) return true
  return false
}
/** After a thought or a feeling, an instruction in a later part of the sentence ("I was thinking, add milk to my list"; "sometimes I forget, so add keys to my tasks"). */
function laterImperative(text: string): boolean {
  // Speech has no commas: "I was thinking add milk to my list", "thinking about tomorrow move the gym".
  const spoken = norm(text)
  const open = THINKING.exec(spoken)
  if (open) {
    const rest = spoken.slice(open.index + open[0].length).replace(/^(?:(?:about|of|that|it|maybe|perhaps|we|i)\s+)+/, '').trim()
    if (rest && (STARTS_WITH_ANY.test(rest) || directsSomething(rest))) return true
  }
  const parts = text.split(/[,;:.!\u2014]|\s-\s|\b(?:so|then|but|and then)\b/i).map(norm).filter(Boolean)
  return parts.slice(1).some((p) => STARTS_WITH_ANY.test(p) || directsSomething(p))
}
const ASKS_YOU = /\b(?:i want you to|i need you to|i'?d like you to|i would like you to|(?:get|have|ask|need|want) you to|i need (?:a|an|the|some)|if you (?:could|can|would)|you(?:'d| could| would| might| may)|can you|could you|would you|will you|please|let'?s|go ahead and|remind me|you should|you can|(?:can|could|may) i (?:have|get)|i(?:'d| would) like (?:a|an|the|some)|i want (?:a|an|the|some)|is it possible to)\b/
const OBLIGATION = /\b(?:i (?:need|have|got|must|ought) to|don'?t forget|do not forget|remember to)\b|\bi should\b/
const THINKING = /\b(?:i(?:'m| am) (?:thinking|wondering)|i was (?:thinking|wondering)|i(?:'ve| have) been (?:thinking|wondering)|thinking (?:about|of)|i keep (?:thinking|wondering))\b/
const REFLECTIVE = /\b(?:i(?:'m| am) (?:thinking|wondering)|i was (?:thinking|wondering)|i(?:'ve| have) been (?:thinking|wondering)|i (?:think|guess|feel like) i (?:should|could|might|ought)|i wonder (?:if|whether)|maybe i|perhaps i|i might|sometimes i|thinking (?:about|of)|i keep (?:thinking|wondering))\b/
const EXPLAIN = /^(?:explain|how (?:does|do|did|is|are|can|would|come)|why (?:is|are|does|do|did|can'?t|isn'?t|don'?t)|what (?:is|are|was|were|does|do|did)|what'?s the difference|tell me (?:about|how|why)|teach me|walk me through|describe|define|who (?:is|was)|give me an? (?:overview|summary))\b/
const DATA = /\b(?:my|i have|do i have|am i|on my|today|tomorrow|tonight|this week|next week|overdue|due|scheduled|lists?|tasks?|reminders?|schedule|calendar|agenda|appointments?|events?)\b/
const INFO = /^(?:what(?! (?:a|an)\b)|when|where|which|how many|how much|is there|are there|do i|did i|am i|have i|show me|list|read|tell me what)\b/
const ADVICE = /\b(?:should i|what do you think|do you think|would you (?:recommend|suggest)|any (?:advice|tips|suggestions|ideas)|how (?:can|do|should) i (?:get|become|improve|stop|start|manage|deal|handle|learn|decide)|what would you do|your (?:opinion|view|take)|is it (?:a good idea|worth))\b/
const PROBLEM = new RegExp(`\\b(?:(?:not working|isn'?t working|is not working|doesn'?t work|does not work)(?! (?:on|at|from|until|today|tomorrow|tonight|this|next|late|nights?|weekends?|in|${DAYS})\\b)|won'?t (?:work|load|start|run|save)|bug|error|broken|stuck|crash\\w*|can'?t figure|cannot figure|fails?|failing|failed|something'?s wrong|what'?s wrong|issue with|problem with|trouble with)\\b`)
const CHIT_CHAT = /^(?:hi|hello|hey|yo|good (?:morning|afternoon|evening|night)|how are you|how'?s it going|what'?s up|thanks|thank you|lol|haha|wow|cool|nice|great|ok cool)\b/
const FOLLOWS = /^(?:and|also|what about|how about|and what about|plus|then)\b/
const LONG_FORM = /\b(?:write|draft|compose|essay|story|poem|speech|letter|email|article|blog|report|summari[sz]e|translate|explain|teach|walk me through|step by step|in detail|detailed|brainstorm|compare|code|program|script|function|algorithm|lesson|outline)\b/

export interface Turn {
  state: State
  moods: Mood[]
  /** The last thing it asked, when the message may be the answer to it. Empty when it did not ask. */
  open: string
  /** A thought or a feeling, not an instruction ("I think I should organise my projects better"). */
  reflective: boolean
  /** Plain words that ask for something to be done. */
  actionable: boolean
  /** The message is plainly not an instruction, so nothing may be changed in the reply to it. */
  locked: boolean
  /** The answer may need to be long (an essay, an explanation, some code), so it gets more time. */
  longForm: boolean
  /** The person's own things mentioned in the last few messages, newest first. */
  recent: Item[]
  /** The message points back at something ("move it", "that one", "the previous one", "again"). */
  refers: boolean
}

const FILLER = new Set('the and for with from that this your have task tasks list lists reminder reminders event meeting call about into over under before after then than when what which where will would could should please add'.split(' '))
const wordsOf = (s: string) => norm(s).replace(/\?/g, ' ').split(' ').filter(Boolean)

/** A message that ends on a question, even with a closing quote, bracket, emoji or stars after the question mark. */
const ENDS_ASKING = /\?[\s"'\u2019\u201d)\]*_!.\u2026\uFE0F\p{Extended_Pictographic}]*$/u

/** Where the sentence that ends at `end` begins: after the last ". ", "! ", "? " or line break before it ("10.30" and "Dr. Smith" are not read as ends). Linear. */
function sentenceStart(t: string, end: number): number {
  for (let i = end; i > 0; i--) {
    const c = t[i - 1]!
    if (c === '\n' || ((c === '.' || c === '!' || c === '?') && /\s/.test(t[i] ?? ' '))) return i
  }
  return 0
}
/** The last sentence of a message, or the last two when it is a fragment ("Dr. Smith to Friday?"). Only the end of the message is looked at. */
function lastSentence(s: string): string {
  const t = s.trim().slice(-600)
  let end = t.length
  while (end > 0 && /[.!?\s]/.test(t[end - 1]!)) end--
  let start = sentenceStart(t, end)
  for (let k = 0; k < 2 && t.slice(start).trim().length < 18 && start > 0; k++) {
    let e = start
    while (e > 0 && /[.!?\s]/.test(t[e - 1]!)) e--
    start = sentenceStart(t, e)
  }
  return t.slice(start).trim()
}

/** Reads the latest message of `history` (a person's) in the light of what came before it. */
export function readTurn(history: readonly Msg[], items: readonly Item[] = []): Turn {
  const lastAt = history.length - 1
  const lastMsg = history[lastAt]
  const text = lastMsg && lastMsg.role === 'user' ? lastMsg.content : ''
  const t = norm(text)
  const wc = t ? t.split(' ').length : 0
  let prev = ''
  for (let i = lastAt - 1; i >= 0; i--) if (history[i]!.role === 'assistant') { prev = history[i]!.content; break }
  const asked = ENDS_ASKING.test(prev.trim())
  // A short question is kept whole ("I can put a plan in your schedule. Want me to do that?"); a long answer that ends in one is kept by its last sentence.
  const open = asked ? oneLine(prev.trim().length <= 240 ? prev : clip(lastSentence(prev), 200)) : ''
  const hadBefore = history.length > 1

  const moods = readMood(text)
  const instructs = ASKS_YOU.test(t)
  const later = laterImperative(text)
  const reflective = REFLECTIVE.test(t) && !instructs && !later
  const verbish = ACTION.test(t) || MORE_RE.test(t) || EXTRA_RE.test(t) || TIMEISH.test(t) // anything in it that could be something to do
  const actionable = !reflective && (later || STARTS_WITH_ANY.test(t) || (ACTION.test(t) && (instructs || /\b(?:i want|i need)\b/.test(t) || directsSomething(t))))
  const obligation = OBLIGATION.test(t) && !/\b(?:i (?:think|guess)|maybe|perhaps) i should\b/.test(t)
  const data = DATA.test(t)
  const restAfterActually = t.replace(CORRECT_LEAD, '').trim()
  const correcting = hadBefore && (CORRECT_STRONG.test(t) || (CORRECT_LEAD.test(t) && !STARTS_WITH_ANY.test(restAfterActually) && !directsSomething(restAfterActually) && !ASKS_YOU.test(restAfterActually) && !OBLIGATION.test(restAfterActually)))

  let state: State = 'casual'
  let chat = false // positive evidence that this is talk and not an instruction
  if (CANCEL.test(t) && wc <= 6) state = 'cancellation'
  else if (correcting) state = 'correction'
  else if (open && wc <= 6 && !verbish && (CONFIRM_YES.test(t) || CONFIRM_NO.test(t))) state = 'confirmation'
  else if (CONTINUE.test(t) && wc <= 5) state = 'continuation'
  else if (CLARIFY.test(t) && wc <= 10) state = 'clarification'
  else if (actionable) state = 'task'
  else if (PROBLEM.test(t)) { state = 'problem_solving'; chat = !obligation && wc <= 25 }
  else if (FOLLOWS.test(t)) state = 'follow_up'
  else if (ADVICE.test(t) || reflective) { state = 'advice'; chat = true }
  else if (EXPLAIN.test(t) && !data) { state = 'explanation'; chat = true }
  else if (INFO.test(t) || (/\?$/.test(t) && data)) state = 'information'
  else if (open && wc <= 12) state = 'follow_up'
  else { state = 'casual'; chat = (CHIT_CHAT.test(t) && wc <= 10) || (moods.some((m) => m !== 'casual' && m !== 'urgent') && wc <= 30) }

  // Locked only on positive evidence that it is talk or a thought, and never when anything in it could be an instruction or the answer to a question
  // it asked: "I think I should organise my projects" is a thought; "my page isn't working, add a task to fix it", "call Sandra at 5" and "I need to call Sandra" are not.
  const mayAct = state === 'task' || state === 'correction' || state === 'confirmation' || state === 'cancellation' || Boolean(open) || instructs || actionable
  const locked = !mayAct && !obligation && ((reflective && !TIMEISH.test(t)) || (chat && !verbish))
  // A long piece to write or explain, not an instruction that happens to mention one ("remind me to email Sandra"); and "continue" carries on a long one.
  const wasLong = prev.length > 1500 || /That was cut off\. Say continue and I will go on\./.test(prev)
  const longForm = state === 'explanation' || (LONG_FORM.test(t) && state !== 'task' && !actionable) || ((state === 'continuation' || state === 'follow_up') && wasLong)

  // Which of their own things came up lately: by the words they or it used for them, at word boundaries, the last one mentioned first.
  const recent: Item[] = []
  const seen = new Set<string>()
  const named = items.map((it) => { const words = wordsOf(it.text); return { it, words, name: words.join(' '), sig: words.filter((w) => w.length >= 4 && !FILLER.has(w)) } })
  for (let i = lastAt; i >= 0 && i >= lastAt - 8 && recent.length < 5; i--) {
    const ws = wordsOf(history[i]!.content.slice(0, 4000))
    const padded = ` ${ws.join(' ')} `
    const have = new Set(ws)
    const starts = new Set(ws.filter((w) => w.length >= 5).map((w) => w.slice(0, 5)))
    const hits: Array<{ it: Item; at: number }> = []
    for (const { it, name, sig } of named) {
      if (seen.has(it.id) || name.length < 3) continue
      const exact = padded.indexOf(` ${name} `)
      if (exact >= 0) { hits.push({ it, at: padded.slice(0, exact).split(' ').length }); continue }
      const got = sig.filter((w) => have.has(w) || (w.length >= 5 && starts.has(w.slice(0, 5))))
      if (got.length >= 1 && got.length * 2 >= sig.length) hits.push({ it, at: Math.max(...got.map((w) => ws.findIndex((x) => x === w || (w.length >= 5 && x.startsWith(w.slice(0, 5)))))) })
    }
    hits.sort((a, b) => b.at - a.at)
    for (const h of hits.slice(0, 3)) { seen.add(h.it.id); recent.push(h.it); if (recent.length >= 5) break }
  }
  const refers = /\b(?:it|that|this|them|those|these|one|ones|previous|last|same|again|other)\b/.test(t)
  return { state, moods, open, reflective, actionable, locked, longForm, recent, refers }
}

// ---------------------------------------------------------------------------------------------------------------------
// Context: what goes to the model from a long conversation
// ---------------------------------------------------------------------------------------------------------------------

/** How many of the latest messages are taken in at all, and how many of those are kept word for word (the rest are summarised). */
export const TAKEN = 40
export const VERBATIM = 16
/** The latest few messages keep their full length (an answer the person now wants shortened, translated or continued); older ones are cut. */
const FULL = 4
const FULL_CLIP = 16000
const OLD_CLIP = 1500

/** Cuts a conversation to what is worth sending: the latest messages, the very latest whole, the rest shortened. */
export function clipHistory<T extends { content: string }>(messages: readonly T[]): T[] {
  const taken = messages.slice(-TAKEN)
  return taken.map((m, i) => ({ ...m, content: clip(m.content, i >= taken.length - FULL ? FULL_CLIP : OLD_CLIP) }))
}

/**
 * The conversation as the model gets it: the latest messages word for word, and a short memory of what came before them, so a long talk
 * stays cheap without being forgotten. No model is asked to summarise: it is made from the person's own words and the questions it asked.
 */
export function fitContext<T extends Msg>(all: readonly T[]): { messages: T[]; earlier: string } {
  const taken = clipHistory(all)
  if (taken.length <= VERBATIM) return { messages: taken, earlier: '' }
  let cut = taken.length - VERBATIM
  while (cut < taken.length - 1 && taken[cut]!.role === 'assistant') cut++ // it starts on the person's turn
  const older = taken.slice(0, cut)
  const lines: string[] = []
  for (const m of older.slice(-14)) {
    if (m.role === 'user') lines.push(`they said: "${clip(oneLine(m.content), 110)}"`)
    else if (ENDS_ASKING.test(m.content.trim())) lines.push(`you asked: "${clip(oneLine(lastSentence(m.content)), 110)}"`)
  }
  let earlier = lines.join('\n')
  if (earlier.length > 1100) earlier = earlier.slice(earlier.length - 1100).replace(/^[^\n]*\n/, '')
  return { messages: taken.slice(cut), earlier }
}

// ---------------------------------------------------------------------------------------------------------------------
// Telling the model how to take the message
// ---------------------------------------------------------------------------------------------------------------------

const STATE_LINE: Record<State, string> = {
  casual: 'They are talking. Talk back like a person: react to what they said and tie it to what they told you before.',
  information: 'They want to know something about their own data. Answer it directly from the data, in the fewest words that are complete.',
  explanation: 'They want something explained. Explain it in plain words at the depth the question needs, with an example when it helps.',
  advice: 'They want your view, or they are thinking something through. Give a real, reasoned opinion or the one or two things that matter, say which part is fact and which is your opinion, and ask what matters most to them only if the answer would change yours.',
  task: 'This is an instruction. Do it in this reply with the matching tool, asking only for what is missing, and report only what really happened.',
  clarification: 'They did not follow your last message. Say it again in different, simpler and shorter words; do not repeat it word for word.',
  correction: 'They are correcting something they or you just said. Apply the correction to the earlier request, or edit the change you just made (do not create another one), keep everything they did not change, and say what changed. If nothing has been done yet and something is still missing, ask only for that.',
  follow_up: 'They are replying to what you just said or asked, or carrying on with the same subject. Take it as the answer or the next step of that, not as a new subject, and do not ask for what they already told you.',
  problem_solving: 'They have a problem. Work on it: ask for the one specific thing you need (the error, what they tried) or give the next concrete step, one step at a time.',
  continuation: 'They want you to go on. Continue from where you stopped; do not start over or summarise first.',
  cancellation: 'They are calling something off. If it is something you only proposed or they only planned to do, drop it and say so. If it is a change you just made, say what is still in place and use the right tool to reverse it. If it is one of their own tasks, reminders or events, cancel or delete that one with the matching tool.',
  confirmation: 'They are answering yes or no to your question. If yes, do what you proposed now; if no, drop it and move on. Do not ask again.',
}

const MOOD_LINE: Record<Exclude<Mood, 'casual'>, string> = {
  frustrated: 'frustrated: acknowledge it in a few natural words ("That sounds frustrating"), without gushing, then move straight to something useful: a different angle or the next step.',
  excited: 'pleased or excited: share it briefly in your own words and ask what is next; no lecture.',
  confused: 'confused: slow down, use simpler words and one idea at a time.',
  uncertain: 'unsure: help them decide with the main options and the one you would lean to, labelled as your opinion.',
  disappointed: 'let down: acknowledge it briefly and plainly, no cheerleading, and offer a way forward if they want one.',
  urgent: 'short of time: be quick and direct, the answer or the action first, nothing extra.',
  satisfied: 'satisfied: keep it light and do not offer more help.',
  tired: 'tired: acknowledge it simply, and you may ask whether they would like a break or a look at what is left (a question, never an order).',
}

/** The lines added to the model's instructions for this message. Empty when there is nothing to say beyond what it already knows. */
export function understandingNote(turn: Turn, earlier = ''): string {
  const feeling = turn.moods.some((m) => m !== 'casual')
  // A plain instruction or question about their data needs nothing the main instructions do not already say.
  // What they mentioned lately matters when this message points back at something, or carries on from it. A message that names what it means needs no help.
  const carriesOn = turn.state === 'follow_up' || turn.state === 'correction' || turn.state === 'confirmation' || turn.state === 'continuation' || turn.state === 'clarification' || turn.state === 'cancellation'
  const recent = turn.recent.length > 0 && (turn.refers || carriesOn) ? turn.recent : []
  if ((turn.state === 'task' || turn.state === 'information') && !feeling && !turn.open && !recent.length && !earlier && !turn.locked) return ''
  const lines: string[] = [`- ${STATE_LINE[turn.state]}`]
  if (turn.locked) lines.push('- This message is not an instruction. You cannot change anything in their tasks in this reply, so do not say or suggest that you have; talk about it. If something would really help, you may offer it as a question.')
  const feelings = turn.moods.filter((m): m is Exclude<Mood, 'casual'> => m !== 'casual')
  if (feelings.length) lines.push(`- Their words sound ${feelings.map((m) => MOOD_LINE[m]).join(' Also ')} You do not feel any of this yourself: respond to it, never say you share it.`)
  if (turn.open) lines.push(`- You had just asked: "${turn.open}" Their message is probably the answer to that.`)
  if (recent.length) lines.push(`- They or you mentioned lately (so "it", "that one" and "the previous one" mean one of these): ${recent.map((i) => `"${clip(oneLine(i.text), 60)}" (id ${i.id})`).join('; ')}.`)
  if (earlier) lines.push(`- Earlier in this conversation, shortened:\n${earlier.split('\n').map((l) => `  ${l}`).join('\n')}`)
  return `\n\nHow to take their latest message (worked out from the whole conversation, not from single words):\n${lines.join('\n')}`
}

export interface Understood { messages: Msg[]; note: string; turn: Turn }

/** Everything the server works out before asking the model: the messages to send, the lines to add to its instructions, and how the turn was read. */
export function understand(all: readonly Msg[], items: readonly Item[] = []): Understood {
  const { messages, earlier } = fitContext(all)
  const turn = readTurn(messages, items)
  return { messages, note: understandingNote(turn, earlier), turn }
}

/** The tools for this reply: when the message is not an instruction, none of those that change their data. */
export function toolsFor<T extends { name: string }>(turn: Turn, tools: readonly T[]): T[] {
  return turn.locked ? tools.filter((t) => !t.name.startsWith('propose_')) : [...tools]
}

/** The person's own things, from the data the model is shown, in the shape readTurn takes. */
export function itemsFrom(snap: { tasks?: unknown; lists?: unknown; schedule?: unknown; reminders?: unknown }): Item[] {
  const out: Item[] = []
  const take = (rows: unknown, field: string) => {
    if (!Array.isArray(rows)) return
    for (const r of rows) {
      const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
      if (typeof o.id === 'string' && typeof o[field] === 'string' && (o[field] as string).trim()) out.push({ id: o.id, text: (o[field] as string).trim() })
    }
  }
  take(snap.tasks, 'text')
  take(snap.lists, 'name')
  take(snap.schedule, 'title')
  take(snap.reminders, 'title')
  return out
}

// ---------------------------------------------------------------------------------------------------------------------
// Turn-taking on the phone side: has the person finished?
// ---------------------------------------------------------------------------------------------------------------------

/** Words a sentence does not end on: after one of these the person is still going. */
const TRAILING = new Set(['and', 'but', 'or', 'because', 'the', 'a', 'an', 'my', 'if', 'when', 'um', 'uh', 'er', 'erm', 'also', 'plus', 'your', 'our', 'their'])
/** These end a sentence that is not finished ("remind me to"), but also a question that is ("who am I meeting with?"). */
const PREPOSITIONS = new Set(['to', 'of', 'with', 'for', 'about', 'by', 'from', 'into', 'than', 'as', 'at', 'which'])
const BARE_VERB = /^(?:please\s+)?(?:remind me|add|create|make|set|schedule|delete|remove|move|change|rename|mark|reopen|reschedule|put|update|edit|book|assign|call|buy|send|email|text)(?:\s+(?:me|a|an|the|my))?$/

/** What people say while they think, between the two halves of a sentence ("hold on", "um", "let me think"). */
export const isThinkingAloud = (text: string) => /^(?:hold on|hang on|wait|one (?:second|moment|sec)|just a (?:moment|second|sec)|give me a (?:moment|second|sec)|let me think|hmm+|um+|uh+|er+|erm)(?: a (?:moment|second|sec))?\s*$/.test(norm(text))

/** The rest of a sentence put after its first half, unless the person started again ("remind me to", then "remind me to call Sandra"): then it is the second try alone. */
export function joinSpeech(held: string, next: string): string {
  const a = norm(held).replace(/\?/g, '').split(' ').filter(Boolean)
  const b = norm(next).replace(/\?/g, '').split(' ').filter(Boolean)
  const n = Math.min(a.length, 2)
  return n > 0 && b.length >= n && a.slice(0, n).every((w, i) => w === b[i]) ? next : `${held} ${next}`
}

/**
 * Whether what was heard sounds like the first part of a sentence (it stops on "and", "to", "the", or is a bare "remind me"), so the
 * rest should be waited for a moment instead of being answered half said.
 */
export function looksUnfinished(text: string): boolean {
  const t = norm(text).replace(/\?/g, '')
  if (!t) return false
  const w = t.split(' ')
  const lastWord = w[w.length - 1]!
  if (TRAILING.has(lastWord)) return true
  if (PREPOSITIONS.has(lastWord) && !/^(?:what|who|whom|whose|which|where|how)\b/.test(t)) return true
  if (/[,\u2026-]\s*$/.test(text.trim())) return true
  return w.length <= 3 && BARE_VERB.test(t)
}
