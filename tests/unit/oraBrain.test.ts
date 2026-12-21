import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrainError, failureMessage, forTheEar, saidWhen, BUDGET_MS, HEDGE_MS, SYSTEM, TOOLS, TYPED_BUDGET_MS, LONG_BUDGET_MS, LONG_HEDGE_MS, LONG_MAX_TOKENS, budgetFrom, limitsFor, buildProposal, checkKeys, buildSnapshot, buildUi, claimsDone, unbackedClaim, converse, forgetRefusals, isRecorded, localTime, pickProviders, recordedReply, type Lookup, type Provider } from '../../supabase/functions/_shared/brain'
import { MEMORY_TOOLS } from '../../supabase/functions/_shared/ora'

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

  it('tells the changes itself, without asking the model again, when it wrote nothing with its proposal', async () => {
    script = [proposeCall(null), reply({ choices: [{ message: { content: 'never asked for' } }] })]
    const named = async () => 'Change recorded: Add 1 task. The app makes it right after your reply, and the user can undo it for 30 seconds.'
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: named, fetchImpl: stand })
    expect(out.reply).toBe("Ok, I've added 1 task.")
    expect(sent).toHaveLength(1)
  })

  it('does the same for a page it opened or the light or dark it switched, in plain words', async () => {
    script = [reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'open_page', arguments: '{"page":"settings"}' } }] } }] })]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: async () => 'Opening Settings for the user.', fetchImpl: stand })
    expect(out.reply).toBe('Opening Settings.')
    expect(sent).toHaveLength(1)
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

  it('does not take a piece of writing the person asked for as a claim, but still catches one about the app', async () => {
    const letter = 'Dear Hiring Manager,\n\nIn my current role I created a reporting dashboard used by 40 staff and I added automated checks that I set up myself.\n\nYours sincerely,\nAda'
    const story = 'I opened the door and the room was dark. I put my hand on the wall and I turned on the light.'
    const recipe = 'Heat the oven. I added a pinch of salt and I set the oven to 180, then I put the tray in.'
    for (const [asked, said] of [['write a cover letter for a data analyst job', letter], ['tell me a story about a haunted house', story], ['write out my grandmother\u2019s recipe', recipe], ['draft an email to Sam about the slides', 'Hi Sam, I have updated the slides and I will send them tonight.']] as const) {
      expect(unbackedClaim(said, asked), asked).toBe(false)
      script = [say(said)]
      sent = []
      const out = await converse({ providers: [provider('openai')], system: 's', history: [{ role: 'user', content: asked }], runTool: recorded, fetchImpl: stand })
      expect(out.reply, asked).toBe(said)
      expect(sent, asked).toHaveLength(1) // no second call to nudge it
    }
    // A draft that speaks of the schedule or of tasks, as the person's own voice to someone else, is still a draft.
    expect(unbackedClaim("Hi team,\n\nI've updated the schedule for next week and I moved the Tuesday meeting to Thursday.\n\nThanks, Ada", 'write an email to my team telling them I updated the schedule and moved the Tuesday meeting')).toBe(false)
    // A request to write something that is really a change to the app is still guarded, and so is a claim when nothing was asked in writing.
    expect(unbackedClaim("I've added a note to call Sam to your list.", 'write a note to call Sam')).toBe(true)
    expect(unbackedClaim("I've added it to your tasks.", 'add milk')).toBe(true)
    expect(unbackedClaim("I've added it to your tasks.", 'write an essay')).toBe(true)
    // A change to the app that happens to mention a writing word is never excused by it.
    for (const [asked, said] of [
      ['remind me to email Sandra on Friday at 9', "Ok Ada, I've added Email Sandra for Friday at 9."], ['add a task to write my essay', "Ok Ada, I've added that for you."],
      ['schedule a call to post the letter tomorrow at 3', "I've scheduled it for tomorrow at 3."], ['remind me to send the message to Bob', "I've set it for 5pm."],
      ['put the toast speech on my list', "I've added it."],
    ] as const) expect(unbackedClaim(said, asked), asked).toBe(true)
    // The end of a long reply counts as well as the start: a plan that closes with a claim is a claim.
    const plan = `Here is a plan for Saturday.\n${Array.from({ length: 30 }, (_, i) => `- ${8 + i % 12}:00 something to do, with a few more words on the line`).join('\n')}\nI've added all of these to your calendar.`
    expect(plan.indexOf("I've added")).toBeGreaterThan(700)
    expect(unbackedClaim(plan, 'plan my saturday and put it on my calendar')).toBe(true)
    // The middle of a long answer is not a report of an action.
    expect(unbackedClaim(`Here is how it works. ${'It takes a while. '.repeat(45)}I added salt at this point. ${'It takes a while. '.repeat(45)}Enjoy.`, 'explain how it works')).toBe(false)
  })

  it('does not run a tool that was not offered for this reply, and does not tell the model to call one', async () => {
    const readOnly = TOOLS.filter((t) => !t.name.startsWith('propose_'))
    const ran: string[] = []
    const track = async (name: string) => { ran.push(name); return 'Change recorded. The app makes it right after your reply, and the user can undo it for 30 seconds.' }
    // It asks for a tool that was taken away: nothing runs, and it is told so.
    script = [
      reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'propose_create_list', arguments: '{"name":"Projects"}' } }] } }] }),
      say('I cannot change anything here, but I can help you plan it.'),
    ]
    const out = await converse({ providers: [provider('openai')], system: 's', history, tools: readOnly, runTool: track, fetchImpl: stand })
    expect(ran).toEqual([])
    expect(out.reply).toBe('I cannot change anything here, but I can help you plan it.')
    expect(JSON.stringify(sent[1]!.body.messages)).toContain('that tool is not available in this reply')
    // A claim with nothing offered: it is not told to call a tool it does not have.
    sent = []
    script = [say("I've created a new list for your projects."), say('Sorry, I cannot do that in this reply.')]
    await converse({ providers: [provider('openai')], system: 's', history, tools: readOnly, runTool: track, fetchImpl: stand })
    const nudge = JSON.stringify(sent[1]!.body.messages)
    expect(nudge).toContain('you cannot change anything in this reply')
    expect(nudge).not.toContain('call the tool now')
    expect(ran).toEqual([])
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
    // It read something in the same turn as it proposed, so its words come in a later call.
    const bare = reply({ choices: [{ message: { content: null, tool_calls: [
      { id: 'a', type: 'function', function: { name: 'list_tasks', arguments: '{}' } },
      { id: 'c1', type: 'function', function: { name: 'propose_create_list', arguments: '{"name":"Errands"}' } },
    ] } }] })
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

