import { localAssistant, parseDay, parseTime } from '../../src/services/assistantLocal'
import type { Snapshot } from '../../src/types'

describe('basic helper date parsing', () => {
  const now = new Date(2026, 11, 14, 10, 0) // a Monday
  it('finds explicit days and never guesses', () => {
    expect(parseDay('call Sandra on Friday', now)?.getDay()).toBe(5)
    expect(parseDay('visit the bank tomorrow', now)?.getDate()).toBe(15)
    expect(parseDay('finish the website', now)).toBeNull()
  })
  it('reads explicit times only', () => {
    expect(parseTime('at 3pm')).toEqual({ h: 15, m: 0 })
    expect(parseTime('at 09:30')).toEqual({ h: 9, m: 30 })
    expect(parseTime('sometime')).toBeNull()
  })
})

describe('basic helper answers that are read out loud', () => {
  const now = new Date()
  const iso = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString()
  const task = (n: number, due: number | null) => ({ id: `T${n}`, list_id: 'L1', text: `Task ${n}`, is_completed: false, completed_at: null, due_at: due === null ? null : iso(due), priority: null, created_at: '' })
  const snap = {
    lists: [{ id: 'L1', name: 'Home', created_at: '' }],
    tasks: [task(1, -3), task(2, -2), task(3, -1), task(4, -5), task(5, 3)],
    schedule: [], reminders: [], actions: [],
    settings: { display_name: 'Ada Lovelace', browser_notifications: false, day_start: '09:00', day_end: '17:00' },
  } as unknown as Snapshot
  const ask = (text: string, spoken?: boolean) => {
    const h = [{ id: '1', role: 'user' as const, content: text }]
    return localAssistant('u1', {} as never, { add() {}, update: (() => ({})) as never, get: () => undefined }).send(h, snap, spoken ? { spoken: true } : undefined)
  }

  it('says how many are overdue and names at most three, in one sentence with no list marks', async () => {
    const said = (await ask('which tasks are overdue', true)).reply
    expect(said).toMatch(/^You have 4 overdue tasks: .+ and 1 more\.$/)
    expect(said).not.toMatch(/[\n•]/)
    expect(said.match(/Task \d/g)).toHaveLength(3)
    expect((await ask('which tasks are overdue')).reply).toMatch(/^Fact: 4 overdue tasks\./) // typed answers are as before
  })

  it('adds the task as before, without the note about dates or the closing question', async () => {
    const typed = await ask('remind me to call Sandra', false)
    const spoken = await ask('remind me to call Sandra', true)
    expect(typed.reply).toMatch(/Anything else\?/)
    expect(spoken.reply).toBe('Ok Ada, I\u2019ve added that.')
    expect(spoken.proposals).toHaveLength(1)
    expect(spoken.proposals[0]!.payload).toEqual(typed.proposals[0]!.payload)
  })

  it('says it cannot learn about the person, and does not turn "remember that ..." into a task', async () => {
    for (const said of ['remember that I like mornings', 'Forget that I like mornings', 'what do you know about me', 'what do you remember about me', 'learn about me']) {
      for (const spoken of [false, true]) {
        const r = await ask(said, spoken)
        expect(r.reply, said).toBe('I am the basic helper, so I cannot learn about you. That needs an AI model to be connected.')
        expect(r.proposals, said).toEqual([])
      }
    }
    expect((await ask('Remember to call Sandra on Friday', true)).proposals).toHaveLength(1) // still a task
  })

  it('does not take an ordinary reminder or question for a request to learn: "remember I need to ...", "do you remember what is due"', async () => {
    const refusal = 'I am the basic helper, so I cannot learn about you. That needs an AI model to be connected.'
    for (const said of ['Remember I need to call Sandra on Friday', "Don't forget I need to buy milk tomorrow", 'Remember that I have to pay rent on Friday', 'Add a task to remember what to buy', 'Do you remember what is due today?', 'What do you know about my schedule today']) {
      expect((await ask(said, false)).reply, said).not.toBe(refusal)
    }
    expect((await ask('Remember I need to call Sandra on Friday', false)).proposals.length).toBeGreaterThan(0)
  })

  it('is short when it does not understand, and says what it can do', async () => {
    const said = (await ask('sing me a song', true)).reply
    expect(said.split(/\s+/).length).toBeLessThan(20)
    expect(said).toMatch(/today|overdue|add a task/)
  })
})
