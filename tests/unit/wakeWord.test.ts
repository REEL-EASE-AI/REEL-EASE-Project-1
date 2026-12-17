import { heardName, MIN_WAKE_LENGTH } from '../../src/lib/wakeWord'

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
    expect(heardName('no va', 'Nova')).toBe(true) // heard as two words
    expect(heardName('hola Zoë', 'Zoe')).toBe(true) // accents do not matter
    expect(heardName('Ayọ, ṣe o wa nibẹ?', 'Ayọ')).toBe(true)
    expect(heardName('Hey Sky Walker', 'Sky Walker')).toBe(true)
  })

  it('does not fire on speech that only contains part of the name, or the name inside another word', () => {
    expect(heardName('open my task list', 'TaskFlow AI')).toBe(false)
    expect(heardName('the flow of tasks', 'TaskFlow AI')).toBe(false)
    expect(heardName('this is a task flow', 'TaskFlow AI')).toBe(false) // no "AI"
    expect(heardName('that is the maximum', 'Max')).toBe(false)
    expect(heardName('an innovation', 'Nova')).toBe(false)
    expect(heardName('', 'Nova')).toBe(false)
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