describe('what is told when the model wrote no words with its changes', () => {
  const recordedAs = (what: string) => `Change recorded: ${what}. The app makes it right after your reply, and the user can undo it for 30 seconds.`

  it('says what was recorded in plain words, as someone who did it, and nothing about how long it can be taken back', () => {
    expect(recordedReply([recordedAs('Add 3 tasks')])).toBe("Ok, I've added 3 tasks.")
    expect(recordedReply([recordedAs('Create the list “Errands”'), recordedAs('Add 2 tasks')])).toBe("Ok, I've created the list “Errands” and added 2 tasks.")
    expect(recordedReply([recordedAs('Edit “Call Sam”'), recordedAs('Delete “Old”'), recordedAs('Remind you: Pay rent')])).toBe("Ok, I've updated “Call Sam”, deleted “Old” and set a reminder: Pay rent.")
    expect(recordedReply([recordedAs('Call Dr. Smith.')])).toBe("Ok, that's done: Call Dr. Smith.") // a change it has no word for is left as it was written
  })

  it('starts with their first name when it knows it, and never invents one', () => {
    expect(recordedReply([recordedAs('Add 1 task')], 'Ada')).toBe("Ok Ada, I've added 1 task.")
    expect(recordedReply([recordedAs('Add 1 task')], '')).toBe("Ok, I've added 1 task.")
    expect(recordedReply([recordedAs('Add 1 task')])).not.toMatch(/Done:|Add 1 task\./)
  })

  it('says only what happened for a page or a light and dark switch, with nothing to undo', () => {
    expect(recordedReply(['Opening the schedule for the user.'])).toBe('Opening the schedule.')
    expect(recordedReply(['Switching to dark mode.'])).toBe('Switching to dark mode.')
  })

  it('combines the two, and still says it is done when a change carries no description', () => {
    expect(recordedReply([recordedAs('Add 1 task'), 'Opening Settings for the user.'])).toBe("Ok, I've added 1 task. Opening Settings.")
    expect(recordedReply(['Change recorded. The app makes it right after your reply, and the user can undo it for 30 seconds.'])).toBe("Ok, that's done.")
  })

  it('is what the real proposal tools tell the model, so it is the same text the person sees on the cards', async () => {
    const look: Lookup = { task: async () => null, hasList: async () => true, firstList: async () => ID(9), listName: async () => 'Home', scheduleItem: async () => null, reminder: async () => null }
    const built = await buildProposal('propose_create_tasks', { tasks: [{ text: 'Buy milk' }, { text: 'Call Sam' }] }, look)
    expect(built).toMatchObject({ ok: true, summary: 'Add 2 tasks' })
    expect(recordedReply([(built as { reply: string }).reply])).toBe("Ok, I've added 2 tasks: “Buy milk”, “Call Sam”.")
    const one = await buildProposal('propose_create_tasks', { tasks: [{ text: 'Call mum.' }] }, look)
    expect(one).toMatchObject({ ok: true, summary: 'Add 1 task' }) // the card keeps its short summary
    expect(recordedReply([(one as { reply: string }).reply], 'Ada')).toBe('Ok Ada, I\'ve added “Call mum”.')
  })
})

describe('a moment, said the way a person says it', () => {
  const now = '2026-12-21T10:00:00Z' // a Monday
  it('says today, tomorrow and the weekday for the coming week, and the date after that, in their own zone', () => {
    expect(saidWhen('2026-12-21T17:00:00Z', 'Europe/London', now)).toBe('today at 5 pm')
    expect(saidWhen('2026-12-22T09:30:00Z', 'Europe/London', now)).toBe('tomorrow at 9:30 am')
    expect(saidWhen('2026-12-25T17:00:00Z', 'Europe/London', now)).toBe('Friday at 5 pm')
    expect(saidWhen('2026-12-28T08:00:00Z', 'Europe/London', now)).toBe('on 28 December at 8 am')
    expect(saidWhen('2027-01-12T12:00:00Z', 'Europe/London', now)).toBe('on 12 January 2027 at noon')
    expect(saidWhen('2026-12-20T15:00:00Z', 'Europe/London', now)).toBe('yesterday at 3 pm')
  })
  it('goes by the person’s zone, so late in the evening in Lagos is already tomorrow', () => {
    expect(saidWhen('2026-12-21T23:30:00Z', 'Africa/Lagos', now)).toBe('tomorrow at 12:30 am')
    expect(saidWhen('2026-12-21T23:30:00Z', 'America/New_York', now)).toBe('today at 6:30 pm')
  })
  it('leaves out the time for a day without one, falls back to UTC for a zone it does not know, and is empty for what is not a date', () => {
    expect(saidWhen('2026-12-23T00:00:00Z', 'Europe/London', now)).toBe('Wednesday')
    expect(saidWhen('2026-12-22T09:00:00Z', 'Mars/Base', now)).toBe('tomorrow at 9 am')
    for (const bad of [null, undefined, '', 'soon', 5]) expect(saidWhen(bad, 'UTC', now)).toBe('')
    expect(saidWhen('2026-12-22T09:00:00Z', 'UTC', 'nonsense')).toBe('')
  })
})

describe('a reply that is going to be spoken', () => {
  it('is one run of plain sentences: no line breaks in the middle of one, no markup, no bullets', () => {
    expect(forTheEar("Ok Ada, I've put \n Call the plumber on your list for tomorrow.")).toBe("Ok Ada, I've put Call the plumber on your list for tomorrow.")
    expect(forTheEar("It's easy for things to pile up when you're /  busy.".replace('/', '\n'))).toBe("It's easy for things to pile up when you're busy.")
    expect(forTheEar('**Two** things:\n- Buy bread\n- Pay rent\n1. Call Sam')).toBe('Two things: Buy bread Pay rent Call Sam')
    expect(forTheEar('  already fine  ')).toBe('already fine')
  })
})

