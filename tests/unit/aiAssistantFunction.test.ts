import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Runs the real `ai-assistant` Edge Function code (not a copy) against an in-memory stand-in for the database calls it makes, and a
 * scripted stand-in for the model. It shows what the server does with the user's own saved ORA settings: refuses, asks, or applies by
 * itself. What it cannot show is Postgres itself, RLS, or the live model; those need a deployed project.
 */

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
let readFails = false // makes the read of the user's ORA settings fail, as if the column did not exist
let insertFails = false // makes writes to the tasks table fail

class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private filters: Array<(r: Row) => boolean> = []
  private patch: Row = {}
  private rows: Row[] = []
  private returning = false
  private mode: 'many' | 'single' | 'maybe' = 'many'
  constructor(private table: string, private cols?: string) {}
  select(_cols?: string) { this.returning = true; return this }
  insert(rows: Row | Row[]) { this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this }
  update(patch: Row) { this.op = 'update'; this.patch = patch; return this }
  delete() { this.op = 'delete'; return this }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this }
  lte() { return this }
  gte() { return this }
  order() { return this }
  limit() { return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  private run(): { data: unknown; error: unknown } {
    const t = (tables[this.table] ??= [])
    if (this.table === 'user_settings' && this.cols === 'ora_settings' && readFails) return { data: null, error: { message: 'column does not exist' } }
    if (this.table === 'tasks' && this.op !== 'select' && insertFails) return { data: null, error: { message: 'denied' } }
    let hit: Row[]
    if (this.op === 'insert') {
      hit = this.rows.map((r) => ({ id: crypto.randomUUID(), status: 'proposed', resolved_at: null, error: null, created_at: new Date().toISOString(), ...r }))
      t.push(...hit)
    } else {
      hit = t.filter((r) => this.filters.every((f) => f(r)))
      if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.patch))
      if (this.op === 'delete') tables[this.table] = t.filter((r) => !hit.includes(r))
    }
    const data = this.returning || this.op === 'select' ? hit.map((r) => ({ ...r })) : null
    if (this.mode === 'single') return data && data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: 'expected one row' } }
    if (this.mode === 'maybe') return { data: data?.[0] ?? null, error: null }
    return { data, error: null }
  }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad)
  }
}

vi.mock('https://esm.sh/@supabase/supabase-js@2.45.4', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (t: string) => ({
      select: (cols?: string) => new Query(t, cols).select(cols),
      insert: (r: Row | Row[]) => new Query(t).insert(r),
      update: (p: Row) => new Query(t).update(p),
      delete: () => new Query(t).delete(),
    }),
  }),
}))

let handler: (req: Request) => Promise<Response>
const modelCalls: Array<{ system: string; messages: Array<{ role: string; content: unknown }> }> = []
let script: Array<Record<string, unknown>> = []

beforeAll(async () => {
  const env: Record<string, string> = { SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'anon', ANTHROPIC_API_KEY: 'test-key' }
  ;(globalThis as unknown as { Deno: unknown }).Deno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => { handler = h },
  }
  const path = '../../supabase/functions/ai-assistant/index'
  await import(/* @vite-ignore */ path)
})

const call = async (body: Record<string, unknown>) => {
  const res = await handler(new Request('http://fn', { method: 'POST', headers: { Authorization: 'Bearer x' }, body: JSON.stringify(body) }))
  return { status: res.status, body: (await res.json()) as Record<string, any> }
}

const setOra = (ora: Record<string, unknown> | null) => { tables.user_settings = ora ? [{ user_id: 'u1', ora_settings: ora }] : [] }
const modelProposes = (name: string, input: Record<string, unknown>) => {
  script = [
    { content: [{ type: 'tool_use', id: 't1', name, input }], stop_reason: 'tool_use' },
    { content: [{ type: 'text', text: "I've proposed it." }], stop_reason: 'end_turn' },
  ]
}
const addTask = (id: string, text = 'Old task') => tables.tasks.push({ id, list_id: 'L1', text, is_completed: false })
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const ask = (extra: Record<string, unknown> = {}) => call({ op: 'chat', messages: [{ role: 'user', content: 'add milk' }], now: '2026-01-01T10:00:00Z', tz: 'UTC', ...extra })

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k]
  tables.lists = [{ id: ID(9), name: 'Inbox', created_at: '2026-01-01' }]
  tables.tasks = []
  tables.reminders = []
  tables.ai_actions = []
  setOra(null)
  readFails = false
  insertFails = false
  modelCalls.length = 0
  script = []
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const b = JSON.parse(init.body)
    modelCalls.push({ system: b.system, messages: JSON.parse(JSON.stringify(b.messages)) })
    const next = script.shift()
    return { ok: Boolean(next), json: async () => next ?? {} }
  })
})

