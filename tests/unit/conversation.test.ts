import { CONVERSATION_MS, askedQuestion, echoShare, endsConversation, isStopOnly, overItsVoice, plainWords, sameWord, withoutEcho, worthTaking, type Moment } from '../../src/features/ai-assistant/conversation'
import { WAKE_NAMES } from '../../src/lib/wakeWord'

const quiet: Moment = { lastSpoken: '', sinceSpokeMs: Infinity, previous: '', sincePreviousMs: Infinity }
const take = (text: string, m: Partial<Moment> = {}) => worthTaking(text, { ...quiet, ...m })

describe('how long it stays with the person', () => {
  it('is fifty seconds', () => {
    expect(CONVERSATION_MS).toBe(50_000)
  })
})

describe('what is a request when the name is not said', () => {
  it('takes an ordinary sentence, and a single word that is a command', () => {
    expect(take('what is on my list today')).toBe(true)
    expect(take('add milk to my shopping list')).toBe(true)
    expect(take('undo')).toBe(true)
  })

  it('leaves out sounds and nothing at all', () => {
    for (const t of ['', '   ', 'a', 'uh', 'hmm', 'um uh', 'oh', 'mm-hm']) expect(take(t)).toBe(false)
  })

  it('leaves out a word or two of small talk, which is what a room full of talk is made of', () => {
    for (const t of ['yeah', 'ok', 'okay so', 'hello', 'hey', 'testing', 'no', 'right', 'sure']) expect(take(t)).toBe(false)
    expect(take('ok add milk')).toBe(true)
  })

  it('takes a lone digit as the answer to a question ("What time?" "9"), and not otherwise', () => {
    expect(take('9', { lastSpoken: 'What time?', sinceSpokeMs: 1500 })).toBe(true)
    expect(take('9')).toBe(false)
    expect(take('9', { lastSpoken: 'What time?', sinceSpokeMs: 60_000 })).toBe(false)
  })

  it('takes a short answer when it has just asked a question, and not later', () => {
    const asked = { lastSpoken: 'Which one, the dentist or the gym?', sinceSpokeMs: 2000 }
    expect(take('yes', asked)).toBe(true)
    expect(take('the dentist', asked)).toBe(true) // not its own voice: it was asking, and this is the answer
    expect(take('yes', { ...asked, sinceSpokeMs: 60_000 })).toBe(false)
  })

  it('leaves out what the recogniser is unsure of, but not what it does not say anything about', () => {
    expect(take('add milk to my shopping list', { confidence: 0.3 })).toBe(false)
    expect(take('add milk to my shopping list', { confidence: 0.5 })).toBe(true)
    expect(take('add milk to my shopping list', { confidence: 0.95 })).toBe(true)
    expect(take('add milk to my shopping list', { confidence: 0 })).toBe(true)
    expect(take('add milk to my shopping list', { confidence: undefined })).toBe(true)
  })

  it('leaves out its own words heard back just after it spoke, but not later and not a different sentence', () => {
    const said = 'You have two tasks today: call Sandra and pay the rent.'
    expect(take('call Sandra and pay the rent', { lastSpoken: said, sinceSpokeMs: 600 })).toBe(false)
    expect(take('call Sandra and pay the rent', { lastSpoken: said, sinceSpokeMs: 9000 })).toBe(true)
    expect(take('what is on tomorrow', { lastSpoken: said, sinceSpokeMs: 600 })).toBe(true)
  })

  it('leaves out the same sentence heard twice in a row, but not the same one a good while later', () => {
    expect(take('add milk to my shopping list', { previous: 'Add milk to my shopping list.', sincePreviousMs: 2000 })).toBe(false)
    expect(take('add milk to my shopping list', { previous: 'add milk to my shopping list', sincePreviousMs: 20_000 })).toBe(true)
    expect(take('add bread to my shopping list', { previous: 'add milk to my shopping list', sincePreviousMs: 2000 })).toBe(true)
  })
})

describe('when the person is done', () => {
  it('knows thanks, goodbye, "that is all" and "stop listening"', () => {
    for (const t of ['thanks', 'thank you', 'Thank you so much', 'ok thanks', 'bye', 'goodbye', "that's all", 'that is all', "that's it", 'no thanks', 'stop listening', 'please stop listening', 'go away', 'cheers', 'good night', 'see you later', "I'm done", 'thanks, that is all']) {
      expect(endsConversation(t), t).toBe(true)
    }
  })

  it('does not end on a request that happens to contain one of those words', () => {
    for (const t of ['thanks, add milk', "that's all the tasks I have today?", 'what is on today', 'remind me to say thank you to Sandra', 'stop the timer', 'is that all of them', '', 'yes',
      'all', 'done', 'later', 'enough', 'night', 'is it done', 'is that done', 'are we done', 'is that all']) {
      expect(endsConversation(t), t).toBe(false)
    }
  })
})