describe('what is told when the model wrote no words with its changes: with the time', () => {
  const ctx = { tz: 'Europe/London', now: '2026-12-21T10:00:00Z' }
  const look: Lookup = { task: async (id) => (id === ID(1) ? { id: ID(1), text: 'Call the plumber' } : null), hasList: async () => true, firstList: async () => ID(9), listName: async () => 'Home', scheduleItem: async () => null, reminder: async () => null }
  const said = async (name: string, input: Record<string, unknown>, who = 'Ada') => recordedReply([((await buildProposal(name, input, look, ctx)) as { reply: string }).reply], who)

  it('says a task’s name and when it is for', async () => {
    expect(await said('propose_create_tasks', { tasks: [{ text: 'Call mum.', due_at: '2026-12-22T17:00:00Z' }] })).toBe('Ok Ada, I\'ve added “Call mum” for tomorrow at 5 pm.')
    expect(await said('propose_create_tasks', { tasks: [{ text: 'Call mum' }] }, '')).toBe('Ok, I\'ve added “Call mum”.')
  })
  it('says a reminder’s title and time, an edited date, and an event’s time', async () => {
    expect(await said('propose_reminder', { title: 'Pay rent', remind_at: '2026-12-22T10:00:00Z' })).toBe('Ok Ada, I\'ve set a reminder “Pay rent” for tomorrow at 10 am.')
    expect(await said('propose_update_task', { task_id: ID(1), due_at: '2026-12-25T09:00:00Z' })).toBe('Ok Ada, I\'ve updated “Call the plumber”, now due Friday at 9 am.')
    expect(await said('propose_create_event', { events: [{ title: 'Dentist', starts_at: '2026-12-22T14:00:00Z', ends_at: '2026-12-22T15:00:00Z' }] })).toBe('Ok Ada, I\'ve added “Dentist” to your schedule for tomorrow at 2 pm.')
  })
  it('keeps the short summary for the card, and works without a zone and time', async () => {
    expect(await buildProposal('propose_create_tasks', { tasks: [{ text: 'Call mum', due_at: '2026-12-22T17:00:00Z' }] }, look, ctx)).toMatchObject({ ok: true, summary: 'Add 1 task' })
    expect(recordedReply([((await buildProposal('propose_create_tasks', { tasks: [{ text: 'Call mum', due_at: '2026-12-22T17:00:00Z' }] }, look)) as { reply: string }).reply])).toBe('Ok, I\'ve added “Call mum”.')
  })
})

describe('what the person is told when the model could not answer', () => {
  it('is in plain words and says what to do, whichever way it failed', () => {
    expect(failureMessage(new BrainError('timeout', 'gemini'))).toMatch(/took too long.*nothing was changed/)
    expect(failureMessage(new BrainError('server', 'gemini', 503))).toBe('The AI service is busy right now, so I could not answer. Try again in a moment')
    expect(failureMessage(new BrainError('network', 'gemini'))).toMatch(/busy right now/)
    expect(failureMessage(new Error('anything else'))).toMatch(/busy right now/)
  })

  it('tells the owner, and only the owner’s situation, when a key was turned down', () => {
    expect(failureMessage(new BrainError('auth', 'gemini', 401))).toMatch(/turned down the key on the server.*function secrets/)
    expect(failureMessage(new BrainError('auth', 'gemini', 401), 'computer')).toMatch(/turned down the key on this computer.*\.env\.local/)
  })

  it('says how long to wait for a limit when it is known, never less than five seconds, and never mentions keys or quotas', () => {
    expect(failureMessage(new BrainError('rate', 'gemini', 429, 23_000))).toMatch(/limiting how many requests it takes.*about 23 seconds/)
    expect(failureMessage(new BrainError('rate', 'gemini', 429, 400))).toMatch(/about 5 seconds/)
    expect(failureMessage(new BrainError('rate', 'gemini', 429))).toMatch(/in a minute/)
    expect(failureMessage(new BrainError('rate', 'gemini', 429))).not.toMatch(/key|quota/i)
  })
})