describe('chat', () => {
  it('records a proposal and changes nothing at the default level', async () => {
    modelProposes('propose_create_tasks', { tasks: [{ text: 'Buy milk' }] })
    const r = await ask()
    expect(r.status).toBe(200)
    expect(r.body.proposals).toHaveLength(1)
    expect(r.body.proposals[0].status).toBe('proposed')
    expect(tables.tasks).toHaveLength(0)
  })

  it('does not ask the model at all while paused', async () => {
    setOra({ paused: true, level: 3 })
    const r = await ask()
    expect(r.body.reply).toMatch(/paused/i)
    expect(r.body.proposals).toEqual([])
    expect(modelCalls).toHaveLength(0)
  })

  it('applies by itself, at Level 3, only what the rules say to, and says so in the proposal it returns', async () => {
    setOra({ level: 3 }) // default rules: adding tasks is automatic
    modelProposes('propose_create_tasks', { tasks: [{ text: 'Buy milk' }] })
    const r = await ask()
    expect(r.body.proposals[0].status).toBe('applied')
    expect(tables.tasks.map((t) => t.text)).toEqual(['Buy milk'])
    expect(tables.ai_actions[0]!.status).toBe('applied')
  })

  it('still asks, at Level 3, for a kind whose rule says ask', async () => {
    setOra({ level: 3 })
    addTask(ID(1))
    modelProposes('propose_complete_task', { task_id: ID(1) })
    const r = await ask()
    expect(r.body.proposals[0].status).toBe('proposed')
    expect(tables.tasks[0]!.is_completed).toBe(false)
  })

  it('never applies a deletion by itself, even if the stored rules were edited by hand to say so', async () => {
    setOra({ level: 3, rules: { delete_task: 'auto', create_tasks: 'auto', update_task: 'auto' } })
    addTask(ID(1))
    modelProposes('propose_delete_task', { task_id: ID(1) })
    const r = await ask()
    expect(r.body.proposals[0].status).toBe('proposed')
    expect(tables.tasks).toHaveLength(1)
  })

  it('applies nothing by itself at Level 2 or Level 1, whatever the rules say', async () => {
    for (const level of [1, 2]) {
      tables.ai_actions = []
      tables.tasks = []
      setOra({ level, rules: { create_tasks: 'auto' } })
      modelProposes('propose_create_tasks', { tasks: [{ text: 'Buy milk' }] })
      const r = await ask()
      expect(r.body.proposals[0].status).toBe('proposed')
      expect(tables.tasks).toHaveLength(0)
    }
  })

  it('reports a failed automatic change as failed, with the reason, and saves nothing', async () => {
    setOra({ level: 3 })
    insertFails = true
    modelProposes('propose_create_tasks', { tasks: [{ text: 'Buy milk' }] })
    const r = await ask()
    expect(r.body.proposals[0].status).toBe('failed')
    expect(r.body.proposals[0].error).toMatch(/did not confirm/i)
  })

  it('ignores settings sent in the request: only the saved ones count', async () => {
    setOra({ paused: true })
    const r = await ask({ ora: { paused: false, level: 3 }, level: 3, paused: false })
    expect(r.body.reply).toMatch(/paused/i)
    expect(modelCalls).toHaveLength(0)
  })

  it('shows the model only the latest 20 messages, and adds the tone notes and the ask-when-unclear note without any permissions', async () => {
    setOra({ style: 'concise', length: 'short', vocabulary: ['Okonkwo'], replyLanguage: 'fr' })
    modelProposes('propose_create_tasks', { tasks: [{ text: 'x' }] })
    // 25 turns, ending on a user message. Whatever an old save said about memory, the cap is the same.
    const turns = Array.from({ length: 25 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `m${i}` }))
    await call({ op: 'chat', messages: turns, now: '2026-01-01T10:00:00Z', tz: 'UTC' })
    const first = modelCalls[0]!
    expect(first.messages).toHaveLength(20)
    expect(first.messages.at(-1)).toEqual({ role: 'user', content: 'm24' })
    expect(first.messages[0]).toEqual({ role: 'assistant', content: 'm5' })
    expect(first.system).toMatch(/ask one short question/i)
    expect(first.system).toMatch(/brief/i)
    expect(first.system).toMatch(/French/)
    expect(first.system).toContain('Okonkwo')
    expect(first.system).not.toMatch(/level|autonom|apply by itself/i)
  })

  it('stops, and does nothing, when the settings cannot be read', async () => {
    readFails = true
    const r = await ask()
    expect(r.status).toBe(500)
    expect(modelCalls).toHaveLength(0)
  })
})

