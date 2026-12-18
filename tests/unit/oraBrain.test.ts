import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrainError, buildProposal, buildSnapshot, buildUi, claimsDone, converse, forgetRefusals, localTime, pickProviders, type Lookup, type Provider } from '../../supabase/functions/_shared/brain'

/**
 * The model side of Taskflo AI (ORA), run against stand-ins for the three providers' servers. Each stand-in answers in that
 * provider's real wire format, so these show that the requests are shaped the way the providers document and that the answers are
 * read back correctly. They cannot show that a provider accepts a particular key or model: that needs the real service.
 */

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const reply = (json: unknown) => ({ ok: true, status: 200, json: async () => json }) as unknown as Response
// A refusal whose body repeats the key, the way some providers do. Nothing here may ever surface it.
const refuse = (status: number) => ({ ok: false, status, json: async () => ({ error: { message: 'Incorrect API key provided: SECRET-KEY-1234' } }) }) as unknown as Response

interface Sent { url: string; headers: Record<string, string>; body: any }
let sent: Sent[] = []
let script: Response[] = []
const stand = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
  sent.push({ url, headers: init.headers, body: JSON.parse(init.body) })
  const next = script.shift()
  if (!next) throw new Error('no scripted answer')
  return next
}) as unknown as typeof fetch

const provider = (name: Provider['name'], extra: Partial<Provider> = {}): Provider => ({ name, key: `SECRET-KEY-1234-${name}`, model: `${name}-model`, ...extra })
const history = [{ role: 'user' as const, content: 'What do I have open?' }]
const tools: string[] = []
const run = async (name: string, input: Record<string, unknown>) => { tools.push(`${name}:${JSON.stringify(input)}`); return '[{"text":"Buy milk"}]' }

beforeEach(() => { sent = []; script = []; tools.length = 0; forgetRefusals() })
afterEach(() => { vi.useRealTimers() })

describe('Anthropic', () => {
  it('sends the key in its header, offers the tools, and returns tool results as blocks', async () => {
    script = [
      reply({ content: [{ type: 'text', text: 'Checking.' }, { type: 'tool_use', id: 't1', name: 'list_tasks', input: { status: 'open' } }], stop_reason: 'tool_use' }),
      reply({ content: [{ type: 'text', text: 'You have one task: Buy milk.' }], stop_reason: 'end_turn' }),
    ]
    const out = await converse({ providers: [provider('anthropic')], system: 'SYS', history, runTool: run, fetchImpl: stand })
    expect(out).toEqual({ reply: 'You have one task: Buy milk.', provider: 'anthropic' })
    expect(sent[0]!.url).toBe('https://api.anthropic.com/v1/messages')
    expect(sent[0]!.headers['x-api-key']).toBe('SECRET-KEY-1234-anthropic')
    expect(sent[0]!.body).toMatchObject({ model: 'anthropic-model', system: 'SYS', messages: [{ role: 'user', content: 'What do I have open?' }] })
    expect(sent[0]!.body.tools.map((t: any) => t.name)).toEqual(expect.arrayContaining(['list_tasks', 'list_schedule', 'list_reminders', 'propose_create_tasks', 'propose_plan']))
    expect(sent[0]!.body.tools[0].input_schema.type).toBe('object')
    expect(tools).toEqual(['list_tasks:{"status":"open"}'])
    const second = sent[1]!.body.messages
    expect(second[1]).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Checking.' }, { type: 'tool_use', id: 't1', name: 'list_tasks', input: { status: 'open' } }] })
    expect(second[2]).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '[{"text":"Buy milk"}]' }] })
  })
})

