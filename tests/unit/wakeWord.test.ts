import { heardAnyName, heardName, MIN_WAKE_LENGTH, requestFrom, WAKE_NAMES } from '../../src/lib/wakeWord'

describe('hearing the twin say its name', () => {
  it('finds the name however the speech recogniser spaces it', () => {
    for (const said of ['TaskFlow AI', 'task flow AI', 'task flow A I', 'task flow A.I.', 'Task-Flow ai', 'taskflow ai']) {
      expect(heardName(said, 'TaskFlow AI'), said).toBe(true)
    }
  })

  it('finds it in the middle of a sentence, whatever the case or punctuation', () => {
    expect(heardName("Hey, TASKFLOW AI! What's on today?", 'TaskFlow AI')).toBe(true)
    expect(heardName('ok task flow ai, remind me about the dentist', 'TaskFlow AI')).toBe(true)
  })

  it('finds a name the user chose, in any language or with accents', () => {
    expect(heardName('hey nova', 'Nova')).toBe(true)
    expect(heardName('no va', 'Nova')).toBe(false) // a short name is one word: two small words run together would fire on speech like "or a"
    expect(heardName('hola Zoë', 'Zoe')).toBe(true) // accents do not matter
    expect(heardName('Ayọ, ṣe o wa nibẹ?', 'Ayọ')).toBe(true)
    expect(heardName('Hey Sky Walker', 'Sky Walker')).toBe(true)
  })

  it('does not fire on speech that only contains part of the name, or the name inside another word', () => {
    expect(heardName('open my task list', 'TaskFlow AI')).toBe(false)
    expect(heardName('the flow of tasks', 'TaskFlow AI')).toBe(false)
    expect(heardName('this is a task or a flow', 'TaskFlow AI')).toBe(false)
    expect(heardName('that is the maximum', 'Max')).toBe(false)
    expect(heardName('an innovation', 'Nova')).toBe(false)
    expect(heardName('', 'Nova')).toBe(false)
  })

  it('also answers to the name without its short tail, because recognisers mangle a tail like "AI"', () => {
    for (const said of ['hey taskflow', 'hey task flow', 'task flow ay', 'task flow eye', 'Taskflow, are you there', 'hey task flow i']) {
      expect(heardName(said, 'TaskFlow AI'), said).toBe(true)
    }
    expect(heardName('hey jarvis', 'Jarvis X')).toBe(true)
    expect(heardName('hey max', 'Max Q')).toBe(false) // what is left ("max") is too short and common to react to alone
    expect(heardName('hey nova', 'Nova AI')).toBe(false) // same for "nova"
    expect(heardName('hey nova ai', 'Nova AI')).toBe(true) // the whole name still works
    expect(heardName('walker', 'Sky Walker')).toBe(false) // only a short tail is optional, never a real word
  })

  it('refuses a name too short to tell apart from ordinary speech', () => {
    expect(MIN_WAKE_LENGTH).toBe(3)
    expect(heardName('hey Al how are you', 'Al')).toBe(false)
    expect(heardName('hey bo', 'Bo')).toBe(false)
    expect(heardName('hey Max', 'Max')).toBe(true)
  })

  it('does not run the name together across too many words', () => {
    expect(heardName('t a s k f l o w a i', 'TaskFlow AI')).toBe(false) // ten separate letters is not the name
  })
})

describe('hearing ORA', () => {
  it('hears ORA however the recogniser writes it down, since it has no way to know the name', () => {
    expect(WAKE_NAMES[0]).toBe('ORA')
    for (const said of ['ora', 'ORA', 'Hey Ora', 'hey, ora!', 'Ora, are you there?', 'ok ora what is on today', 'aura', 'Hey Aura', 'orah', 'ohra', 'oura', 'orra']) {
      expect(heardAnyName(said, WAKE_NAMES), said).toBe(true)
    }
  })

  it('does not wake on ordinary speech that merely sounds or spells a little like it', () => {
    for (const said of ['do you want tea or a coffee', 'one or a few', 'either or a', 'oral', 'orange', 'aurora', 'Laura', 'before', 'hora', 'orator', 'a story', 'okay then', 'what is the time']) {
      expect(heardAnyName(said, WAKE_NAMES), said).toBe(false)
    }
  })

  it('needs the whole word, not letters spelled out one by one', () => {
    expect(heardAnyName('o r a', WAKE_NAMES)).toBe(false)
  })
})

describe('being called by name, and what was asked', () => {
  const ask = (text: string) => requestFrom(text, WAKE_NAMES)

  it('gives the request that follows the name, without the name or the punctuation after it', () => {
    expect(ask('Ora, what is on today?')?.request).toBe('what is on today?')
    expect(ask('hey ora remind me to call mum at five')?.request).toBe('remind me to call mum at five')
    expect(ask('Aura: add milk to my shopping list')?.request).toBe('add milk to my shopping list')
  })

  it('gives the request that comes before the name when the name ends the sentence', () => {
    expect(ask('what is on today, Aura')?.request).toBe('what is on today')
    expect(ask('add milk to my shopping list ora please')?.request).toBe('add milk to my shopping list')
  })

  it('is an empty request when only the name was said, with or without a greeting, and says which greeting', () => {
    expect(ask('ora')).toEqual({ request: '', greeting: '' })
    expect(ask('hey ora!')).toEqual({ request: '', greeting: 'hey' })
    expect(ask('hi ora')).toEqual({ request: '', greeting: 'hi' })
    expect(ask('Hello Aura')).toEqual({ request: '', greeting: 'hello' })
    expect(ask('ora hello')).toEqual({ request: '', greeting: 'hello' })
    expect(ask('ora please')).toEqual({ request: '', greeting: '' })
    expect(ask('ora ora')).toEqual({ request: '', greeting: '' })
    expect(ask('ok hi ora')?.request).toBe('')
  })

  it('leaves a greeting or "please" out of the request that follows', () => {
    expect(ask('hi ora please add milk')?.request).toBe('add milk')
    expect(ask('ora hello what is on today')).toEqual({ request: 'what is on today', greeting: 'hello' })
  })

  it('is null when the name was not said, or only said in the middle of a sentence', () => {
    expect(ask('what is on today')).toBeNull()
    expect(ask('')).toBeNull()
    expect(ask('I love the aura of this place')).toBeNull()
    expect(ask('can you tell me ora what is on today')).toBeNull()
  })

  it('does not take a word that only contains the name for the name', () => {
    expect(ask('the aurora over the hills')).toBeNull()
    expect(ask('open the oral exam notes')).toBeNull()
  })

  it('uses the first time the name is said, and keeps a later name as part of the request', () => {
    expect(ask('ora tell ora something')?.request).toBe('tell ora something')
  })

  it('keeps thanks and goodbye as the request, for the caller to see that the person is done', () => {
    expect(ask('thank you ora')?.request).toBe('thank you')
    expect(ask('bye ora')?.request).toBe('bye')
  })
})