describe('how long a question to the model may take', () => {
  const ok = (text: string) => reply({ choices: [{ message: { content: text } }] })
  const readCall = reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'r', type: 'function', function: { name: 'list_tasks', arguments: '{}' } }] } }] })
  /** A stand-in whose answers take as long as scripted, and which stops when it is told to, as a real request does. */
  function slow(plan: Array<[number, Response]>) {
    const calls: Array<{ aborted: boolean }> = []
    const f = (async (url: string, init: { signal: AbortSignal; body: string }) => {
      const [delay, res] = plan.shift() ?? [0, ok('an extra call')]
      const mine = { aborted: false }
      calls.push(mine)
      sent.push({ url, headers: {}, body: JSON.parse(init.body) })
      return new Promise<Response>((resolve, reject) => {
        const t = setTimeout(() => resolve(res), delay)
        init.signal.addEventListener('abort', () => { mine.aborted = true; clearTimeout(t); reject(new TypeError('aborted')) })
      })
    }) as unknown as typeof fetch
    return { f, calls }
  }
  const settle = async <T,>(p: Promise<T>, ms: number) => { const r = p.then((v) => ({ v }), (e) => ({ e })); await vi.advanceTimersByTimeAsync(ms); return r }

  it('has a limit of 8 seconds, and asks again after 1 for a call that has not answered', () => {
    expect(BUDGET_MS).toBe(8_000)
    expect(BUDGET_MS).toBeLessThan(10_000) // the chat itself waits 10 seconds for something said aloud
    expect(HEDGE_MS).toBe(1_000)
  })

  it('lets the server settings change the limit, but only to something sensible', () => {
    const set = (v: string | undefined) => budgetFrom((k) => (k === 'ORA_BUDGET_MS' ? v : undefined))
    expect(set('8000')).toBe(8_000)
    expect(set(' 12000 ')).toBe(12_000)
    for (const bad of [undefined, '', 'fast', '500', '1999', '60001', '-5', 'NaN']) expect(set(bad), String(bad)).toBeUndefined()
  })

  it('uses the limit it is given: a longer one lets a slower answer through', async () => {
    vi.useFakeTimers()
    const { f } = slow([[7_000, ok('slow but in time')]])
    expect(await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 9_000, hedgeMs: 100_000 }), 7_000)).toEqual({ v: { reply: 'slow but in time', provider: 'openai' } })
  })

  it('stops at the default limit of 8 seconds when nothing has answered', async () => {
    vi.useFakeTimers()
    const { f, calls } = slow([[60_000, ok('never')], [60_000, ok('never')]])
    const began = Date.now()
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f }), BUDGET_MS)) as { e: BrainError }
    expect(out.e.kind).toBe('timeout')
    expect(Date.now() - began).toBe(BUDGET_MS)
    expect(calls.every((c) => c.aborted)).toBe(true)
  })

  it('leaves a call alone that answers in time: nothing is asked twice', async () => {
    vi.useFakeTimers()
    const { f, calls } = slow([[900, ok('fine')]])
    const out = await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f }), 900)
    expect(out).toEqual({ v: { reply: 'fine', provider: 'openai' } })
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(calls).toHaveLength(1) // and no timer is left to ask later
  })

  it('asks a second time when a call is slow, uses whichever answers first, and stops the other', async () => {
    vi.useFakeTimers()
    const { f, calls } = slow([[30_000, ok('late')], [1_000, ok('quick')]])
    const out = await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f }), HEDGE_MS + 1_000) // asked again at 1 s, answered a second later
    expect(out).toEqual({ v: { reply: 'quick', provider: 'openai' } })
    expect(calls.map((c) => c.aborted)).toEqual([true, false])
    expect(sent).toHaveLength(2)
    expect(JSON.stringify(sent[0]!.body)).toBe(JSON.stringify(sent[1]!.body)) // the very same question
  })

  it('asks again after a short pause when every try met a busy server, so a brief outage is a slower answer and not an error', async () => {
    vi.useFakeTimers()
    const { f } = slow([[100, refuse(503)], [100, refuse(503)], [200, ok('second round')]])
    const out = await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 2_000)
    expect(out).toEqual({ v: { reply: 'second round', provider: 'openai' } })
    expect(sent).toHaveLength(3)
  })

  it('does not ask again once a tool has run, so nothing is ever done twice', async () => {
    vi.useFakeTimers()
    const { f } = slow([[10, readCall], [10, refuse(503)], [10, refuse(503)], [10, ok('would be a second round')]])
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 5_000)) as { e: BrainError }
    expect(out.e.kind).toBe('server')
    expect(tools).toHaveLength(1)
    expect(sent).toHaveLength(3)
  })

  it('does not ask again for a refused key, a bad request or a limit on requests: asking again only uses more of the limit', async () => {
    for (const status of [401, 400, 429]) {
      vi.useFakeTimers()
      sent = []
      forgetRefusals()
      const { f } = slow([[10, refuse(status)], [10, ok('never')]])
      const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 5_000)) as { e: BrainError }
      expect(out.e.kind, String(status)).toBe(status === 401 ? 'auth' : status === 429 ? 'rate' : 'request')
      expect(sent, String(status)).toHaveLength(1)
      vi.useRealTimers()
    }
  })

  const limited = (delay?: string, header?: string) => ({ ok: false, status: 429, headers: { get: (k: string) => (k.toLowerCase() === 'retry-after' ? header ?? null : null) }, json: async () => ({ error: { message: 'Quota exceeded for key SECRET-KEY-1234', details: delay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay }] : [] } }) }) as unknown as Response

  it('waits out a limit on requests when the provider says it is a few seconds, then asks again, instead of telling the person to wait', async () => {
    vi.useFakeTimers()
    const { f } = slow([[10, limited('3s')], [200, ok('after the wait')]])
    const out = await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 4_000)
    expect(out).toEqual({ v: { reply: 'after the wait', provider: 'openai' } })
    expect(sent).toHaveLength(2)
  })

  it('reads the wait from a Retry-After header too', async () => {
    vi.useFakeTimers()
    const { f } = slow([[10, limited(undefined, '2')], [200, ok('after the wait')]])
    expect(await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 3_000)).toEqual({ v: { reply: 'after the wait', provider: 'openai' } })
  })

  it('does not wait out a long limit, or one that does not say how long: it says how long to wait, in plain words', async () => {
    for (const [res, said] of [[limited('45s'), /about 45 seconds/], [limited(), /in a minute/], [limited('90000s'), /in a minute/]] as const) {
      vi.useFakeTimers()
      sent = []
      forgetRefusals()
      const { f } = slow([[10, res], [10, ok('never')]])
      const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: TYPED_BUDGET_MS }), 12_000)) as { e: BrainError }
      expect(out.e.kind).toBe('rate')
      expect(sent).toHaveLength(1)
      expect(failureMessage(out.e)).toMatch(said)
      expect(failureMessage(out.e)).not.toMatch(/SECRET|key can make|quota/i)
      vi.useRealTimers()
    }
  })

  it('gives up when there is no time left for another round', async () => {
    vi.useFakeTimers()
    const { f } = slow([[100, refuse(503)], [100, refuse(503)], [100, ok('too late')]])
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 2_400 }), 3_000)) as { e: BrainError }
    expect(out.e.kind).toBe('server')
    expect(sent).toHaveLength(2)
  })

  it('never runs a tool twice because a call was asked twice', async () => {
    vi.useFakeTimers()
    const { f } = slow([[3_000, readCall], [1_000, readCall]]) // both come back with the same request for a tool
    const out = await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f }), 4_000)
    expect(tools).toHaveLength(1)
    expect(out).toMatchObject({ v: { reply: 'an extra call' } })
  })

  it('gives up at the limit with a timeout, having stopped every call, and says nothing was done', async () => {
    vi.useFakeTimers()
    const { f, calls } = slow([[60_000, ok('never')], [60_000, ok('never')]])
    const began = Date.now()
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 6_000 }), 6_000)) as { e: BrainError }
    expect(out.e).toBeInstanceOf(BrainError)
    expect(out.e.kind).toBe('timeout')
    expect(Date.now() - began).toBe(6_000)
    expect(calls.every((c) => c.aborted)).toBe(true)
    expect(tools).toHaveLength(0)
  })

  it('does not start another step when too little of the limit is left, and does not run a tool for nothing', async () => {
    vi.useFakeTimers()
    const { f } = slow([[10_000, readCall]])
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 11_000, hedgeMs: 100_000 }), 10_500)) as { e: BrainError }
    expect(out.e.kind).toBe('timeout')
    expect(tools).toHaveLength(1) // it read once, at 10 seconds; with a second left no further call was made
    expect(sent).toHaveLength(1)
  })

  it('counts the time of all the steps together, not each on its own', async () => {
    vi.useFakeTimers()
    const { f } = slow([[6_000, readCall], [6_000, ok('too late')]])
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 11_000, hedgeMs: 100_000 }), 12_000)) as { e: BrainError }
    expect(out.e.kind).toBe('timeout')
  })

  it('gives the whole limit to the question, not a limit to each provider in turn', async () => {
    vi.useFakeTimers()
    const { f } = slow([[60_000, ok('never')], [60_000, ok('never')], [500, ok('from the second provider')]])
    const out = await settle(converse({ providers: [provider('openai'), provider('gemini')], system: 's', history, runTool: run, fetchImpl: f, budgetMs: 4_000, hedgeMs: 100_000 }), 4_000)
    expect((out as { e: BrainError }).e.kind).toBe('timeout') // the first used all of it, so the second is not started: the answer is a timeout, not a long wait
    expect(sent).toHaveLength(1)
  })

  it('does not ask again after a request limit (429): that would only use more of it', async () => {
    vi.useFakeTimers()
    script = [refuse(429), ok('should never be asked')]
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand }), 2_000)) as { e: BrainError }
    expect(out.e.kind).toBe('rate')
    expect(sent).toHaveLength(1)
  })

  it('does not wait out a rejected key or a bad request, and does not ask them twice', async () => {
    vi.useFakeTimers()
    script = [refuse(401)]
    const out = (await settle(converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand }), 0)) as { e: BrainError }
    expect(out.e.kind).toBe('auth')
    expect(sent).toHaveLength(1)
  })

  it('asks the Anthropic and Gemini servers the same way, with a stop signal, so a slow call can be called off', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    const f = (async (_u: string, init: { signal: AbortSignal }) => { signals.push(init.signal); return reply({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }) }) as unknown as typeof fetch
    await converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: f })
    expect(signals).toHaveLength(1)
    expect(signals[0]).toBeInstanceOf(AbortSignal)
  })
})