describe('OpenAI', () => {
  it('sends the key as a bearer token, offers function tools, and returns results as tool messages', async () => {
    script = [
      reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_tasks', arguments: '{"status":"open"}' } }] } }] }),
      reply({ choices: [{ message: { content: 'One open task: Buy milk.' } }] }),
    ]
    const out = await converse({ providers: [provider('openai')], system: 'SYS', history, runTool: run, fetchImpl: stand })
    expect(out).toEqual({ reply: 'One open task: Buy milk.', provider: 'openai' })
    expect(sent[0]!.url).toBe('https://api.openai.com/v1/chat/completions')
    expect(sent[0]!.headers.authorization).toBe('Bearer SECRET-KEY-1234-openai')
    expect(sent[0]!.body.model).toBe('openai-model')
    expect(sent[0]!.body.messages[0]).toEqual({ role: 'system', content: 'SYS' })
    expect(sent[0]!.body.messages[1]).toEqual({ role: 'user', content: 'What do I have open?' })
    expect(sent[0]!.body.tools[0]).toMatchObject({ type: 'function', function: { name: 'list_tasks', parameters: { type: 'object' } } })
    expect(tools).toEqual(['list_tasks:{"status":"open"}']) // the JSON text of the arguments was read back into an object
    const second = sent[1]!.body.messages
    expect(second[2]).toEqual({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_tasks', arguments: '{"status":"open"}' } }] })
    expect(second[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '[{"text":"Buy milk"}]' })
  })

  it('uses another address when one is given, for services that speak the same language', async () => {
    script = [reply({ choices: [{ message: { content: 'hi' } }] })]
    await converse({ providers: [provider('openai', { baseUrl: 'https://llm.example/v1' })], system: 's', history, runTool: run, fetchImpl: stand })
    expect(sent[0]!.url).toBe('https://llm.example/v1/chat/completions')
  })

  it('answers the model with an error, rather than crashing, when it sends arguments that are not JSON', async () => {
    script = [
      reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_tasks', arguments: '{oops' } }] } }] }),
      reply({ choices: [{ message: { content: 'Sorry, let me try again.' } }] }),
    ]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand })
    expect(out.reply).toBe('Sorry, let me try again.')
    expect(tools).toEqual(['list_tasks:{}'])
  })
})

describe('Gemini', () => {
  it('keeps the key out of the address, and hands the model its own thought signature back with the tool result', async () => {
    script = [
      reply({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'list_tasks', args: { status: 'open' }, id: 'g1' }, thoughtSignature: 'SIG-1' }] } }] }),
      reply({ candidates: [{ content: { role: 'model', parts: [{ text: 'One open task: Buy milk.' }] }, finishReason: 'STOP' }] }),
    ]
    const out = await converse({ providers: [provider('gemini')], system: 'SYS', history, runTool: run, fetchImpl: stand })
    expect(out).toEqual({ reply: 'One open task: Buy milk.', provider: 'gemini' })
    expect(sent[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-model:generateContent')
    expect(sent[0]!.url).not.toContain('SECRET')
    expect(sent[0]!.headers['x-goog-api-key']).toBe('SECRET-KEY-1234-gemini')
    expect(sent[0]!.body.systemInstruction).toEqual({ parts: [{ text: 'SYS' }] })
    expect(sent[0]!.body.contents).toEqual([{ role: 'user', parts: [{ text: 'What do I have open?' }] }])
    expect(sent[0]!.body.tools[0].functionDeclarations.map((t: any) => t.name)).toContain('propose_create_tasks')
    const second = sent[1]!.body.contents
    expect(second[1]).toEqual({ role: 'model', parts: [{ functionCall: { name: 'list_tasks', args: { status: 'open' }, id: 'g1' }, thoughtSignature: 'SIG-1' }] })
    expect(second[2]).toEqual({ role: 'user', parts: [{ functionResponse: { name: 'list_tasks', id: 'g1', response: { result: '[{"text":"Buy milk"}]' } } }] })
  })

  it('gives every tool call an id when the model sends none, and ignores its private reasoning', async () => {
    script = [
      reply({ candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { functionCall: { name: 'list_tasks', args: {} } }, { functionCall: { name: 'list_reminders', args: {} } }] } }] }),
      reply({ candidates: [{ content: { parts: [{ text: 'Done.' }] } }] }),
    ]
    const out = await converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: stand })
    expect(out.reply).toBe('Done.')
    const results = sent[1]!.body.contents[2].parts.map((p: any) => p.functionResponse.id)
    expect(results).toEqual(['call_0', 'call_1'])
    expect(JSON.stringify(sent[1]!.body.contents[1])).not.toContain('thinking')
  })
})

