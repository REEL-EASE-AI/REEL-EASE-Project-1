import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Runs the real `send-reminders` Edge Function code (not a copy) against an in-memory stand-in for the database calls it makes and a
 * stand-in for the email service. It shows who is emailed, what, and how often. What it cannot show is a real Postgres, a real
 * schedule, or a real email service: those need a deployed project.
 */

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const SERVICE = 'service-key-secret'

class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: 'select' | 'update' = 'select'
  private filters: Array<(r: Row) => boolean> = []
  private patch: Row = {}
  private mode: 'many' | 'maybe' = 'many'
  private max = Infinity
  constructor(private table: string) {}
  select() { return this }
  update(patch: Row) { this.op = 'update'; this.patch = patch; return this }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this }
  lte(c: string, v: string) { this.filters.push((r) => String(r[c]) <= v); return this }
  gte(c: string, v: string) { this.filters.push((r) => String(r[c]) >= v); return this }
  limit(n: number) { this.max = n; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  private run() {
    const hit = (tables[this.table] ??= []).filter((r) => this.filters.every((f) => f(r))).slice(0, this.max)
    if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.patch))
    const data = hit.map((r) => ({ ...r }))
    return this.mode === 'maybe' ? { data: data[0] ?? null, error: null } : { data, error: null }
  }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad)
  }
}

const emails: Record<string, string> = { u1: 'ada@example.com', u2: 'bola@example.com', u3: 'chi@example.com' }
const signedIn = new Set(['person-token'])

vi.mock('https://esm.sh/@supabase/supabase-js@2.45.4', () => ({
  createClient: (_url: string, key: string, opts?: { global?: { headers?: { Authorization?: string } } }) => {
    if (key === SERVICE) {
      return {
        from: (t: string) => ({ select: () => new Query(t).select(), update: (p: Row) => new Query(t).update(p) }),
        auth: { admin: { getUserById: async (id: string) => ({ data: { user: emails[id] ? { email: emails[id] } : null } }) } },
      }
    }
    const token = (opts?.global?.headers?.Authorization ?? '').replace('Bearer ', '')
    return { auth: { getUser: async () => (signedIn.has(token) ? { data: { user: { id: 'u1' } }, error: null } : { data: { user: null }, error: { message: 'bad' } }) } }
  },
}))

let handler: (req: Request) => Promise<Response>
const env: Record<string, string | undefined> = {}
const mail = vi.fn()
let providerOk = true

beforeAll(async () => {
  ;(globalThis as unknown as { Deno: unknown }).Deno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => { handler = h },
  }
  const path = '../../supabase/functions/send-reminders/index'
  await import(/* @vite-ignore */ path)
})

beforeEach(() => {
  Object.assign(env, {
    SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: SERVICE,
    EMAIL_API_KEY: 'email-key', EMAIL_FROM: 'TaskFlow <reminders@example.com>', APP_URL: 'https://app.example.com', EMAIL_API_URL: undefined,
  })
  for (const k of Object.keys(tables)) delete tables[k]
  mail.mockClear()
  providerOk = true
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: string; headers: Record<string, string> }) => {
    mail({ url, headers: init.headers, body: JSON.parse(init.body) })
    return { ok: providerOk }
  }))
})
afterEach(() => vi.unstubAllGlobals())

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const reminder = (over: Row = {}): Row => ({ id: crypto.randomUUID(), user_id: 'u1', title: 'Call Sandra', remind_at: ago(5), status: 'pending', emailed_at: null, ...over })
const person = (id: string, preferences: Row | null) => ({ user_id: id, preferences })
const post = async (body: Record<string, unknown>, token?: string) => {
  const res = await handler(new Request('http://fn', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }))
  return { status: res.status, body: (await res.json()) as Record<string, any> }
}
const run = () => post({ op: 'run' }, SERVICE)
const emailedAt = (id: unknown) => tables.reminders!.find((r) => r.id === id)!.emailed_at

describe('is email set up?', () => {
  it('tells a signed-in person yes, once the email service key and sender are set', async () => {
    expect(await post({ op: 'status' }, 'person-token')).toEqual({ status: 200, body: { configured: true } })
  })

  it('tells them no, without sending anything, while either is missing', async () => {
    env.EMAIL_API_KEY = undefined
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: false })
    env.EMAIL_API_KEY = 'email-key'; env.EMAIL_FROM = undefined
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: false })
    expect(mail).not.toHaveBeenCalled()
  })

  it('does not tell anyone who is not signed in', async () => {
    expect((await post({ op: 'status' }, 'nobody')).status).toBe(401)
    expect((await post({ op: 'status' })).status).toBe(401)
  })
})

describe('who may make it send', () => {
  it('only the schedule, with the service key: a signed-in person cannot, nor can anyone else', async () => {
    tables.reminders = [reminder()]; tables.user_settings = [person('u1', { emailNotify: true })]
    for (const token of ['person-token', 'nobody', 'service-key-secreX', '', undefined]) {
      expect((await post({ op: 'run' }, token)).status).toBe(403)
    }
    expect(mail).not.toHaveBeenCalled()
    expect(emailedAt(tables.reminders[0]!.id)).toBeNull()
  })

  it('refuses, and sends nothing, when the email service is not set up', async () => {
    env.EMAIL_API_KEY = undefined
    tables.reminders = [reminder()]; tables.user_settings = [person('u1', { emailNotify: true })]
    expect((await run()).status).toBe(503)
    expect(mail).not.toHaveBeenCalled()
  })

  it('does not know an operation it was not given, or a request that is not a POST', async () => {
    expect((await post({ op: 'format-the-disk' }, SERVICE)).status).toBe(400)
    expect((await handler(new Request('http://fn', { method: 'GET' }))).status).toBe(405)
  })
})

