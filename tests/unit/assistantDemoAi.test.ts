import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withDemoModel } from '../../src/services/assistantDemoAi'
import { ServiceError } from '../../src/services/types'
import type { AssistantService } from '../../src/services/types'
import type { AiAction, Snapshot } from '../../src/types'

/**
 * Demo mode with a model: what the page sends to the local endpoint, what it does with the answer, and that it falls back to the
 * basic helper (and says so) when there is no key or no such server.
 */

const snap = {
  lists: [{ id: 'L1', name: 'Home', created_at: '' }],
  tasks: [{ id: 'T1', list_id: 'L1', text: 'Buy milk', is_completed: false, completed_at: null, due_at: null, priority: null, created_at: '' }],
  schedule: [], reminders: [],
  settings: { display_name: 'A', browser_notifications: false, day_start: '08:30', day_end: '17:30', ora: { style: 'concise' } },
  actions: [],
} as unknown as Snapshot
const history = [{ id: '1', role: 'user' as const, content: 'hello' }]

const basicReply = { reply: 'basic says hi', proposals: [] as AiAction[] }
const basic = (): AssistantService => ({
  kind: 'basic', describe: 'basic',
  send: vi.fn(async () => basicReply),
  apply: vi.fn(async (id: string) => ({ id, status: 'applied' }) as unknown as AiAction),
  reject: vi.fn(async (id: string) => ({ id, status: 'rejected' }) as unknown as AiAction),
  markUndone: vi.fn(async () => [] as AiAction[]),
})

const jsonRes = (status: number, body: unknown, type = 'application/json') =>
  ({ ok: status < 400, status, headers: { get: () => type }, json: async () => body }) as unknown as Response

let calls: Array<{ url: string; init?: { method?: string; body?: string } }> = []
let answers: Record<string, () => Response | Promise<Response>> = {}
const fetchImpl = (async (url: string, init?: { method?: string; body?: string }) => {
  calls.push({ url, init })
  const a = answers[url]
  if (!a) throw new TypeError('Failed to fetch')
  return a()
}) as unknown as typeof fetch

const proposal = { id: 'A1', kind: 'create_tasks', summary: 'Add 1 task', payload: { tasks: [] }, status: 'proposed', error: null, created_at: '' } as AiAction

beforeEach(() => { calls = []; answers = {} })

describe('finding out what answers', () => {
  it('is the basic helper when there is no such server, or it is not set up', async () => {
    const a = withDemoModel(basic(), { add: vi.fn() }, fetchImpl)
    expect(await a.detect!()).toBe('basic') // the request itself fails
    answers['/api/ora/status'] = () => jsonRes(200, { configured: false })
    expect(await a.detect!()).toBe('basic')
    answers['/api/ora/status'] = () => jsonRes(200, '<!doctype html>', 'text/html') // a static host answering every path with the page
    expect(await a.detect!()).toBe('basic')
    expect(a.kind).toBe('basic')
  })

  it('is the model when the server on this computer has a key, and says what it does', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true, providers: ['gemini'] })
    const a = withDemoModel(basic(), { add: vi.fn() }, fetchImpl)
    expect(await a.detect!()).toBe('ai')
    expect(a.kind).toBe('ai')
    expect(a.describe).toMatch(/undo them for 30 seconds/)
  })
})

describe('sending a message', () => {
  it('uses the basic helper, without sending anything anywhere, when there is no model', async () => {
    const b = basic()
    const a = withDemoModel(b, { add: vi.fn() }, fetchImpl)
    expect(await a.send(history, snap)).toBe(basicReply)
    expect(calls.map((c) => c.url)).toEqual(['/api/ora/status'])
    expect(b.send).toHaveBeenCalled()
  })

  it('sends the conversation with a copy of the person’s own data, and who they are only by first name', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true })
    answers['/api/ora/chat'] = () => jsonRes(200, { reply: 'Hi.', proposals: [] })
    const a = withDemoModel(basic(), { add: vi.fn() }, fetchImpl)
    await a.send(history, snap)
    const chat = calls.find((c) => c.url === '/api/ora/chat')!
    expect(chat.init?.method).toBe('POST')
    const body = JSON.parse(chat.init!.body!)
    expect(body.messages).toEqual([{ role: 'user', content: 'hello' }])
    expect(body.snapshot.tasks[0].text).toBe('Buy milk')
    expect(body.ora).toEqual({ style: 'concise' })
    expect(body).toMatchObject({ day_start: '08:30', day_end: '17:30' })
    expect(typeof body.tz).toBe('string')
    expect(Object.keys(body).sort()).toEqual(['day_end', 'day_start', 'messages', 'name', 'now', 'ora', 'snapshot', 'tz'])
    expect(body.name).toBe('A')
    expect(JSON.stringify(body)).not.toContain('display_name')
  })

  it('records what the model asks to change in the same log as any other change, for the chat to make', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true })
    answers['/api/ora/chat'] = () => jsonRes(200, { reply: "I've proposed it.", proposals: [proposal] })
    const store = { add: vi.fn() }
    const out = await withDemoModel(basic(), store, fetchImpl).send(history, snap)
    expect(out).toEqual({ reply: "I've proposed it.", proposals: [proposal], ui: [] })
    expect(store.add).toHaveBeenCalledWith(proposal)
  })

  it('shows what went wrong rather than quietly using the basic helper, so a real failure is not hidden', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true })
    answers['/api/ora/chat'] = () => jsonRes(502, { error: 'The AI model could not answer right now' })
    const b = basic()
    const err = await withDemoModel(b, { add: vi.fn() }, fetchImpl).send(history, snap).catch((e) => e)
    expect(err).toBeInstanceOf(ServiceError)
    expect(err.message).toBe('The AI model could not answer right now')
    expect(b.send).not.toHaveBeenCalled()
  })

  it('says it could not be reached when the request itself fails', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true })
    const err = await withDemoModel(basic(), { add: vi.fn() }, fetchImpl).send(history, snap).catch((e) => e)
    expect(err.message).toMatch(/could not be reached/)
  })

  it('goes back to the basic helper if the server says the key is gone', async () => {
    answers['/api/ora/status'] = () => jsonRes(200, { configured: true })
    answers['/api/ora/chat'] = () => jsonRes(503, { error: 'not set up', code: 'not_configured' })
    const b = basic()
    const a = withDemoModel(b, { add: vi.fn() }, fetchImpl)
    expect(await a.send(history, snap)).toBe(basicReply)
    expect(a.kind).toBe('basic')
  })
})

describe('approving', () => {
  it('goes through the basic helper’s own apply and reject, so a change is made by the normal data service', async () => {
    const b = basic()
    const a = withDemoModel(b, { add: vi.fn() }, fetchImpl)
    await a.apply('A1', snap)
    await a.reject('A2')
    expect(b.apply).toHaveBeenCalledWith('A1', snap)
    expect(b.reject).toHaveBeenCalledWith('A2')
  })
})