describe('when a provider fails', () => {
  it('tries the next one when the first turns the key down, and does not ask the refused one again for a while', async () => {
    script = [refuse(401), reply({ candidates: [{ content: { parts: [{ text: 'From Gemini.' }] } }] }), reply({ candidates: [{ content: { parts: [{ text: 'Again.' }] } }] })]
    const providers = [provider('openai'), provider('gemini')]
    const first = await converse({ providers, system: 's', history, runTool: run, fetchImpl: stand })
    expect(first).toEqual({ reply: 'From Gemini.', provider: 'gemini' })
    expect(sent.map((s) => s.url.includes('openai') ? 'openai' : 'gemini')).toEqual(['openai', 'gemini'])
    await converse({ providers, system: 's', history, runTool: run, fetchImpl: stand })
    expect(sent.map((s) => s.url.includes('openai') ? 'openai' : 'gemini')).toEqual(['openai', 'gemini', 'gemini'])
  })

  it('retries once for a busy server, then hands over', async () => {
    vi.useFakeTimers()
    script = [refuse(503), refuse(503), reply({ choices: [{ message: { content: 'From OpenAI.' } }] })]
    const p = converse({ providers: [provider('gemini'), provider('openai')], system: 's', history, runTool: run, fetchImpl: stand })
    await vi.advanceTimersByTimeAsync(2000)
    expect(await p).toEqual({ reply: 'From OpenAI.', provider: 'openai' })
    expect(sent.map((s) => s.url.includes('openai') ? 'openai' : 'gemini')).toEqual(['gemini', 'gemini', 'openai'])
  })

  it('never moves a turn to another provider once a tool has run, so nothing is proposed twice', async () => {
    script = [
      reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'propose_create_tasks', arguments: '{}' } }] } }] }),
      refuse(400),
      reply({ candidates: [{ content: { parts: [{ text: 'should never be asked' }] } }] }),
    ]
    await expect(converse({ providers: [provider('openai'), provider('gemini')], system: 's', history, runTool: run, fetchImpl: stand })).rejects.toBeInstanceOf(BrainError)
    expect(tools).toHaveLength(1)
    expect(sent).toHaveLength(2)
  })

  it('says what kind of failure it was, and never repeats what the provider said (which can include part of a key)', async () => {
    script = [refuse(401)]
    const err = (await converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand }).catch((e) => e)) as BrainError
    expect(err).toBeInstanceOf(BrainError)
    expect(err.kind).toBe('auth')
    expect(String(err.message)).not.toMatch(/SECRET|Incorrect/)
  })

  it('treats a network failure as a failure of that provider only', async () => {
    const down = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    vi.useFakeTimers()
    const p = converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: down }).catch((e) => e)
    await vi.advanceTimersByTimeAsync(2000)
    expect(((await p) as BrainError).kind).toBe('network')
  })

  it('stops after the step limit instead of looping forever on a model that keeps calling tools', async () => {
    const again = () => reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c', type: 'function', function: { name: 'list_tasks', arguments: '{}' } }] } }] })
    script = Array.from({ length: 10 }, again)
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: run, maxSteps: 3, fetchImpl: stand })
    expect(sent).toHaveLength(3)
    expect(out.reply).toBe('')
  })
})