describe('telling the same word apart from its recognised form', () => {
  it('matches a word to its longer form and okay to ok, but not unrelated short words', () => {
    for (const [a, b] of [['task', 'tasks'], ['add', 'added'], ['you', 'your'], ['ok', 'okay'], ['to', 'two'], ['too', 'two']] as const) expect(sameWord(a, b), `${a} ${b}`).toBe(true)
    for (const [a, b] of [['to', 'today'], ['i', 'ive'], ['add', 'and'], ['milk', 'mill'], ['to', 'tasks']] as const) expect(sameWord(a, b), `${a} ${b}`).toBe(false)
  })

  it('counts the share of what was heard that was its own words', () => {
    expect(echoShare(plainWords('okay i added milk to you shopping lists'), plainWords("Ok, I've added milk to your shopping list."))).toBeGreaterThanOrEqual(0.7)
    expect(echoShare(plainWords('add bread'), plainWords('You have two tasks today'))).toBe(0)
    expect(echoShare([], plainWords('anything'))).toBe(0)
  })

  it('drops its own words heard back even when the recogniser wrote them a little differently', () => {
    expect(take('okay i added milk to you shopping lists', { lastSpoken: "Ok, I've added milk to your shopping list.", sinceSpokeMs: 800 })).toBe(false)
  })

  it('says a question can be answered only once there has been time to answer it, and not long after', () => {
    expect(askedQuestion('Which one?', 2000)).toBe(true)
    expect(askedQuestion('Which one?', 400)).toBe(false) // too soon for anyone: that is the question itself, heard back
    expect(askedQuestion('Which one?', 60_000)).toBe(false)
    expect(askedQuestion('Done.', 2000)).toBe(false)
  })

  it('does not take its own short question, heard back at once, for the answer to it', () => {
    expect(take('rough day', { lastSpoken: 'Rough day?', sinceSpokeMs: 500 })).toBe(false)
    expect(take('how did the interview go', { lastSpoken: 'How did the interview go?', sinceSpokeMs: 500 })).toBe(false)
    expect(take('the interview went well', { lastSpoken: 'How did the interview go?', sinceSpokeMs: 2500 })).toBe(true)
    expect(take('the gym', { lastSpoken: 'The dentist or the gym?', sinceSpokeMs: 2500 })).toBe(true)
  })
})

describe('what is heard while it is speaking', () => {
  const spoken = 'You have two tasks today: call Sandra and pay rent.'
  const over = (heard: string | string[], o: { final?: boolean; confidence?: number; spoken?: string } = {}) =>
    overItsVoice(Array.isArray(heard) ? heard : [heard], { spoken: o.spoken ?? spoken, names: WAKE_NAMES, final: o.final ?? false, confidence: o.confidence })

  it('takes its own voice for its own voice: pieces of the sentence, the whole of it, and a garbled version of it', () => {
    for (const t of ['you have', 'you have two tasks', 'tasks today call sandra', 'you have two tasks today call sandra and pay rent', 'you have 2 tasks today call sandra and pay rant', 'you have to tasks to day call sandra and pay rent']) {
      expect(over(t), t).toBe('echo')
      expect(over(t, { final: true }), t).toBe('echo')
    }
  })

  it('does not take a single wrong word, or "no" and "ok" that it said itself, for a person', () => {
    expect(over('you have two to tasks today')).toBe('echo')
    expect(over('no', { spoken: 'No tasks today.' })).toBe('echo')
    expect(over('ok', { spoken: 'Ok, I have added that.', final: true })).toBe('echo')
  })

  it('takes three words in a row that are not its own for a person while the sentence is coming in, and two once it is finished', () => {
    expect(over('actually add milk instead')).toBe('words')
    expect(over('add milk')).toBe('echo')
    expect(over('add milk', { final: true })).toBe('words')
  })

  it('takes a single clear word that is not its own, once finished: undo, but not a sound', () => {
    expect(over('undo', { final: true })).toBe('words')
    expect(over('undo')).toBe('echo')
    expect(over('ing', { final: true })).toBe('echo')
  })

  it('does not take a guess it is unsure of, but takes one that says nothing about how sure it is', () => {
    expect(over('add milk to my list', { final: true, confidence: 0.3 })).toBe('echo')
    expect(over('add milk to my list', { final: true, confidence: 0 })).toBe('words')
    expect(over('add milk to my list', { final: true })).toBe('words')
  })

  it('stops for "stop", "wait", "hold on" and the like, even a single word, still coming in', () => {
    for (const t of ['stop', 'wait', 'hold on', 'hang on a sec', 'ok ok', 'no no', 'okay okay', 'be quiet', 'enough', 'pause', 'shut up', 'one moment']) expect(over(t), t).toBe('stop')
  })

  it('does not stop for a stop word in its own sentence', () => {
    expect(over('wait while i check', { spoken: 'Please wait while I check. You have two tasks.' })).toBe('echo')
    expect(over('no', { spoken: 'No tasks today.' })).toBe('echo')
  })

  it('stops for thanks and "that is all", unless they are what it is saying', () => {
    expect(over('thank you', { spoken: 'You have two tasks.' })).toBe('stop')
    expect(over('thats all', { spoken: 'You have two tasks.' })).toBe('stop')
    expect(over('thats all', { spoken: "That's all I have for today." })).toBe('echo')
  })

  it('knows its name even in a lesser guess, and never when the name is in what it is saying', () => {
    expect(over('ora stop')).toBe('name')
    expect(over(['what is on today aura', 'what is on today'])).toBe('name')
    expect(over(['or a', 'aura', 'ore'])).toBe('name')
    expect(over('call me ora', { spoken: 'You can call me ORA.' })).toBe('echo')
  })

  it('has nothing to say about nothing', () => {
    expect(over('')).toBe('echo')
    expect(over([])).toBe('echo')
  })
})

