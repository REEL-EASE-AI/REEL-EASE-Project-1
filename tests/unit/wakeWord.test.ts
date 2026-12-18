import { afterName, heardAnyName, heardName, MIN_WAKE_LENGTH, WAKE_NAMES } from '../../src/lib/wakeWord'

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

describe('what is said after the name', () => {
  it('gives the request that follows the name, without the name or the punctuation after it', () => {
    expect(afterName('Ora, what is on today?', WAKE_NAMES)).toBe('what is on today?')
    expect(afterName('hey ora remind me to call mum at five', WAKE_NAMES)).toBe('remind me to call mum at five')
    expect(afterName('Aura: add milk to my shopping list', WAKE_NAMES)).toBe('add milk to my shopping list')
  })

  it('is an empty string when only the name was said, and null when the name was not said', () => {
    expect(afterName('ora', WAKE_NAMES)).toBe('')
    expect(afterName('hey ora!', WAKE_NAMES)).toBe('')
    expect(afterName('what is on today', WAKE_NAMES)).toBeNull()
    expect(afterName('', WAKE_NAMES)).toBeNull()
  })

  it('does not take a word that only contains the name for the name', () => {
    expect(afterName('the aurora over the hills', WAKE_NAMES)).toBeNull()
    expect(afterName('open the oral exam notes', WAKE_NAMES)).toBeNull()
  })

  it('uses the first time the name is said', () => {
    expect(afterName('ora tell ora something', WAKE_NAMES)).toBe('tell ora something')
  })
})