describe('what is sent, to whom', () => {
  it('emails a due reminder to its own person, at their own address, with the email service key', async () => {
    const r = reminder({ title: 'Call Sandra' })
    tables.reminders = [r]; tables.user_settings = [person('u1', { emailNotify: true })]
    expect((await run()).body).toEqual({ sent: 1, failed: 0 })
    expect(mail).toHaveBeenCalledTimes(1)
    const [sentMail] = mail.mock.calls[0]!
    expect(sentMail.url).toBe('https://api.resend.com/emails')
    expect(sentMail.headers.Authorization).toBe('Bearer email-key')
    expect(sentMail.body).toMatchObject({ from: 'TaskFlow <reminders@example.com>', to: ['ada@example.com'], subject: 'Reminder: Call Sandra' })
    expect(sentMail.body.text).toContain('Reminder: Call Sandra')
    expect(sentMail.body.text).toContain('Open Taskflo: https://app.example.com')
    expect(emailedAt(r.id)).not.toBeNull()
  })

  it('sends each reminder once: a second run, or two at the same moment, sends nothing more', async () => {
    tables.reminders = [reminder(), reminder({ title: 'Second' })]; tables.user_settings = [person('u1', { emailNotify: true })]
    await Promise.all([run(), run()])
    expect(mail).toHaveBeenCalledTimes(2) // one email per reminder, not one per run
    expect((await run()).body).toEqual({ sent: 0, failed: 0 })
    expect(mail).toHaveBeenCalledTimes(2)
  })

  it('keeps people apart: each gets only their own reminders, at their own address', async () => {
    tables.reminders = [reminder({ user_id: 'u1', title: 'Ada only' }), reminder({ user_id: 'u2', title: 'Bola only' })]
    tables.user_settings = [person('u1', { emailNotify: true }), person('u2', { emailNotify: true })]
    await run()
    const sent = mail.mock.calls.map(([m]) => ({ to: m.body.to[0], subject: m.body.subject, text: m.body.text }))
    expect(sent).toHaveLength(2)
    const ada = sent.find((m) => m.to === 'ada@example.com')!
    const bola = sent.find((m) => m.to === 'bola@example.com')!
    expect(ada.text).toContain('Ada only')
    expect(ada.text).not.toContain('Bola only')
    expect(bola.text).toContain('Bola only')
    expect(bola.text).not.toContain('Ada only')
  })

  it('emails only those who asked: not those who left it off, turned reminders off, or never chose', async () => {
    tables.reminders = [
      reminder({ user_id: 'u1' }), reminder({ user_id: 'u2' }), reminder({ user_id: 'u3' }), reminder({ user_id: 'u4' }),
    ]
    tables.user_settings = [
      person('u1', { emailNotify: true }), // yes
      person('u2', { emailNotify: true, reminderNotify: false }), // reminders are off
      person('u3', { oraNotify: false }), // never asked for email
      // u4 has no settings row at all
    ]
    expect((await run()).body).toEqual({ sent: 1, failed: 0 })
    expect(mail.mock.calls.map(([m]) => m.body.to[0])).toEqual(['ada@example.com'])
    for (const r of tables.reminders.slice(1)) expect(r.emailed_at).toBeNull() // and nothing was marked for those who were skipped
  })

  it('leaves alone what is not due, is too old, was cancelled, or was already emailed', async () => {
    tables.user_settings = [person('u1', { emailNotify: true })]
    tables.reminders = [
      reminder({ title: 'later', remind_at: new Date(Date.now() + 3600_000).toISOString() }),
      reminder({ title: 'old', remind_at: ago(7 * 60) }), // more than six hours ago
      reminder({ title: 'cancelled', status: 'cancelled' }),
      reminder({ title: 'done already', emailed_at: ago(1) }),
      reminder({ title: 'shown on screen first', status: 'sent' }), // the browser's notification does not stop the email
    ]
    expect((await run()).body).toEqual({ sent: 1, failed: 0 })
    expect(mail.mock.calls[0]![0].body.subject).toBe('Reminder: shown on screen first')
  })

  it('writes the subject on one line, whatever the title holds', async () => {
    tables.reminders = [reminder({ title: 'Line one\r\nBcc: someone@evil.example\n\n  line   three' })]
    tables.user_settings = [person('u1', { emailNotify: true })]
    await run()
    const { subject } = mail.mock.calls[0]![0].body
    expect(subject).toBe('Reminder: Line one Bcc: someone@evil.example line three')
    expect(subject).not.toMatch(/[\r\n]/)
  })
})

describe('when the email service fails', () => {
  it('counts it as failed, does not claim it was sent, and tries again on the next run', async () => {
    const r = reminder()
    tables.reminders = [r]; tables.user_settings = [person('u1', { emailNotify: true })]
    providerOk = false
    expect((await run()).body).toEqual({ sent: 0, failed: 1 })
    expect(emailedAt(r.id)).toBeNull() // still waiting
    providerOk = true
    expect((await run()).body).toEqual({ sent: 1, failed: 0 })
    expect(emailedAt(r.id)).not.toBeNull()
  })

  it('also counts it as failed when the email service cannot be reached at all', async () => {
    const r = reminder()
    tables.reminders = [r]; tables.user_settings = [person('u1', { emailNotify: true })]
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    expect((await run()).body).toEqual({ sent: 0, failed: 1 })
    expect(emailedAt(r.id)).toBeNull()
  })
})