describe('putting a slow first call to a second model as well', () => {
  const said = (text: string) => reply({ candidates: [{ content: { parts: [{ text }] } }] })
  const toolCall = reply({ candidates: [{ content: { parts: [{ functionCall: { name: 'list_tasks', args: {}, id: 'r' }, thoughtSignature: 'sig-from-first-model' }] } }] })
  const model = (url: string) => /models\/([^:]+):/.exec(url)![1]!
  /** Answers by model name: [delay, response] for each, and stops when told to. */
  function byModel(plan: Record<string, Array<[number, Response]>>) {
    const asked: string[] = []
    const f = (async (url: string, init: { signal: AbortSignal; body: string }) => {
      const m = model(url)
      asked.push(m)
      sent.push({ url, headers: {}, body: JSON.parse(init.body) })
      const [delay, res] = plan[m]?.shift() ?? [0, said('an extra call')]
      return new Promise<Response>((resolve, reject) => {
        const t = setTimeout(() => resolve(res), delay)
        init.signal.addEventListener('abort', () => { clearTimeout(t); reject(new TypeError('aborted')) })
      })
    }) as unknown as typeof fetch
    return { f, asked }
  }
  const settle = async <T,>(p: Promise<T>, ms: number) => { const r = p.then((v) => ({ v }), (e) => ({ e })); await vi.advanceTimersByTimeAsync(ms); return r }
  const both = provider('gemini', { model: 'main-model', alt: 'other-model' })

  it('is chosen from the server settings: a default, another one, or none', () => {
    const env = (vars: Record<string, string>) => (k: string) => vars[k]
    expect(pickProviders(env({ GEMINI_API_KEY: 'g' })).usable[0]!.alt).toBe('gemini-3-flash-preview')
    expect(pickProviders(env({ GEMINI_API_KEY: 'g' })).usable[0]!.more).toEqual(['gemini-3.1-flash-lite'])
    expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_HEDGE_MODEL: 'gemini-x, gemini-y, gemini-z' })).usable[0]).toMatchObject({ alt: 'gemini-x', more: ['gemini-y', 'gemini-z'] })
    expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_HEDGE_MODEL: 'gemini-x' })).usable[0]!.alt).toBe('gemini-x')
    for (const off of ['none', 'OFF']) expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_HEDGE_MODEL: off })).usable[0]!.alt).toBeUndefined()
    expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gemini-3.5-flash-lite', GEMINI_HEDGE_MODEL: 'gemini-3.5-flash-lite' })).usable[0]!.alt).toBeUndefined() // never the same model twice
    expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gemini-3-flash-preview' })).usable[0]).toMatchObject({ alt: 'gemini-3.1-flash-lite' }) // it is left out of its own list
    expect(pickProviders(env({ OPENAI_API_KEY: 'o' })).usable[0]!.alt).toBeUndefined()
  })

  it('puts the second call to the other model, and the faster answer wins, with the model that gave it reported', async () => {
    vi.useFakeTimers()
    const { f, asked } = byModel({ 'main-model': [[30_000, said('from main')]], 'other-model': [[600, said('from other')]] })
    const steps: Array<{ model: string }> = []
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f, onStep: (s) => steps.push(s) }), HEDGE_MS + 600)
    expect(out).toEqual({ v: { reply: 'from other', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'other-model'])
    expect(steps.map((s) => s.model)).toEqual(['other-model'])
  })

  it('keeps the first model’s answer when it comes first, and reports that model', async () => {
    vi.useFakeTimers()
    const { f } = byModel({ 'main-model': [[HEDGE_MS + 200, said('from main')]], 'other-model': [[30_000, said('from other')]] })
    const steps: Array<{ model: string }> = []
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f, onStep: (s) => steps.push(s) }), HEDGE_MS + 200)
    expect(out).toEqual({ v: { reply: 'from main', provider: 'gemini' } })
    expect(steps.map((s) => s.model)).toEqual(['main-model'])
  })

  it('does not put a later step to the other model: it would be handed the first model’s signatures', async () => {
    vi.useFakeTimers()
    const { f, asked } = byModel({ 'main-model': [[300, toolCall], [30_000, said('late')], [600, said('twin of the same model')]], 'other-model': [] })
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), 300 + HEDGE_MS + 600)
    expect(out).toEqual({ v: { reply: 'twin of the same model', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'main-model', 'main-model']) // the slow second step was asked of the same model again
  })

  it('does not let the other model’s refusal spoil a slow first model that then answers', async () => {
    vi.useFakeTimers()
    const { f } = byModel({ 'main-model': [[1_900, said('from main')]], 'other-model': [[100, refuse(404)]] })
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), 1_900)
    expect(out).toEqual({ v: { reply: 'from main', provider: 'gemini' } })
  })

  it('puts the question to the other model at once when the first is busy, without waiting to ask the busy one again', async () => {
    vi.useFakeTimers()
    const { f, asked } = byModel({ 'main-model': [[100, refuse(503)]], 'other-model': [[300, said('from other')]] })
    const began = Date.now()
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), 400)
    expect(out).toEqual({ v: { reply: 'from other', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'other-model'])
    expect(Date.now() - began).toBe(400) // 100 ms for the refusal and 300 ms for the answer: no pause in between
  })

  it('does the same when the first model has run out of its allowance, as its limit is not the other model’s', async () => {
    vi.useFakeTimers()
    const { f, asked } = byModel({ 'main-model': [[100, refuse(429)]], 'other-model': [[300, said('from other')]] })
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), 400)
    expect(out).toEqual({ v: { reply: 'from other', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'other-model'])
  })

  it('does not hand a refused key to the other model, which would only be refused too', async () => {
    vi.useFakeTimers()
    const { f, asked } = byModel({ 'main-model': [[100, refuse(401)]], 'other-model': [[100, said('never')]] })
    const out = (await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), 2_000)) as { e: BrainError }
    expect(out.e.kind).toBe('auth')
    expect(asked).toEqual(['main-model'])
  })

  it('asks a third model after two delays when the first two are both slow, and the fastest of them wins', async () => {
    vi.useFakeTimers()
    const three = provider('gemini', { model: 'main-model', alt: 'other-model', more: ['third-model'] })
    const { f, asked } = byModel({ 'main-model': [[30_000, said('from main')]], 'other-model': [[30_000, said('from other')]], 'third-model': [[600, said('from third')]] })
    const steps: Array<{ model: string }> = []
    const out = await settle(converse({ providers: [three], system: 's', history, runTool: run, fetchImpl: f, onStep: (s) => steps.push(s) }), 2 * HEDGE_MS + 600)
    expect(out).toEqual({ v: { reply: 'from third', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'other-model', 'third-model'])
    expect(steps.map((s) => s.model)).toEqual(['third-model'])
  })

  it('goes down the list at once when each model is turned away, and says so only when all of them were', async () => {
    vi.useFakeTimers()
    const three = provider('gemini', { model: 'main-model', alt: 'other-model', more: ['third-model'] })
    const first = byModel({ 'main-model': [[50, refuse(503)]], 'other-model': [[50, refuse(429)]], 'third-model': [[200, said('from third')]] })
    expect(await settle(converse({ providers: [three], system: 's', history, runTool: run, fetchImpl: first.f }), 300)).toEqual({ v: { reply: 'from third', provider: 'gemini' } })
    expect(first.asked).toEqual(['main-model', 'other-model', 'third-model'])
    const none = byModel({ 'main-model': [[50, refuse(503)], [50, refuse(503)]], 'other-model': [[50, refuse(503)]], 'third-model': [[50, refuse(503)]] })
    const out = (await settle(converse({ providers: [three], system: 's', history, runTool: run, fetchImpl: none.f, budgetMs: 2_000 }), 3_000)) as { e: BrainError }
    expect(out.e.kind).toBe('server')
  })

  it('asks the first model again when it is slow, because a request that sticks does not stick twice, and the quicker one wins', async () => {
    vi.useFakeTimers()
    const alone = provider('gemini', { model: 'main-model' })
    const { f, asked } = byModel({ 'main-model': [[30_000, said('stuck')], [700, said('second try')]] })
    const out = await settle(converse({ providers: [alone], system: 's', history, runTool: run, fetchImpl: f }), HEDGE_MS + 700)
    expect(out).toEqual({ v: { reply: 'second try', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'main-model'])
  })

  it('brings the next one forward the moment one is turned away, even while another is still on its way', async () => {
    vi.useFakeTimers()
    const three = provider('gemini', { model: 'main-model', alt: 'other-model', more: ['third-model'] })
    const { f, asked } = byModel({ 'main-model': [[30_000, said('stuck')], [300, said('again')]], 'other-model': [[50, refuse(429)]], 'third-model': [[50, refuse(503)]] })
    const began = Date.now()
    const out = await settle(converse({ providers: [three], system: 's', history, runTool: run, fetchImpl: f }), HEDGE_MS + 50 + 50 + 300)
    expect(out).toEqual({ v: { reply: 'again', provider: 'gemini' } })
    expect(asked).toEqual(['main-model', 'other-model', 'third-model', 'main-model'])
    expect(Date.now() - began).toBe(HEDGE_MS + 400) // the other at 1 s, its refusal, the third, its refusal, then the first model again: no waiting for 2 and 3 seconds
  })

  it('leaves out a model that has just said it is out of allowance or busy, so the next question does not wait for that refusal', async () => {
    vi.useFakeTimers()
    const two = provider('gemini', { model: 'main-model', alt: 'limited-model' })
    const first = byModel({ 'main-model': [[30_000, said('stuck')], [200, said('again')]], 'limited-model': [[50, refuse(429)]] })
    await settle(converse({ providers: [two], system: 's', history, runTool: run, fetchImpl: first.f }), 2 * HEDGE_MS + 300) // the other model at 1 s, refused at once, the first model again at 2 s
    expect(first.asked).toContain('limited-model')
    const second = byModel({ 'main-model': [[30_000, said('stuck')], [200, said('again')]], 'limited-model': [[50, said('would answer')]] })
    await settle(converse({ providers: [two], system: 's', history, runTool: run, fetchImpl: second.f }), HEDGE_MS + 300)
    expect(second.asked).not.toContain('limited-model') // it is left alone for a minute
    await vi.advanceTimersByTimeAsync(61_000)
    const third = byModel({ 'main-model': [[30_000, said('stuck')]], 'limited-model': [[50, said('back')]] })
    expect(await settle(converse({ providers: [two], system: 's', history, runTool: run, fetchImpl: third.f }), HEDGE_MS + 100)).toEqual({ v: { reply: 'back', provider: 'gemini' } })
  })

  it('waits for the other model when the first one fails for good, rather than giving up', async () => {
    vi.useFakeTimers()
    const { f } = byModel({ 'main-model': [[1_500, refuse(400)]], 'other-model': [[900, said('from other')]] }) // it fails after the other was asked
    const out = await settle(converse({ providers: [both], system: 's', history, runTool: run, fetchImpl: f }), HEDGE_MS + 900)
    expect(out).toEqual({ v: { reply: 'from other', provider: 'gemini' } })
  })
})