describe('answering in fewer calls', () => {
  const proposeCall = (text: string | null) => reply({ choices: [{ message: { content: text, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'propose_create_tasks', arguments: '{"tasks":[{"text":"x"}]}' } }] } }] })
  const recorded = async () => 'Change recorded. The app makes it right after your reply, and the user can undo it for 30 seconds.'

  it('stops after a proposal that was recorded when the model already wrote its reply in the same turn', async () => {
    script = [proposeCall("I've proposed adding it.")]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toBe("I've proposed adding it.")
    expect(sent).toHaveLength(1)
  })

  it('does the same for opening a page, or switching light and dark', async () => {
    script = [reply({ choices: [{ message: { content: "I've opened the schedule.", tool_calls: [{ id: 'c1', type: 'function', function: { name: 'open_page', arguments: '{"page":"schedule"}' } }] } }] })]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: async () => 'Opening the schedule for the user.', fetchImpl: stand })
    expect(out.reply).toBe("I've opened the schedule.")
    expect(sent).toHaveLength(1)
  })

  it('asks the model again when it wrote nothing with its proposal, so there is always something to say', async () => {
    script = [proposeCall(null), reply({ choices: [{ message: { content: 'Proposed.' } }] })]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toBe('Proposed.')
    expect(sent).toHaveLength(2)
  })

  it('asks the model again when a proposal was refused, so it can correct itself', async () => {
    script = [proposeCall('I will add it.'), reply({ choices: [{ message: { content: 'Fixed.' } }] })]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: async () => 'Error: no valid tasks', fetchImpl: stand })
    expect(out.reply).toBe('Fixed.')
    expect(sent).toHaveLength(2)
  })

  it('asks the model again when it also read something in that turn', async () => {
    script = [
      reply({ choices: [{ message: { content: 'Looking.', tool_calls: [
        { id: 'a', type: 'function', function: { name: 'list_tasks', arguments: '{}' } },
        { id: 'b', type: 'function', function: { name: 'propose_create_tasks', arguments: '{"tasks":[{"text":"x"}]}' } },
      ] } }] }),
      reply({ choices: [{ message: { content: 'Both done.' } }] }),
    ]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toBe('Both done.')
    expect(sent).toHaveLength(2)
  })

  it('reports each model call, with how long it took and what it asked for, and nothing else', async () => {
    script = [proposeCall('ok')]
    const steps: unknown[] = []
    await converse({ providers: [provider('openai')], system: 'SECRET-PROMPT', history, runTool: recorded, fetchImpl: stand, onStep: (s) => steps.push(s) })
    expect(steps).toEqual([{ provider: 'openai', model: 'openai-model', ms: expect.any(Number), tools: ['propose_create_tasks'] }])
    expect(JSON.stringify(steps)).not.toMatch(/SECRET/)
  })

  it('asks Gemini to think briefly, and sends the same request without that when the model refuses the setting', async () => {
    script = [refuse(400), reply({ candidates: [{ content: { parts: [{ text: 'a' }] } }] }), reply({ candidates: [{ content: { parts: [{ text: 'b' }] } }] })]
    const p = provider('gemini', { model: 'gemini-old-model', thinking: 'minimal' })
    expect((await converse({ providers: [p], system: 's', history, runTool: run, fetchImpl: stand })).reply).toBe('a')
    expect(sent[0]!.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' })
    expect(sent[1]!.body.generationConfig.thinkingConfig).toBeUndefined()
    await converse({ providers: [p], system: 's', history, runTool: run, fetchImpl: stand })
    expect(sent[2]!.body.generationConfig.thinkingConfig).toBeUndefined() // remembered: not tried again for this model
  })

  it('does not set a thinking length for the other providers', async () => {
    script = [reply({ choices: [{ message: { content: 'hi' } }] })]
    await converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand })
    expect(JSON.stringify(sent[0]!.body)).not.toContain('thinking')
  })
})