describe('taking its own words off what a person said over it', () => {
  const spoken = 'You have two tasks today call Sandra'
  it('takes a run of four or more of its words off the front, or the back', () => {
    expect(withoutEcho('you have two tasks add milk', spoken)).toBe('add milk')
    expect(withoutEcho('add milk you have two tasks', spoken)).toBe('add milk')
    expect(withoutEcho('you have two tasks today and call sandra', spoken)).toBe('and call sandra')
  })

  it('leaves a shorter run, which is likelier to be the person saying the same words', () => {
    expect(withoutEcho('you have two add milk', spoken)).toBe('you have two add milk')
    expect(withoutEcho('call sandra', spoken)).toBe('call sandra')
  })

  it('says nothing is left when it was all its own voice, and changes nothing when it had said nothing', () => {
    expect(withoutEcho('you have two tasks today', spoken)).toBe('')
    expect(withoutEcho('add milk', '')).toBe('add milk')
  })

  it('keeps the name that comes after the echo', () => {
    expect(withoutEcho('you have two tasks ora stop', spoken)).toBe('ora stop')
  })
})

describe('an order said just after its own words that sound like it', () => {
  const said = { lastSpoken: 'Ok Ada, I\u2019ve undone that.' }
  it('is taken when a person has had time to say it: "undo", "undo that", "stop", twice in a row too', () => {
    for (const t of ['undo', 'undo that', 'stop']) expect(take(t, { ...said, sinceSpokeMs: 2500 }), t).toBe(true)
    // the same "undo" taken a few seconds ago was answered since, so this is a second one, not the recogniser saying it twice
    expect(take('undo', { ...said, sinceSpokeMs: 1500, previous: 'undo', sincePreviousMs: 4000 })).toBe(true)
  })

  it('is still its own voice when it comes back at once, and a real repeat before any answer is still one request', () => {
    expect(take('undo that', { ...said, sinceSpokeMs: 400 })).toBe(false)
    expect(take('undo', { sinceSpokeMs: Infinity, previous: 'undo', sincePreviousMs: 1500 })).toBe(false)
  })
})

describe('a bare "stop" (more ways to say it)', () => {
  it('counts "stop that", "stop speaking", "that is enough" and "alright stop"', () => {
    for (const t of ['stop that', 'stop speaking', 'stop reading', 'that is enough', 'ok thats enough', 'alright stop', 'sorry stop']) expect(isStopOnly(t), t).toBe(true)
    for (const t of ['stop that alarm', 'stop reading my list and add milk', 'wait is that right', 'hold on is it done']) expect(isStopOnly(t), t).toBe(false) // a question that starts with "wait" is still a question
  })

  it('does not stop itself on "okay" for "ok" in its own sentence', () => {
    expect(overItsVoice(['okay no tasks are due today'], { spoken: 'Ok, no tasks are due today.', names: ['ora'], final: false })).toBe('echo')
  })
})

describe('a bare "stop"', () => {
  it('is only stop words and fillers', () => {
    for (const t of ['stop', 'wait', 'hold on', 'ok stop', 'no no no', 'wait please', 'stop talking', 'be quiet', 'shut up', 'Stop.', 'hang on a second']) expect(isStopOnly(t), t).toBe(true)
  })

  it('is not a request that starts with one of them', () => {
    for (const t of ['stop the timer', 'wait for me at three', 'what is on today', 'no', 'ok', 'yes please', 'stop listening and add milk', 'never mind', '']) expect(isStopOnly(t), t).toBe(false)
  })
})