describe('checking the keys before the first message', () => {
  const lists: Array<{ url: string; headers: Record<string, string> }> = []
  const listing = (status: number | 'down') => (async (url: string, init: { headers: Record<string, string> }) => {
    lists.push({ url, headers: init.headers })
    if (status === 'down') throw new TypeError('fetch failed')
    return { ok: status < 400, status, json: async () => ({}) } as unknown as Response
  }) as unknown as typeof fetch
  beforeEach(() => { lists.length = 0 })

  it('learns which key a provider turns down, so the first message does not have to find out', async () => {
    const providers = [provider('openai'), provider('gemini')]
    const turned = await checkKeys(providers, (async (url: string, init: { headers: Record<string, string> }) => {
      lists.push({ url, headers: init.headers })
      return { ok: !url.includes('openai'), status: url.includes('openai') ? 401 : 200, json: async () => ({}) } as unknown as Response
    }) as unknown as typeof fetch)
    expect(turned).toEqual(['openai'])
    script = [reply({ candidates: [{ content: { parts: [{ text: 'From Gemini.' }] } }] })]
    expect(await converse({ providers, system: 's', history, runTool: run, fetchImpl: stand })).toEqual({ reply: 'From Gemini.', provider: 'gemini' })
    expect(sent.map((s) => (s.url.includes('openai') ? 'openai' : 'gemini'))).toEqual(['gemini']) // the refused one was not tried
  })

  it('marks nothing when it cannot tell: a busy server, a limit, no connection', async () => {
    for (const status of [500, 503, 429, 'down'] as const) {
      expect(await checkKeys([provider('gemini')], listing(status)), String(status)).toEqual([])
    }
    script = [reply({ candidates: [{ content: { parts: [{ text: 'still asked' }] } }] })]
    await converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: stand })
    expect(sent).toHaveLength(1)
  })

  it('asks once per key even when it has several models, with the key in a header and never in the address', async () => {
    const providers = [provider('gemini', { model: 'a' }), provider('gemini', { model: 'b' }), provider('anthropic'), provider('openai', { baseUrl: 'https://llm.example/v1' })]
    await checkKeys(providers, listing(200))
    expect(lists.map((l) => l.url)).toEqual([
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      'https://api.anthropic.com/v1/models?limit=1',
      'https://llm.example/v1/models',
    ])
    expect(lists.map((l) => Object.keys(l.headers).sort())).toEqual([['x-goog-api-key'], ['anthropic-version', 'x-api-key'], ['authorization']])
    expect(lists.some((l) => l.url.includes('SECRET'))).toBe(false)
  })
})