describe('a reply that says something was done when nothing was', () => {
  const say = (text: string) => reply({ choices: [{ message: { content: text } }] })
  const listCall = reply({ choices: [{ message: { content: "I've proposed creating the list.", tool_calls: [{ id: 'c1', type: 'function', function: { name: 'propose_create_list', arguments: '{"name":"Errands"}' } }] } }] })
  const recorded = async () => 'Change recorded. The app makes it right after your reply, and the user can undo it for 30 seconds.'

  it('recognises the model saying it did something itself, and not other talk', () => {
    for (const said of ["I've proposed creating a list.", 'I have added it to your tasks.', 'I opened the schedule.', "I've switched to dark mode.", 'I just renamed it.', "I'\nve proposed updating your hours.", 'I\u2019ve opened it.']) expect(claimsDone(said), said).toBe(true)
    for (const said of ['You have completed three tasks.', "I can't add that yet.", 'I have not created it.', 'Two tasks are due today.', 'Do you want me to add it?', 'I will add it now.']) expect(claimsDone(said), said).toBe(false)
  })

  it('tells the model nothing happened and lets it make the call, rather than showing a claim that is not true', async () => {
    script = [say("I've proposed creating a list called Errands."), listCall]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toBe("I've proposed creating the list.")
    expect(sent).toHaveLength(2)
    expect(JSON.stringify(sent[1]!.body.messages)).toContain('nothing has been changed')
  })

  it('tells the person the truth when the model still claims it after being told', async () => {
    script = [say("I've proposed creating a list."), say("I've proposed it, really.")]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toMatch(/nothing has been changed/)
    expect(out.reply).not.toMatch(/I've proposed/)
    expect(sent).toHaveLength(2) // asked once more, not in a loop
  })

  it('leaves an honest answer alone, and a claim that is true', async () => {
    script = [say("I can't do that here.")]
    expect((await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })).reply).toBe("I can't do that here.")
    expect(sent).toHaveLength(1)
    sent = []
    script = [listCall]
    expect((await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })).reply).toBe("I've proposed creating the list.")
    expect(sent).toHaveLength(1)
  })

  it('lets the model say it proposed something once the proposal really went through, even if it wrote its reply in a later call', async () => {
    const bare = reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'propose_create_list', arguments: '{"name":"Errands"}' } }] } }] })
    script = [bare, say("I've proposed creating the list.")]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: recorded, fetchImpl: stand })
    expect(out.reply).toBe("I've proposed creating the list.")
    expect(sent).toHaveLength(2)
  })

  it('also stops a claim made after the model only read something', async () => {
    script = [
      reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'list_tasks', arguments: '{}' } }] } }] }),
      say("I've added it."),
      say('Sorry, I could not do that.'),
    ]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand })
    expect(out.reply).toBe('Sorry, I could not do that.')
  })
})

