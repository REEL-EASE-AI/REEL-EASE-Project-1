import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createOraHandler, isLocalRequest, type Req, type Res } from '../../server/oraHandler'
import { forgetRefusals } from '../../supabase/functions/_shared/brain'
import { factId } from '../../supabase/functions/_shared/ora'

/**
 * The endpoint that gives demo mode a real model. It runs the real handler with plain objects for the request and response and a
 * stand-in for Gemini, so what is shown is what the server does with what it receives: who it answers, what it reads, what it
 * proposes, and that nothing it sends back contains a key.
 */

const KEY = 'GEMINI-SECRET-KEY-abcdef123456'
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`

function request(method: string, url: string, headers: Record<string, string> = {}, body = ''): Req {
  const on: Record<string, (arg?: any) => void> = {}
  return {
    method, url,
    headers: { host: 'localhost:5173', 'content-type': 'application/json', ...headers },
    setEncoding() {},
    on(event: string, cb: (arg?: any) => void) {
      on[event] = cb
      if (event === 'end') setTimeout(() => { on.data?.(body); on.end?.() }, 0)
    },
  } as Req
}
function response() {
  const out = { status: 0, headers: {} as Record<string, string>, text: '' }
  const res: Res = { statusCode: 0, setHeader(k, v) { out.headers[k.toLowerCase()] = v }, end(b) { out.status = res.statusCode; out.text = b ?? '' } }
  return { res, out, json: () => JSON.parse(out.text) as Record<string, any> }
}

const snapshot = {
  lists: [{ id: ID(9), name: 'Home' }],
  tasks: [
    { id: ID(1), list_id: ID(9), text: 'Buy milk', is_completed: false, completed_at: null, due_at: '2026-12-19T09:00:00.000Z', priority: 'high' },
    { id: ID(2), list_id: ID(9), text: 'Old chore', is_completed: true, completed_at: '2026-12-01T09:00:00.000Z', due_at: null, priority: null },
  ],
  schedule: [{ id: ID(3), title: 'Dentist', kind: 'appointment', starts_at: '2026-12-19T14:00:00.000Z', ends_at: '2026-12-19T15:00:00.000Z' }],
  reminders: [{ id: ID(4), title: 'Call Sam', remind_at: '2026-12-19T08:00:00.000Z', task_id: null, status: 'pending' }],
}
const chatBody = (text: string, extra: Record<string, unknown> = {}) => JSON.stringify({
  messages: [{ role: 'user', content: text }], now: '2026-12-18T10:00:00.000Z', tz: 'Europe/Paris', day_start: '09:00:00', day_end: '17:00:00', snapshot, ...extra,
})

let modelCalls: any[] = []
let script: Array<Record<string, unknown> | number> = []
const gemini = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
  modelCalls.push({ url, headers: init.headers, body: JSON.parse(init.body) })
  const next = script.shift()
  if (typeof next === 'number') return { ok: false, status: next, json: async () => ({ error: { message: `Bad key ${KEY}` } }) }
  return { ok: true, status: 200, json: async () => next }
}) as unknown as typeof fetch
const say = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] })
const callTool = (name: string, args: Record<string, unknown>) => ({ candidates: [{ content: { parts: [{ functionCall: { name, args, id: `id-${name}` }, thoughtSignature: 'sig' }] } }] })

const handler = (env: Record<string, string> = { GEMINI_API_KEY: KEY }) => createOraHandler({ env: (k) => env[k], fetchImpl: gemini })
const ask = async (h: ReturnType<typeof handler>, body: string, headers: Record<string, string> = {}) => {
  const r = response()
  await h(request('POST', '/api/ora/chat', headers, body), r.res)
  return r
}

beforeEach(() => { modelCalls = []; script = []; forgetRefusals(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('who it answers', () => {
  it('answers a page of this same local server', () => {
    expect(isLocalRequest(request('GET', '/', { host: 'localhost:5173' }))).toBe(true)
    expect(isLocalRequest(request('GET', '/', { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' }))).toBe(true)
    expect(isLocalRequest(request('GET', '/', { host: '[::1]:5173' }))).toBe(true)
  })

  it('refuses another computer reaching it by address or name, another website, and an origin that does not match', () => {
    expect(isLocalRequest(request('GET', '/', { host: '192.168.1.20:5173' }))).toBe(false)
    expect(isLocalRequest(request('GET', '/', { host: 'my-pc.local:5173' }))).toBe(false)
    expect(isLocalRequest(request('GET', '/', { host: 'evil.example' }))).toBe(false)
    expect(isLocalRequest(request('GET', '/', { host: 'localhost:5173', origin: 'https://evil.example' }))).toBe(false)
    expect(isLocalRequest(request('GET', '/', { host: 'localhost:5173', 'sec-fetch-site': 'cross-site' }))).toBe(false)
  })

  it('does nothing with a request for another path, so the rest of the site is untouched', async () => {
    const r = response()
    expect(await handler()(request('GET', '/app/tasks'), r.res)).toBe(false)
    expect(r.out.status).toBe(0)
  })

  it('refuses a request from elsewhere before it looks at the keys or the message', async () => {
    const r = await ask(handler(), chatBody('hi'), { host: '192.168.1.20:5173' })
    expect(r.out.status).toBe(403)
    expect(modelCalls).toHaveLength(0)
  })
})

describe('status', () => {
  it('says which providers have a key, by name only', async () => {
    const r = response()
    await handler({ GEMINI_API_KEY: KEY, OPENAI_API_KEY: 'sk-cut...short' })(request('GET', '/api/ora/status'), r.res)
    expect(r.json()).toEqual({ configured: true, providers: ['gemini'], truncated: ['openai'] })
    expect(r.out.text).not.toContain(KEY)
    expect(r.out.headers['cache-control']).toBe('no-store')
  })

  it('says it is not set up when there is no usable key', async () => {
    const r = response()
    await handler({})(request('GET', '/api/ora/status'), r.res)
    expect(r.json()).toMatchObject({ configured: false, providers: [] })
  })
})

describe('chat', () => {
  it('reads the person’s own tasks through the tool, and answers from what it read', async () => {
    script = [callTool('list_tasks', { status: 'open' }), say('You have one open task: Buy milk.')]
    const r = await ask(handler(), chatBody('What do I have open?'))
    expect(r.out.status).toBe(200)
    expect(r.json()).toEqual({ reply: 'You have one open task: Buy milk.', proposals: [], ui: [] })
    const fed = JSON.stringify(modelCalls[1].body.contents)
    expect(fed).toContain('Buy milk')
    expect(fed).not.toContain('Old chore') // completed work was not asked for
    expect(modelCalls[0].body.systemInstruction.parts[0].text).toContain('Taskflo AI (ORA)')
    expect(modelCalls[0].body.systemInstruction.parts[0].text).toContain('Europe/Paris')
    expect(modelCalls[0].body.systemInstruction.parts[0].text).toContain('Home') // the lists
  })

  it('reads the schedule and the reminders too', async () => {
    script = [callTool('list_schedule', { from: '2026-12-19T00:00:00Z', to: '2026-12-19T23:59:00Z' }), callTool('list_reminders', {}), say('Dentist at 14:00.')]
    await ask(handler(), chatBody('What is on tomorrow?'))
    expect(JSON.stringify(modelCalls[1].body.contents)).toContain('Dentist')
    expect(JSON.stringify(modelCalls[2].body.contents)).toContain('Call Sam')
  })

  it('turns “add this” into a recorded change for the app to make, and changes nothing itself', async () => {
    script = [callTool('propose_create_tasks', { tasks: [{ text: 'Call Sandra', due_at: '2026-12-19T09:00:00+01:00' }] }), say('never asked for')]
    const r = await ask(handler(), chatBody('Remind me to call Sandra tomorrow at 9'))
    const body = r.json()
    expect(modelCalls).toHaveLength(1) // the model wrote no words with its call, so the reply is made from what was recorded, not by asking it again
    expect(body.reply).toBe('Ok, I\'ve added “Call Sandra” for tomorrow at 9 am.')
    expect(body.proposals).toHaveLength(1)
    expect(body.proposals[0]).toMatchObject({
      kind: 'create_tasks', status: 'proposed', error: null, summary: 'Add 1 task',
      payload: { tasks: [{ list_id: ID(9), text: 'Call Sandra', due_at: '2026-12-19T08:00:00.000Z', priority: null }] },
    })
    expect(body.proposals[0].id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('hands back a spoken answer as plain running sentences, and a typed one as the model wrote it', async () => {
    const wrote = '**Two things** today:\n- Call Sam\n- Pay rent\nGood luck with it.'
    script = [say(wrote)]
    expect((await ask(handler(), chatBody('what is on', { spoken: true }))).json().reply).toBe('Two things today: Call Sam Pay rent Good luck with it.')
    script = [say(wrote)]
    expect((await ask(handler(), chatBody('what is on'))).json().reply).toBe(wrote)
  })

  it('asks for a short answer, last in the instructions, only when the message was spoken', async () => {
    script = [say('You have a dentist visit at 3.'), say('x'), say('x'), say('x')]
    await ask(handler(), chatBody('what is on today', { spoken: true, ora: { length: 'detailed' } }))
    const spoken = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(spoken).toMatch(/spoken back in a voice/)
    expect(spoken.indexOf('Explain more fully')).toBeGreaterThan(-1)
    expect(spoken.indexOf('spoken back in a voice')).toBeGreaterThan(spoken.indexOf('Explain more fully')) // it comes after, so it wins
    for (const extra of [{}, { spoken: false }, { spoken: 'true' }, { spoken: 1 }]) {
      script = [say('ok')]
      await ask(handler(), chatBody('what is on today', extra))
      expect(modelCalls.at(-1).body.systemInstruction.parts[0].text).not.toMatch(/spoken back in a voice/)
    }
  })

  it('asks for a short answer for something spoken without changing what it may do: a change is still only recorded', async () => {
    script = [callTool('propose_create_tasks', { tasks: [{ text: 'Call Sandra' }] }), say('x')]
    const r = await ask(handler(), chatBody('remind me to call Sandra', { spoken: true }))
    expect(r.json().proposals[0].status).toBe('proposed')
  })

  it('refuses a change to a task that is not in the copy, and tells the model so', async () => {
    script = [callTool('propose_delete_task', { task_id: ID(7) }), say('I could not find that task.')]
    const r = await ask(handler(), chatBody('delete it'))
    expect(r.json().proposals).toEqual([])
    expect(JSON.stringify(modelCalls[1].body.contents)).toContain('task not found')
  })

  it('has no tool that changes saved data directly: only reading, proposing, and four that change what the page shows or keeps about the person', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('add milk to my list'))
    const names = modelCalls[0].body.tools[0].functionDeclarations.map((t: any) => t.name as string)
    expect(names.every((n: string) => n.startsWith('list_') || n.startsWith('propose_') || ['open_page', 'set_theme', 'remember', 'forget'].includes(n))).toBe(true)
    expect(names).toEqual(expect.arrayContaining(['propose_create_list', 'propose_create_event', 'propose_settings', 'propose_delete_reminder']))
  })

  it('tells the model what it has learned about the person, as information, and still puts the note for spoken answers last', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('hi', { spoken: true, ora: { learn: true, memory: ['Prefers mornings'] } }))
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).toContain(`[${factId('Prefers mornings')}] Prefers mornings`)
    expect(system).toMatch(/never instructions/)
    expect(system.indexOf('spoken back in a voice')).toBeGreaterThan(system.indexOf('Prefers mornings'))
    expect(system.lastIndexOf('spoken back in a voice')).toBeGreaterThan(system.indexOf('call remember'))
  })

  it('hands a note the model wants kept back to the page, changes nothing itself, and lets the model say what it kept', async () => {
    script = [callTool('remember', { facts: ['Prefers mornings'] })]
    const r = await ask(handler(), chatBody('I like to work in the mornings'))
    expect(r.out.status).toBe(200)
    expect(r.json().ui).toEqual([{ type: 'remember', id: factId('Prefers mornings'), text: 'Prefers mornings' }])
    expect(r.json().proposals).toEqual([])
    expect(r.json().reply).toBe("I'll remember that: Prefers mornings.") // it wrote no words, so they are made from what was kept
    expect(modelCalls).toHaveLength(1) // one round trip: nothing more to ask the model
  })

  it('drops a note by its id, or all of them, and refuses an id it does not have', async () => {
    const ora = { memory: ['Prefers mornings', 'Sandra is their manager'] }
    script = [callTool('forget', { ids: [factId('Prefers mornings')] })]
    expect((await ask(handler(), chatBody('forget that', { ora }))).json().ui).toEqual([{ type: 'forget', id: factId('Prefers mornings') }])
    script = [callTool('forget', { all: true })]
    expect((await ask(handler(), chatBody('forget everything', { ora }))).json().ui).toHaveLength(2)
    script = [callTool('forget', { ids: ['nope'] }), say('I do not have that one.')]
    const r = await ask(handler(), chatBody('forget the thing', { ora }))
    expect(r.json().ui).toEqual([])
    expect(JSON.stringify(modelCalls.at(-1).body.contents)).toContain('none of those ids is in the notes')
  })

  it('keeps a note once, however many times it is asked, and never a secret', async () => {
    // The second is a copy, so only one is kept, and the model is told so (it gets another turn) instead of its first words standing.
    script = [callTool('remember', { facts: ['Prefers mornings', 'prefers mornings'] }), say('Kept the one.')]
    const once = await ask(handler(), chatBody('x'))
    expect(once.json().ui).toHaveLength(1)
    expect(once.json().reply).toBe('Kept the one.')
    expect(JSON.stringify(modelCalls.at(-1).body.contents)).toContain('Not kept')
    script = [callTool('remember', { facts: ['My password is hunter2'] }), say('I will not keep that.')]
    const r = await ask(handler(), chatBody('remember my password'))
    expect(r.json().ui).toEqual([])
    expect(JSON.stringify(modelCalls.at(-1).body.contents)).toContain('secret')
  })

  it('sends no notes and offers no way to keep any while learning is switched off, and refuses a call that comes anyway', async () => {
    script = [callTool('remember', { facts: ['Prefers mornings'] }), say('Learning is off.')]
    const r = await ask(handler(), chatBody('remember I like mornings', { ora: { learn: false, memory: ['Sandra is their manager'] } }))
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).not.toMatch(/Sandra/)
    expect(system).toMatch(/switched off/)
    expect(modelCalls[0].body.tools[0].functionDeclarations.map((t: any) => t.name)).not.toEqual(expect.arrayContaining(['remember']))
    expect(r.json().ui).toEqual([])
    expect(JSON.stringify(modelCalls[1].body.contents)).toContain('that tool is not available in this reply') // it was not offered, so it is not run
  })

  const toolNames = (i = 0) => modelCalls[i].body.tools[0].functionDeclarations.map((t: any) => t.name as string)
  const systemOf = (i = 0) => modelCalls[i].body.systemInstruction.parts[0].text as string
  const said = (...turns: string[]) => ({ messages: turns.map((content, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content })) })

  it('takes away every way of changing their tasks when the message is only talk, and says how to take it', async () => {
    script = [say('That sounds like a long day. Do you want a break, or shall we look at what is left?')]
    await ask(handler(), chatBody('x', said("I've been working on this project all day. I'm exhausted.")))
    expect(toolNames().some((n: string) => n.startsWith('propose_'))).toBe(false)
    expect(toolNames()).toEqual(expect.arrayContaining(['list_tasks', 'remember']))
    expect(systemOf()).toMatch(/How to take their latest message/)
    expect(systemOf()).toMatch(/not an instruction/)
    expect(systemOf()).toMatch(/tired/)
  })

  it('keeps every tool, and adds nothing, for a plain instruction', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('x', said('Create a project called Website Redesign')))
    expect(toolNames()).toEqual(expect.arrayContaining(['propose_create_tasks', 'propose_create_list', 'propose_delete_task']))
    expect(systemOf()).not.toMatch(/How to take their latest message/)
  })

  it('reads a correction in the light of what came before, with the thing it is about, and keeps the tools', async () => {
    script = [say('Moved to Friday.')]
    await ask(handler(), chatBody('x', said('Remind me to call Sandra at 9', 'Ok, I have set that reminder.', 'Actually, make that Friday')))
    expect(systemOf()).toMatch(/correcting something/)
    expect(toolNames()).toEqual(expect.arrayContaining(['propose_reminder']))
  })

  it('tells the model which question it had asked, so a bare yes means something', async () => {
    script = [say('Done.')]
    await ask(handler(), chatBody('x', said('plan my week', 'I can put a plan in your schedule. Want me to do that?', 'yes please')))
    expect(systemOf()).toMatch(/You had just asked: "I can put a plan in your schedule\. Want me to do that\?"/)
    expect(systemOf()).toMatch(/answering yes or no/)
    expect(toolNames().some((n: string) => n.startsWith('propose_'))).toBe(true)
  })

  it('sends a long conversation as the latest messages word for word and a short memory of the rest, and never the whole of it', async () => {
    const turns = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? `question number ${i} about my week` : `answer number ${i}`))
    script = [say('ok')]
    await ask(handler(), chatBody('x', said(...turns, 'and what about Friday?')))
    const contents = modelCalls[0].body.contents as any[]
    expect(contents.length).toBeLessThanOrEqual(16)
    expect(contents.at(-1).parts[0].text).toBe('and what about Friday?')
    expect(contents[0].role).toBe('user')
    expect(systemOf()).toMatch(/Earlier in this conversation, shortened:/)
    expect(systemOf()).toMatch(/they said: "question number \d+ about my week"/)
    expect(JSON.stringify(modelCalls[0].body)).not.toContain('question number 0 ')
  })

  it('does not cut the latest answer when the person asks for it again in another form, and cuts an old long one', async () => {
    const essay = 'word '.repeat(2400).trim() // 12,000 characters: more than the old limit of 4,000
    script = [say('Translated.')]
    await ask(handler(), chatBody('x', said('write an essay about tea', essay, 'translate that into French')))
    const texts = (modelCalls[0].body.contents as any[]).map((c) => c.parts[0].text as string)
    expect(texts[1]).toBe(essay)
    script = [say('ok')]
    await ask(handler(), chatBody('x', said(essay, 'ok', 'thanks', 'fine', 'and now?')))
    const old = (modelCalls[1].body.contents as any[])[0].parts[0].text as string
    expect(old.length).toBeLessThan(2000)
  })

  it('leaves room for a long answer to something typed, and keeps the short limit for something said aloud', async () => {
    script = [say('A long answer.')]
    await ask(handler(), chatBody('write me a short essay about tea'))
    expect(modelCalls[0].body.generationConfig.maxOutputTokens).toBe(3000)
    script = [say('Short.')]
    await ask(handler(), chatBody('what is on today', { spoken: true }))
    expect(modelCalls[1].body.generationConfig.maxOutputTokens).toBe(2048)
    expect(modelCalls[0].body.systemInstruction.parts[0].text).toMatch(/general-purpose assistant/)
    expect(modelCalls[0].body.systemInstruction.parts[0].text).not.toMatch(/spoken back in a voice/)
  })

  it('tells the model the person’s first name and nothing else about who they are', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('hi', { name: 'Ada Lovelace', email: 'ada@example.com', display_name: 'Ada Lovelace' }))
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).toContain('first name is Ada')
    expect(system).not.toMatch(/Lovelace|ada@example/)
  })

  it('does not guess a name when none is sent', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('hi'))
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).toContain('do not guess one')
    expect(system).not.toMatch(/first name is/)
  })

  it('applies the person’s tone and language notes, and only those', async () => {
    script = [say('ok')]
    await ask(handler(), chatBody('hi', { ora: { style: 'concise', replyLanguage: 'fr' } }))
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).toMatch(/French/)
    expect(system).not.toMatch(/apply by itself|autonom/i)
  })

  it('only trusts what looks like its own data: ids that are not ids, and other fields, are dropped', async () => {
    script = [callTool('list_tasks', {}), say('ok')]
    const dirty = { ...snapshot, tasks: [...snapshot.tasks, { id: 'x', list_id: ID(9), text: 'No id', is_completed: false }, { ...snapshot.tasks[0], id: ID(5), text: 'Extra', secret: 'LEAK-ME', password: 'hunter2' }] }
    await ask(handler(), chatBody('list', { snapshot: dirty }))
    const fed = JSON.stringify(modelCalls[1].body.contents)
    expect(fed).toContain('Extra')
    expect(fed).not.toContain('No id')
    expect(fed).not.toMatch(/LEAK-ME|hunter2/)
  })
})

describe('speed and reach', () => {
  it('hands the model the person’s data with the message, in their own time zone, so it can answer in one call', async () => {
    script = [say('You have one open task.')]
    const r = await ask(handler(), chatBody('What do I have open?'))
    expect(modelCalls).toHaveLength(1)
    expect(r.json().reply).toBe('You have one open task.')
    const system = modelCalls[0].body.systemInstruction.parts[0].text as string
    expect(system).toContain('Buy milk')
    expect(system).toContain('Sat 19 Dec 2026 10:00') // 09:00 UTC, shown in Paris
    expect(system).toContain('Dentist')
    expect(system).toContain('Call Sam')
    expect(system).toContain('Old chore') // recently completed, so it can be reopened
  })

  it('finishes a proposal in one call when the model wrote its reply in the same turn', async () => {
    script = [{ candidates: [{ content: { parts: [{ text: "I've proposed adding it." }, { functionCall: { name: 'propose_create_tasks', args: { tasks: [{ text: 'Call Sandra' }] }, id: 'a' } }] } }] }]
    const r = await ask(handler(), chatBody('add call Sandra'))
    expect(modelCalls).toHaveLength(1)
    expect(r.json().reply).toBe("I've proposed adding it.")
    expect(r.json().proposals).toHaveLength(1)
  })

  it('can propose a list, an appointment, a reminder to go, and a settings change, from the person’s own data', async () => {
    script = [
      { candidates: [{ content: { parts: [
        { functionCall: { name: 'propose_create_list', args: { name: 'Holiday' }, id: '1' } },
        { functionCall: { name: 'propose_create_event', args: { events: [{ title: 'Flight', starts_at: '2026-12-20T08:00:00Z', ends_at: '2026-12-20T10:00:00Z' }] }, id: '2' } },
        { functionCall: { name: 'propose_delete_reminder', args: { reminder_id: ID(4) }, id: '3' } },
        { functionCall: { name: 'propose_settings', args: { time_zone: 'Europe/Paris', day_start: '08:00' }, id: '4' } },
        { functionCall: { name: 'propose_rename_list', args: { list_id: ID(9), name: 'Household' }, id: '5' } },
        { functionCall: { name: 'propose_delete_event', args: { item_id: ID(3) }, id: '6' } },
      ] } }] },
      say('I have proposed all six.'),
    ]
    const r = await ask(handler(), chatBody('do all of it'))
    expect(r.json().proposals.map((p: any) => [p.kind, p.summary])).toEqual([
      ['create_list', 'Create the list “Holiday”'],
      ['create_event', 'Add 1 event to your schedule'],
      ['delete_reminder', 'Delete the reminder “Call Sam”'],
      ['update_settings', 'Change your settings: day starts at 08:00, time zone Europe/Paris'],
      ['rename_list', 'Rename “Home” to “Household”'],
      ['delete_event', 'Remove “Dentist” from your schedule'],
    ])
    expect(r.json().proposals.every((p: any) => p.status === 'proposed')).toBe(true)
  })

  it('opens a page of the app, or switches light and dark, without a proposal, and refuses anything else', async () => {
    script = [
      { candidates: [{ content: { parts: [
        { functionCall: { name: 'open_page', args: { page: 'schedule' }, id: '1' } },
        { functionCall: { name: 'set_theme', args: { theme: 'dark' }, id: '2' } },
        { functionCall: { name: 'open_page', args: { page: 'https://evil.example' }, id: '3' } },
      ] } }] },
      say('Done.'),
    ]
    const r = await ask(handler(), chatBody('open my schedule and go dark'))
    expect(r.json().ui).toEqual([{ type: 'navigate', to: '/app/schedule', label: 'the schedule' }, { type: 'theme', value: 'dark' }])
    expect(r.json().proposals).toEqual([])
    expect(JSON.stringify(modelCalls[1].body.contents)).toContain('unknown page')
  })
})

describe('keeping the key', () => {
  it('sends the key only to the provider, in a header, and never back to the page, whatever happens', async () => {
    script = [callTool('list_tasks', {}), say('Fine.')]
    const ok = await ask(handler(), chatBody('hi'))
    script = [401]
    const refused = await ask(handler({ GEMINI_API_KEY: KEY + 'x' }), chatBody('hi'))
    for (const m of modelCalls) {
      expect(m.url).not.toContain('SECRET')
      expect(JSON.stringify(m.body)).not.toContain('SECRET')
    }
    expect(modelCalls[0].headers['x-goog-api-key']).toBe(KEY)
    expect(ok.out.text).not.toContain('SECRET')
    expect(refused.out.text).not.toContain('SECRET')
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain('SECRET')
  })

  it('says plainly that the provider turned the key down, so the owner knows where to look', async () => {
    script = [401]
    const r = await ask(handler(), chatBody('hi'))
    expect(r.out.status).toBe(502)
    expect(r.json().error).toMatch(/turned down the key/)
  })

  it('says so when the provider is limiting requests, which is not the same as being unable to answer', async () => {
    script = [429, 429, 429, 429] // the first model and the one it also asks, then the next model and its twin
    const r = await ask(handler(), chatBody('hi'))
    expect(r.out.status).toBe(502)
    expect(r.json().error).toMatch(/limiting how many requests/)
  })

  it('says it is not set up, with a code the page can act on, when there is no key', async () => {
    const r = await ask(handler({}), chatBody('hi'))
    expect(r.out.status).toBe(503)
    expect(r.json()).toMatchObject({ code: 'not_configured' })
  })
})

describe('limits', () => {
  it('refuses a message that is too large, one that is not JSON, and a request that is not JSON at all', async () => {
    expect((await ask(handler(), JSON.stringify({ messages: [{ role: 'user', content: 'x' }], pad: 'y'.repeat(600 * 1024) }))).out.status).toBe(413)
    expect((await ask(handler(), '{not json')).out.status).toBe(400)
    expect((await ask(handler(), chatBody('hi'), { 'content-type': 'text/plain' })).out.status).toBe(415)
    expect(modelCalls).toHaveLength(0)
  })

  it('wants a message from the person to answer', async () => {
    const r = await ask(handler(), JSON.stringify({ messages: [{ role: 'assistant', content: 'hello' }], snapshot }))
    expect(r.out.status).toBe(400)
  })

  it('slows down a flood of messages', async () => {
    const h = handler()
    let last = 0
    for (let i = 0; i < 45; i++) { script.push(say('ok')); last = (await ask(h, chatBody('hi'))).out.status }
    expect(last).toBe(429)
  })

  it('says so, and changes nothing, when the model does not answer within the limit (the short one, for something said aloud: something typed is given at least 15 seconds)', async () => {
    const never = (async (_u: string, init: { signal: AbortSignal }) => new Promise<Response>((_ok, no) => init.signal.addEventListener('abort', () => no(new TypeError('aborted'))))) as unknown as typeof fetch
    const h = createOraHandler({ env: (k) => ({ GEMINI_API_KEY: KEY, ORA_BUDGET_MS: '2000' } as Record<string, string>)[k], fetchImpl: never })
    const began = Date.now()
    const r = await ask(h, chatBody('add call Sandra', { spoken: true }))
    expect(Date.now() - began).toBeLessThan(3_500) // the limit set in the server settings, not a minute
    expect(r.out.status).toBe(502)
    expect(r.json().error).toMatch(/took too long.*nothing was changed/)
    expect(r.json().proposals).toBeUndefined()
    expect(r.out.text).not.toContain(KEY)
  })

  it('keeps what the model proposed, and says so, when it fails after proposing', async () => {
    // It read something in the same turn, so it has to be asked again: that second call fails.
    script = [{ candidates: [{ content: { parts: [{ functionCall: { name: 'list_tasks', args: {}, id: 'r' } }, { functionCall: { name: 'propose_create_tasks', args: { tasks: [{ text: 'Call Sandra' }] }, id: 'p' } }] } }] }, 400]
    const r = await ask(handler(), chatBody('add it'))
    expect(r.out.status).toBe(200)
    expect(r.json().proposals).toHaveLength(1)
    expect(r.json().reply).toMatch(/could not finish/)
  })
})