describe('apply and reject', () => {
  const propose = async (kind = 'create_tasks', payload: Row = { tasks: [{ list_id: ID(9), text: 'Buy milk' }] }, summary = 'Add 1 task') => {
    const id = crypto.randomUUID()
    tables.ai_actions.push({ id, kind, summary, payload, status: 'proposed', resolved_at: null, error: null, created_at: new Date().toISOString() })
    return id
  }

  it('saves an approved change once, and refuses a second approval', async () => {
    const id = await propose()
    const a = await call({ op: 'apply', action_id: id })
    expect(a.status).toBe(200)
    expect(a.body.action.status).toBe('applied')
    const again = await call({ op: 'apply', action_id: id })
    expect(again.status).toBe(409)
    expect(tables.tasks).toHaveLength(1)
  })

  it('saves it once when two approvals arrive at the same moment', async () => {
    const id = await propose()
    const [x, y] = await Promise.all([call({ op: 'apply', action_id: id }), call({ op: 'apply', action_id: id })])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    expect(tables.tasks).toHaveLength(1)
  })

  it('uses the details stored with the proposal, not anything in the request', async () => {
    const id = await propose()
    await call({ op: 'apply', action_id: id, payload: { tasks: [{ text: 'Hacked' }] }, kind: 'delete_task' })
    expect(tables.tasks.map((t) => t.text)).toEqual(['Buy milk'])
  })

  it('refuses at Suggest only, and leaves the proposal waiting; dismissing still works', async () => {
    setOra({ level: 1 })
    const id = await propose()
    const a = await call({ op: 'apply', action_id: id })
    expect(a.status).toBe(403)
    expect(a.body.error).toMatch(/suggest only/i)
    expect(tables.tasks).toHaveLength(0)
    expect(tables.ai_actions[0]!.status).toBe('proposed')
    const r = await call({ op: 'reject', action_id: id })
    expect(r.status).toBe(200)
    expect(r.body.action.status).toBe('rejected')
  })

  it('refuses while paused, even something that was proposed before, and still lets it be dismissed', async () => {
    const id = await propose()
    setOra({ paused: true })
    expect((await call({ op: 'apply', action_id: id })).status).toBe(403)
    expect(tables.tasks).toHaveLength(0)
    expect((await call({ op: 'reject', action_id: id })).status).toBe(200)
  })

  it('accepts an approval however long the proposal waited: approvals do not expire, whatever an older save said', async () => {
    setOra({ approvalExpiryMin: 60 })
    const id = await propose()
    tables.ai_actions[0]!.created_at = new Date(Date.now() - 30 * 86_400_000).toISOString()
    expect((await call({ op: 'apply', action_id: id })).status).toBe(200)
    expect(tables.tasks).toHaveLength(1)
  })

  it('still lets a person approve a deletion, because they are the ones approving', async () => {
    addTask(ID(1))
    const id = await propose('delete_task', { task_id: ID(1) }, 'Delete “Old task”')
    expect((await call({ op: 'apply', action_id: id })).status).toBe(200)
    expect(tables.tasks).toHaveLength(0)
  })

  it('marks a change failed, saves nothing, and says why, when the database does not confirm it', async () => {
    insertFails = true
    const id = await propose()
    const a = await call({ op: 'apply', action_id: id })
    expect(a.status).toBe(422)
    expect(a.body.action.status).toBe('failed')
    expect(tables.tasks).toHaveLength(0)
  })

  it('rejects a bad id', async () => {
    expect((await call({ op: 'apply', action_id: 'nope' })).status).toBe(400)
  })
})

describe('ping', () => {
  it('says the service is up and whether it has its key, without calling the model', async () => {
    const r = await call({ op: 'ping' })
    expect(r.body).toMatchObject({ ok: true, configured: true })
    expect(String(r.body.model)).toMatch(/claude/)
    expect(modelCalls).toHaveLength(0)
  })
})