describe('the snapshot of the person’s data', () => {
  const lists = [{ id: ID(9), name: 'Home' }]
  const task = (n: number, extra: Record<string, unknown> = {}) => ({ id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`, list_id: ID(9), text: `Task ${n}`, is_completed: false, due_at: null, priority: null, ...extra })

  it('writes times in the person’s own zone, and falls back to UTC for a zone it does not know', () => {
    expect(localTime('2026-12-19T08:00:00.000Z', 'Europe/Paris')).toBe('Sat 19 Dec 2026 09:00')
    expect(localTime('2026-12-19T08:00:00.000Z', 'Asia/Tokyo')).toBe('Sat 19 Dec 2026 17:00')
    expect(localTime('2026-12-19T08:00:00.000Z', 'Not/AZone')).toBe('Sat 19 Dec 2026 08:00')
    expect(localTime(null, 'UTC')).toBe('none')
  })

  it('lists open tasks soonest first, with ids, list names and priority, and says what it left out', () => {
    const tasks = [task(1, { due_at: '2026-12-25T10:00:00Z', priority: 'high' }), task(2, { due_at: '2026-12-19T10:00:00Z' }), task(3), task(4, { is_completed: true, completed_at: '2026-12-18T09:00:00Z' })]
    const text = buildSnapshot({ lists, tasks, schedule: [], reminders: [] }, 'UTC', '2026-12-18T12:00:00Z')
    const order = ['Task 2', 'Task 1', 'Task 3'].map((t) => text.indexOf(t))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(text).toContain('Open tasks (3):')
    expect(text).toContain('| list: Home | due: Fri 25 Dec 2026 10:00 | priority: high')
    expect(text).toMatch(/Recently completed:\n- \S+ \| Task 4/)
    expect(text).toContain('- nothing') // no schedule items
  })

  it('shows only the soonest 60 open tasks and tells the model to ask for the rest', () => {
    const tasks = Array.from({ length: 75 }, (_, i) => task(i + 1))
    const text = buildSnapshot({ lists, tasks, schedule: [], reminders: [] }, 'UTC', '2026-12-18T12:00:00Z')
    expect(text).toContain('Open tasks (75, the 60 due soonest are shown: call list_tasks for the rest)')
    expect(text.match(/\| list: Home/g)).toHaveLength(60)
  })

  it('keeps the schedule to yesterday and the next two weeks, and shows only pending reminders', () => {
    const item = (n: number, starts: string, ends: string) => ({ id: ID(n), title: `Item ${n}`, kind: 'appointment', starts_at: starts, ends_at: ends })
    const text = buildSnapshot({
      lists, tasks: [],
      schedule: [item(1, '2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z'), item(2, '2026-12-17T20:00:00Z', '2026-12-17T21:00:00Z'), item(3, '2026-12-19T09:00:00Z', '2026-12-19T10:00:00Z'), item(4, '2027-02-01T09:00:00Z', '2027-02-01T10:00:00Z')],
      reminders: [{ id: ID(5), title: 'Ring Sam', remind_at: '2026-12-19T09:00:00Z', status: 'pending' }, { id: ID(6), title: 'Old one', remind_at: '2026-12-01T09:00:00Z', status: 'sent' }],
    }, 'UTC', '2026-12-18T12:00:00Z')
    expect(text).toMatch(/Item 2[\s\S]*Item 3/)
    expect(text).not.toMatch(/Item 1|Item 4/)
    expect(text).toContain('Ring Sam')
    expect(text).not.toContain('Old one')
  })
})

describe('choosing providers from the server settings', () => {
  const env = (vars: Record<string, string>) => (k: string) => vars[k]

  it('uses whichever keys are set, Anthropic first, with each one’s own model', () => {
    const { usable } = pickProviders(env({ GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', GEMINI_MODEL: 'gemini-x' }))
    expect(usable.map((p) => [p.name, p.model])).toEqual([['anthropic', 'claude-sonnet-5-5'], ['openai', 'gpt-4.1'], ['gemini', 'gemini-x']])
    expect(pickProviders(env({ GEMINI_API_KEY: 'g' })).usable[0]!.model).toBe('gemini-flash-lite-latest')
  })

  it('tries each model in a list, in order, with the same key', () => {
    const { usable } = pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_MODEL: ' gemini-a , gemini-b' }))
    expect(usable.map((p) => [p.name, p.model, p.key])).toEqual([['gemini', 'gemini-a', 'g'], ['gemini', 'gemini-b', 'g']])
  })

  it('uses none when no key is set, and ignores empty ones', () => {
    expect(pickProviders(env({})).usable).toEqual([])
    expect(pickProviders(env({ OPENAI_API_KEY: '  ' })).usable).toEqual([])
  })

  it('follows ORA_PROVIDER for which to use and in what order', () => {
    const vars = { GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' }
    expect(pickProviders(env({ ...vars, ORA_PROVIDER: 'gemini' })).usable.map((p) => p.name)).toEqual(['gemini'])
    expect(pickProviders(env({ ...vars, ORA_PROVIDER: 'gemini, openai' })).usable.map((p) => p.name)).toEqual(['gemini', 'openai'])
  })

  it('does not use a key that was cut short when it was copied, and says which provider it was', () => {
    const r = pickProviders(env({ ANTHROPIC_API_KEY: 'sk-ant-api03-abc...wxyz', GEMINI_API_KEY: 'good' }))
    expect(r.usable.map((p) => p.name)).toEqual(['gemini'])
    expect(r.truncated).toEqual(['anthropic'])
    expect(JSON.stringify(r)).not.toContain('abc')
  })

  it('strips quotes someone left around a key', () => {
    expect(pickProviders(env({ OPENAI_API_KEY: '"abc123"' })).usable[0]!.key).toBe('abc123')
  })
})

describe('proposals the model asks for', () => {
  const look: Lookup = {
    task: async (id) => (id === ID(1) ? { id, text: 'Old task' } : null),
    hasList: async (id) => id === ID(9),
    firstList: async () => ID(8),
    listName: async (id) => (id === ID(9) ? 'Home' : null),
    scheduleItem: async (id) => (id === ID(3) ? { id, title: 'Dentist' } : null),
    reminder: async (id) => (id === ID(4) ? { id, title: 'Call Sam' } : null),
  }

  it('adds tasks to the list it names, else the first list, and keeps only a due date that is a real date', async () => {
    const named = await buildProposal('propose_create_tasks', { list_id: ID(9), tasks: [{ text: ' Buy milk ', due_at: '2026-12-19T09:00:00+01:00', priority: 'high' }, { text: '' }] }, look)
    expect(named).toMatchObject({ ok: true, kind: 'create_tasks', summary: 'Add 1 task', payload: { tasks: [{ list_id: ID(9), text: 'Buy milk', due_at: '2026-12-19T08:00:00.000Z', priority: 'high' }] } })
    const other = await buildProposal('propose_create_tasks', { list_id: ID(7), tasks: [{ text: 'x', due_at: 'tomorrow-ish', priority: 'urgent' }] }, look)
    expect(other).toMatchObject({ ok: true, payload: { tasks: [{ list_id: ID(8), due_at: null, priority: null }] } })
  })

  it('refuses what is not there, so the model has to correct itself', async () => {
    expect(await buildProposal('propose_complete_task', { task_id: ID(2) }, look)).toEqual({ ok: false, reply: 'Error: task not found' })
    expect(await buildProposal('propose_complete_task', { task_id: 'not-an-id' }, look)).toEqual({ ok: false, reply: 'Error: task not found' })
    expect(await buildProposal('propose_update_task', { task_id: ID(1), due_at: 'someday' }, look)).toEqual({ ok: false, reply: 'Error: invalid due_at' })
    expect(await buildProposal('propose_reminder', { title: 'x', remind_at: 'soon' }, look)).toEqual({ ok: false, reply: 'Error: remind_at must be an ISO date-time' })
    expect(await buildProposal('propose_plan', { blocks: [{ title: 'Backwards', starts_at: '2026-12-19T10:00:00Z', ends_at: '2026-12-19T09:00:00Z' }] }, look)).toEqual({ ok: false, reply: 'Error: no valid blocks' })
    expect(await buildProposal('propose_create_tasks', { tasks: [{ text: 'x' }] }, { ...look, firstList: async () => null })).toMatchObject({ ok: false })
  })

  it('words each proposal so the person can see what they are approving', async () => {
    expect(await buildProposal('propose_delete_task', { task_id: ID(1) }, look)).toMatchObject({ kind: 'delete_task', summary: 'Delete “Old task”', payload: { task_id: ID(1) } })
    expect(await buildProposal('propose_reopen_task', { task_id: ID(1) }, look)).toMatchObject({ kind: 'reopen_task', summary: 'Reopen “Old task”' })
    expect(await buildProposal('propose_reminder', { title: 'Call Sam', remind_at: '2026-12-19T09:00:00Z', task_id: ID(1) }, look)).toMatchObject({ kind: 'create_reminder', summary: 'Remind you: Call Sam' })
  })

  it('can propose lists, appointments, reminder removal and a change of the person’s own settings', async () => {
    expect(await buildProposal('propose_create_list', { name: ' Holiday ' }, look)).toMatchObject({ ok: true, kind: 'create_list', summary: 'Create the list “Holiday”', payload: { name: 'Holiday' } })
    expect(await buildProposal('propose_rename_list', { list_id: ID(9), name: 'Household' }, look)).toMatchObject({ kind: 'rename_list', summary: 'Rename “Home” to “Household”' })
    expect(await buildProposal('propose_delete_list', { list_id: ID(9) }, look)).toMatchObject({ kind: 'delete_list', summary: 'Delete the list “Home” and every task in it' })
    expect(await buildProposal('propose_delete_event', { item_id: ID(3) }, look)).toMatchObject({ kind: 'delete_event', summary: 'Remove “Dentist” from your schedule' })
    expect(await buildProposal('propose_delete_reminder', { reminder_id: ID(4) }, look)).toMatchObject({ kind: 'delete_reminder', summary: 'Delete the reminder “Call Sam”' })
    const event = await buildProposal('propose_create_event', { events: [{ title: 'Dentist', starts_at: '2026-12-19T14:00:00Z', ends_at: '2026-12-19T15:00:00Z' }, { title: 'Backwards', starts_at: '2026-12-19T15:00:00Z', ends_at: '2026-12-19T14:00:00Z' }] }, look)
    expect(event).toMatchObject({ ok: true, kind: 'create_event', summary: 'Add 1 event to your schedule', payload: { events: [{ title: 'Dentist', kind: 'appointment', task_id: null }] } })
    expect(await buildProposal('propose_settings', { display_name: ' Sam ', day_start: '08:30', day_end: '17:00', time_zone: 'Europe/Paris' }, look))
      .toMatchObject({ ok: true, kind: 'update_settings', payload: { patch: { display_name: 'Sam', day_start: '08:30', day_end: '17:00', time_zone: 'Europe/Paris' } } })
  })

  it('can move a task to another list, but only one that exists', async () => {
    expect(await buildProposal('propose_update_task', { task_id: ID(1), list_id: ID(9) }, look)).toMatchObject({ ok: true, payload: { patch: { list_id: ID(9) } } })
    expect(await buildProposal('propose_update_task', { task_id: ID(1), list_id: ID(7) }, look)).toEqual({ ok: false, reply: 'Error: list not found' })
  })

  it('refuses what is not there or not valid in these, so the model has to correct itself', async () => {
    expect(await buildProposal('propose_rename_list', { list_id: ID(7), name: 'x' }, look)).toEqual({ ok: false, reply: 'Error: list not found' })
    expect(await buildProposal('propose_create_list', { name: '  ' }, look)).toEqual({ ok: false, reply: 'Error: a list needs a name' })
    expect(await buildProposal('propose_delete_event', { item_id: ID(2) }, look)).toEqual({ ok: false, reply: 'Error: schedule item not found' })
    expect(await buildProposal('propose_delete_reminder', { reminder_id: 'nope' }, look)).toEqual({ ok: false, reply: 'Error: reminder not found' })
    expect(await buildProposal('propose_settings', { time_zone: 'Mars/Olympus' }, look)).toMatchObject({ ok: false })
    expect(await buildProposal('propose_settings', { day_start: '9am' }, look)).toEqual({ ok: false, reply: 'Error: day_start must be HH:MM' })
    expect(await buildProposal('propose_settings', { day_start: '17:00', day_end: '09:00' }, look)).toEqual({ ok: false, reply: 'Error: the day must end after it starts' })
    expect(await buildProposal('propose_settings', {}, look)).toEqual({ ok: false, reply: 'Error: nothing to change' })
    expect(await buildProposal('propose_create_event', { events: [] }, look)).toMatchObject({ ok: false })
  })

  it('never offers a way to change a password, an email address, or the account itself', async () => {
    for (const name of ['propose_change_password', 'propose_change_email', 'propose_delete_account']) expect(await buildProposal(name, {}, look)).toBeNull()
    expect(await buildProposal('propose_settings', { password: 'x', email: 'a@b.c' }, look)).toEqual({ ok: false, reply: 'Error: nothing to change' })
  })

  it('is not a proposal tool for names it does not know, including the read tools', async () => {
    expect(await buildProposal('list_tasks', {}, look)).toBeNull()
    expect(await buildProposal('delete_everything', {}, look)).toBeNull()
  })
})

describe('things only the page does', () => {
  it('opens the app’s own pages, and a list when one is named', () => {
    expect(buildUi('open_page', { page: 'schedule' })).toEqual({ ok: true, ui: { type: 'navigate', to: '/app/schedule', label: 'the schedule' }, reply: 'Opening the schedule for the user.' })
    expect(buildUi('open_page', { page: 'tasks', list_id: ID(9) })).toMatchObject({ ok: true, ui: { to: `/app/tasks/${ID(9)}` } })
    expect(buildUi('open_page', { page: 'ora_settings' })).toMatchObject({ ok: true, ui: { to: '/app/settings/ora/voice' } })
  })

  it('refuses anything that is not one of its pages, so it can never send the person to another site', () => {
    for (const page of ['https://evil.example', '/app/../../etc', 'login', '', undefined]) expect(buildUi('open_page', { page })).toMatchObject({ ok: false })
  })

  it('switches light and dark, and nothing else', () => {
    expect(buildUi('set_theme', { theme: 'dark' })).toMatchObject({ ok: true, ui: { type: 'theme', value: 'dark' } })
    expect(buildUi('set_theme', { theme: 'purple' })).toMatchObject({ ok: false })
    expect(buildUi('list_tasks', {})).toBeNull()
  })
})