describe('what it is told about being with the person', () => {
  const prompt = SYSTEM('2026-12-18T12:00:00Z', 'UTC', '09:00', '17:00', [], 'SNAPSHOT', 'Ada')

  it('is a close friend who runs their day: answers first, mirrors them, and does not bring up what they did not ask about', () => {
    expect(prompt).toMatch(/close friend/)
    expect(prompt).toMatch(/answer first/)
    expect(prompt).toMatch(/Talk the way they talk/)
    expect(prompt).toMatch(/never bring up what they did not ask about/)
    expect(prompt).toMatch(/Their tone and length preferences at the end come first/)
  })

  it('never offers "Anything else?" as the way to end, in its own examples either', () => {
    expect(prompt.match(/Anything else\?/g)).toHaveLength(1) // only in the rule that forbids it
    expect(prompt).toMatch(/never "Anything else\?"/)
    expect(prompt).toMatch(/Say it once and stop: no question after it/)
  })

  it('shows it how to sound: texting a friend, no stock openers, no stiff report of what it did', () => {
    expect(prompt).toMatch(/the way a person texts a friend, with contractions/)
    expect(prompt).toMatch(/Never open with "Certainly", "Sure", "Of course"/)
    expect(prompt).toMatch(/do not end on a question unless you cannot go on without the answer/)
    expect(prompt).toMatch(/Stiff, so not like this/)
  })

  it('asks one short natural question back only when they are just chatting, never "Anything else?", and needs no tool to chat', () => {
    expect(prompt).toMatch(/one short, natural question back/)
    expect(prompt).toMatch(/never "Anything else\?"/)
    expect(prompt).toMatch(/Chatting needs no tool/)
  })

  it('is honest about what it knows: only their words, what is listed about them, their data and this conversation, and no life of its own', () => {
    expect(prompt).toMatch(/only their words, not their voice/)
    expect(prompt).toMatch(/That is all you know/)
    expect(prompt).toMatch(/claim no body, past or experiences of your own/)
    expect(prompt).not.toMatch(/remember everything/)
  })

  it('keeps the brand form, and nothing that belongs only to a spoken answer', () => {
    expect(prompt).toContain('Taskflo AI (ORA)')
    expect(prompt.replaceAll('Taskflo AI (ORA)', '')).not.toMatch(/\bORA\b/)
    expect(prompt).not.toMatch(/spoken back in a voice/)
  })
})

describe('a general assistant as well as a task assistant', () => {
  const prompt = SYSTEM('2026-12-18T12:00:00Z', 'UTC', '09:00', '17:00', [], 'SNAPSHOT', 'Ada')

  it('is told it can help with any subject, in the depth the request needs, and what it cannot do', () => {
    expect(prompt).toMatch(/general-purpose assistant, like ChatGPT/)
    expect(prompt).toMatch(/explain, teach, summarise, translate, write and edit text/)
    expect(prompt).toMatch(/help with code/)
    expect(prompt).toMatch(/without touching their tasks/)
    expect(prompt).toMatch(/Length: match the request/)
    expect(prompt).toMatch(/complete, well-organised answer/)
    expect(prompt).toMatch(/You cannot browse the internet/)
    expect(prompt).toMatch(/you may be out of date/)
    expect(prompt).toMatch(/never invent facts, quotes, sources, links or statistics/)
    expect(prompt).toMatch(/act outside Taskflo/)
  })

  it('no longer keeps every answer short or limits answers to the person\u2019s own data', () => {
    expect(prompt).not.toMatch(/Keep replies short/)
    expect(prompt).not.toMatch(/chat about anything the user wants, briefly/)
    expect(prompt).not.toMatch(/answer small talk and questions on any subject naturally and briefly/)
    expect(prompt).toMatch(/About their tasks, schedule, reminders and lists, answer only from their own data/)
  })

  it('still asks for plain text, with lists, headings and code laid out in it', () => {
    expect(prompt).toMatch(/plain text only: no markdown symbols/)
    expect(prompt).toMatch(/code on its own lines, each indented by four spaces/)
  })

  it('gives something typed more time, a long piece the most (with a later second try and room for it), and something said aloud the short limits', () => {
    expect(limitsFor(false, () => undefined)).toEqual({ budgetMs: TYPED_BUDGET_MS }) // the usual second try and size
    expect(limitsFor(false, () => undefined, true)).toEqual({ budgetMs: LONG_BUDGET_MS, hedgeMs: LONG_HEDGE_MS, maxTokens: LONG_MAX_TOKENS })
    expect(TYPED_BUDGET_MS).toBeGreaterThan(BUDGET_MS)
    expect(LONG_BUDGET_MS).toBeGreaterThan(TYPED_BUDGET_MS)
    expect(LONG_HEDGE_MS).toBeGreaterThan(HEDGE_MS)
    expect(limitsFor(true, () => undefined)).toEqual({ budgetMs: undefined })
    expect(limitsFor(true, () => undefined, true)).toEqual({ budgetMs: undefined }) // said aloud: always short
    const over = (v: string) => (k: string) => (k === 'ORA_BUDGET_MS' ? v : undefined)
    expect(limitsFor(true, over('9000')).budgetMs).toBe(9_000)
    expect(limitsFor(false, over('9000')).budgetMs).toBe(TYPED_BUDGET_MS) // an override cannot shorten it
    expect(limitsFor(false, over('9000'), true).budgetMs).toBe(LONG_BUDGET_MS)
    expect(limitsFor(false, over('40000')).budgetMs).toBe(40_000)
  })

  it('writes a draft in the person\u2019s voice for them to send, and sends it to nobody', () => {
    expect(prompt).not.toMatch(/never write messages as if you were them/)
    expect(prompt).toMatch(/write it as a draft in their own voice for them to send themselves/)
    expect(prompt).toMatch(/you cannot send anything/)
    expect(prompt).toMatch(/never claim to be the user|you never claim to be the user/)
  })

  it('answers a request for a plan, a list or ideas in text, and changes the app only when asked to put it there', () => {
    expect(prompt).toMatch(/If they ask you to plan their day or week, or to add, schedule, put or set something in Taskflo, do it with the tool at once/)
    expect(prompt).toMatch(/If they only ask for ideas, a list or a plan to think about, and do not say to put it in Taskflo, write it out as text/)
  })

  it('leaves characters that belong to code or maths alone, and lets a short request be short', () => {
    expect(prompt).toMatch(/characters that belong to the code or the maths itself stay exactly as they are/)
    expect(prompt).toMatch(/if they ask for it short \("in one line"\), keep it short/)
    expect(prompt).toMatch(/Their length preference at the end applies to everything else/)
  })

  it('says a reply that stopped at its limit was cut off, from each provider\u2019s own signal', async () => {
    const note = /\(That was cut off\. Say continue and I will go on\.\)$/
    script = [reply({ candidates: [{ content: { parts: [{ text: 'Chapter one is long and' }] }, finishReason: 'MAX_TOKENS' }] })]
    expect((await converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: stand })).reply).toMatch(note)
    script = [reply({ choices: [{ message: { content: 'Chapter one is long and' }, finish_reason: 'length' }] })]
    expect((await converse({ providers: [provider('openai')], system: 's', history, runTool: run, fetchImpl: stand })).reply).toMatch(note)
    script = [reply({ content: [{ type: 'text', text: 'Chapter one is long and' }], stop_reason: 'max_tokens' })]
    expect((await converse({ providers: [provider('anthropic')], system: 's', history, runTool: run, fetchImpl: stand })).reply).toMatch(note)
    // A reply that finished says nothing of the kind.
    script = [reply({ candidates: [{ content: { parts: [{ text: 'All of it.' }] }, finishReason: 'STOP' }] })]
    expect((await converse({ providers: [provider('gemini')], system: 's', history, runTool: run, fetchImpl: stand })).reply).toBe('All of it.')
  })
})

describe('keeping and dropping notes about the person', () => {
  it('counts the two tools as recorded, so a turn that only learned ends after one call, and says what was kept', async () => {
    expect(isRecorded('Remembering for the user: "Prefers mornings".')).toBe(true)
    expect(isRecorded('Forgetting for the user: "Prefers mornings".')).toBe(true)
    expect(isRecorded('Error: nothing was kept. too short')).toBe(false)
    script = [reply({ candidates: [{ content: { parts: [{ functionCall: { name: 'remember', args: { facts: ['Prefers mornings'] }, id: 'r1' } }] } }] })]
    const out = await converse({ providers: [provider('gemini')], system: 's', history, tools: [...TOOLS, ...MEMORY_TOOLS], runTool: async () => 'Remembering for the user: "Prefers mornings".', fetchImpl: stand })
    expect(out.reply).toBe("I'll remember that: Prefers mornings.")
    expect(sent).toHaveLength(1)
  })

  it('writes what was dropped in a few words when the model wrote none', () => {
    expect(recordedReply(['Remembering for the user: "Prefers mornings"; "Runs on Tuesdays". Not kept: "x" (too short).'])).toBe("I'll remember that: Prefers mornings; Runs on Tuesdays.")
    expect(recordedReply(['Forgetting for the user: "Prefers mornings".'])).toBe("I've forgotten: Prefers mornings.")
  })

  it('does not take a refused note for a kept one', () => {
    expect(isRecorded('Error: learning is switched off in the user\'s settings')).toBe(false)
  })

  it('offers exactly the tools it is given, and the usual ones when it is given none', async () => {
    const asked = async (tools?: typeof TOOLS) => {
      sent = []
      script = [reply({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] })]
      await converse({ providers: [provider('gemini')], system: 's', history, ...(tools ? { tools } : {}), runTool: run, fetchImpl: stand })
      return sent[0]!.body.tools[0].functionDeclarations.map((t: any) => t.name as string)
    }
    expect(await asked([...TOOLS, ...MEMORY_TOOLS])).toEqual(expect.arrayContaining(['remember', 'forget', 'propose_create_tasks']))
    const usual = await asked()
    expect(usual).toContain('propose_create_tasks')
    expect(usual).not.toContain('remember')
    expect(TOOLS.map((t) => t.name)).not.toContain('remember')
    expect(await asked([TOOLS[0]!])).toEqual([TOOLS[0]!.name])
  })

  it('does not let the model say it will remember something it never kept', async () => {
    const say = (text: string) => reply({ choices: [{ message: { content: text } }] })
    script = [say("I'll remember that."), say("Sure, I'll remember that.")]
    const out = await converse({ providers: [provider('openai')], system: 's', history, runTool: async () => 'Remembering for the user: "x".', fetchImpl: stand })
    expect(out.reply).toMatch(/nothing has been changed/)
    expect(sent).toHaveLength(2)
    sent = []
    script = [reply({ choices: [{ message: { content: "Noted, I'll remember that.", tool_calls: [{ id: 'm', type: 'function', function: { name: 'remember', arguments: '{"facts":["Prefers mornings"]}' } }] } }] })]
    const kept = await converse({ providers: [provider('openai')], system: 's', history, tools: [...TOOLS, ...MEMORY_TOOLS], runTool: async () => 'Remembering for the user: "Prefers mornings".', fetchImpl: stand })
    expect(kept.reply).toBe("Noted, I'll remember that.")
    expect(sent).toHaveLength(1)
  })

  it('knows the new ways of claiming it kept something, and still not a plain question or a promise to add', () => {
    for (const said of ["I've remembered that.", "I've noted that.", "I'll remember that.", 'I will make a note of that.', 'I saved it.']) expect(claimsDone(said), said).toBe(true)
    for (const said of ['Do you want me to remember it?', 'I will add it now.', 'You have completed three tasks.', 'It is noted in your schedule.']) expect(claimsDone(said), said).toBe(false)
  })
})

describe('what the model is told to do for speed', () => {
  const prompt = SYSTEM('2026-12-18T12:00:00Z', 'UTC', '09:00', '17:00', [], 'SNAPSHOT')

  it('is asked to write its reply in the same response as its tool call, so there is no second trip', () => {
    expect(prompt).toMatch(/very same response as the tool call/)
  })

  it('is told the schedule it has already covers two weeks, so planning does not begin with a read', () => {
    expect(prompt).toMatch(/do not call list_schedule for those dates/)
    expect(prompt).not.toMatch(/check list_schedule first/)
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
    expect(pickProviders(env({ GEMINI_API_KEY: 'g' })).usable[0]!.model).toBe('gemini-3.5-flash-lite') // a named model, not the "-latest" alias that moves
    expect(pickProviders(env({ GEMINI_API_KEY: 'g' })).usable.map((p) => p.model)).toEqual(['gemini-3.5-flash-lite']) // one entry: the others are asked alongside it, not after it
    expect(pickProviders(env({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gemini-x' })).usable.map((p) => p.model)).toEqual(['gemini-x']) // a model set on the server is the only one tried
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
    expect([...new Set(r.usable.map((p) => p.name))]).toEqual(['gemini'])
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
