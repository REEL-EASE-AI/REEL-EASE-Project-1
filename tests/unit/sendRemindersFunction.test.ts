import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Runs the real `send-reminders` Edge Function code (not a copy) against an in-memory stand-in for the database calls it makes, a
 * stand-in for the email service and a stand-in for the push service. It shows who is told, what, and how often. What it cannot show
 * is a real Postgres, a real schedule, a real email service or a real browser: those need a deployed project.
 */

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const SERVICE = 'service-key-secret'

class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: 'select' | 'update' | 'delete' = 'select'
  private filters: Array<(r: Row) => boolean> = []
  private patch: Row = {}
  private mode: 'many' | 'maybe' = 'many'
  private max = Infinity
  private sort: { col: string; up: boolean } | null = null
  constructor(private table: string) {}
  select() { return this }
  update(patch: Row) { this.op = 'update'; this.patch = patch; return this }
  delete() { this.op = 'delete'; return this }
  /** PostgREST's "a.is.null,b.is.null": any one of them. */
  or(expr: string) {
    const cols = expr.split(',').map((p) => p.split('.')[0]!)
    this.filters.push((r) => cols.some((c) => (r[c] ?? null) === null))
    return this
  }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); return this }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this }
  lte(c: string, v: string) { this.filters.push((r) => String(r[c]) <= v); return this }
  gte(c: string, v: string) { this.filters.push((r) => String(r[c]) >= v); return this }
  limit(n: number) { this.max = n; return this }
  order(col: string, o?: { ascending?: boolean }) { this.sort = { col, up: o?.ascending !== false }; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  private run() {
    const found = (tables[this.table] ??= []).filter((r) => this.filters.every((f) => f(r)))
    if (this.sort) { const { col, up } = this.sort; found.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (up ? 1 : -1)) }
    const hit = found.slice(0, this.max)
    if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.patch))
    if (this.op === 'delete') tables[this.table] = tables[this.table]!.filter((r) => !hit.includes(r))
    const data = hit.map((r) => ({ ...r }))
    return this.mode === 'maybe' ? { data: data[0] ?? null, error: null } : { data, error: null }
  }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad)
  }
}

const emails: Record<string, string> = { u1: 'ada@example.com', u2: 'bola@example.com', u3: 'chi@example.com', u5: 'delivered@resend.dev' }
const signedIn = new Set(['person-token'])

const push = vi.hoisted(() => ({ send: vi.fn(), setVapid: vi.fn() }))
vi.mock('npm:web-push@3.6.7', () => ({ default: { setVapidDetails: push.setVapid, sendNotification: push.send } }))

vi.mock('https://esm.sh/@supabase/supabase-js@2.45.4', () => ({
  createClient: (_url: string, key: string, opts?: { global?: { headers?: { Authorization?: string } } }) => {
    if (key === SERVICE) {
      return {
        from: (t: string) => ({ select: () => new Query(t).select(), update: (p: Row) => new Query(t).update(p), delete: () => new Query(t).delete() }),
        auth: { admin: { getUserById: async (id: string) => ({ data: { user: emails[id] ? { email: emails[id] } : null } }) } },
      }
    }
    const token = (opts?.global?.headers?.Authorization ?? '').replace('Bearer ', '')
    return { auth: { getUser: async () => (signedIn.has(token) ? { data: { user: { id: 'u1', email: emails.u1 } }, error: null } : { data: { user: null }, error: { message: 'bad' } }) } }
  },
}))

let handler: (req: Request) => Promise<Response>
const env: Record<string, string | undefined> = {}
const mail = vi.fn()
let providerOk = true
let refusedWith = 500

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
    EMAIL_SANDBOX_TO: undefined, FEEDBACK_TO: undefined, FEEDBACK_EMAIL_API_KEY: undefined, FEEDBACK_EMAIL_FROM: undefined, FEEDBACK_EMAIL_API_URL: undefined, VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_SUBJECT: undefined,
  })
  push.send.mockReset().mockResolvedValue({ statusCode: 201 })
  push.setVapid.mockClear()
  for (const k of Object.keys(tables)) delete tables[k]
  mail.mockClear()
  providerOk = true
  refusedWith = 500
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: string; headers: Record<string, string> }) => {
    mail({ url, headers: init.headers, body: JSON.parse(init.body) })
    return { ok: providerOk, status: providerOk ? 200 : refusedWith }
  }))
})
afterEach(() => vi.unstubAllGlobals())

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const reminder = (over: Row = {}): Row => ({ id: crypto.randomUUID(), user_id: 'u1', title: 'Call Sandra', remind_at: ago(5), status: 'pending', emailed_at: null, pushed_at: null, ...over })
const person = (id: string, preferences: Row | null, browser = false) => ({ user_id: id, preferences, browser_notifications: browser })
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

describe('email that is refused for good is not tried every minute', () => {
  it('leaves a reminder the email service refused (a bad address, a sender that is not allowed) claimed, and tries one it could not reach again', async () => {
    const refused = reminder({ title: 'refused' })
    tables.reminders = [refused]; tables.user_settings = [person('u1', { emailNotify: true })]
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403 })))
    expect((await run()).body).toEqual({ sent: 0, failed: 1 })
    expect(emailedAt(refused.id)).not.toBeNull() // not offered again
    for (const status of [429, 500, 503]) {
      const r = reminder({ title: `busy ${status}` })
      tables.reminders = [r]
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status })))
      await run()
      expect(emailedAt(r.id)).toBeNull() // asked again next minute
    }
  })
})

describe('email with the email service\'s shared test sender', () => {
  beforeEach(() => { env.EMAIL_FROM = 'Taskflo <onboarding@resend.dev>' })

  it('says "ready" only to the one person it can reach, and to nobody while no address was named', async () => {
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: false }) // no address named: nobody is told yes
    env.EMAIL_SANDBOX_TO = 'Ada@Example.com'
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: true }) // the signed-in person is ada@example.com
    env.EMAIL_SANDBOX_TO = 'someone.else@example.com'
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: false })
  })

  it('sends only to that address (and the email service\'s own test addresses), and does not claim what it did not send', async () => {
    env.EMAIL_SANDBOX_TO = 'ada@example.com'
    tables.reminders = [reminder({ user_id: 'u1', title: 'to Ada' }), reminder({ user_id: 'u2', title: 'to Bola' }), reminder({ user_id: 'u5', title: 'to the test inbox' })]
    tables.user_settings = [person('u1', { emailNotify: true }), person('u2', { emailNotify: true }), person('u5', { emailNotify: true })]
    expect((await run()).body).toEqual({ sent: 2, failed: 0 })
    expect(mail.mock.calls.map(([m]) => m.body.to[0]).sort()).toEqual(['ada@example.com', 'delivered@resend.dev'])
    expect(tables.reminders.find((r) => r.title === 'to Bola')!.emailed_at).toBeNull() // still waiting for the day a domain is set up
  })

  it('sends to everybody once the sender is on a domain of its own', async () => {
    env.EMAIL_FROM = 'Taskflo <reminders@taskflo.example>'
    tables.reminders = [reminder({ user_id: 'u2' })]; tables.user_settings = [person('u2', { emailNotify: true })]
    expect((await post({ op: 'status' }, 'person-token')).body).toEqual({ configured: true })
    expect((await run()).body).toEqual({ sent: 1, failed: 0 })
  })
})

describe('a reminder whose task is already done', () => {
  it('is not emailed or pushed: it is cancelled, and the reminders of unfinished tasks and of no task are still sent', async () => {
    env.VAPID_PUBLIC_KEY = 'pub'; env.VAPID_PRIVATE_KEY = 'priv'
    tables.tasks = [{ id: 't-done', is_completed: true }, { id: 't-open', is_completed: false }]
    tables.push_subscriptions = [{ id: 's1', user_id: 'u1', endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' }]
    tables.user_settings = [person('u1', { emailNotify: true }, true)]
    const done = reminder({ title: 'done task', task_id: 't-done' })
    tables.reminders = [done, reminder({ title: 'open task', task_id: 't-open' }), reminder({ title: 'no task', task_id: null })]
    await run()
    expect(done.status).toBe('cancelled')
    expect(mail.mock.calls.map(([m]) => m.body.subject).sort()).toEqual(['Reminder: no task', 'Reminder: open task'])
    expect(push.send).toHaveBeenCalledTimes(2)
  })
})

describe('is a notification on this computer possible?', () => {
  it('gives a signed-in person the public key to subscribe with once the key pair is set, and null while it is not', async () => {
    expect((await post({ op: 'push' }, 'person-token')).body).toEqual({ publicKey: null })
    env.VAPID_PUBLIC_KEY = 'public-key'; env.VAPID_PRIVATE_KEY = 'private-key'
    expect((await post({ op: 'push' }, 'person-token')).body).toEqual({ publicKey: 'public-key' })
  })
  it('says no, and sends nothing, when the key pair is not a real one: not "ready", and not a failure every minute', async () => {
    env.VAPID_PUBLIC_KEY = 'not a key'; env.VAPID_PRIVATE_KEY = 'nor this'
    push.setVapid.mockImplementation(() => { throw new Error('Vapid public key must be a URL safe Base 64 encoded string') })
    expect((await post({ op: 'push' }, 'person-token')).body).toEqual({ publicKey: null })
    tables.push_subscriptions = [{ id: 's', user_id: 'u1', endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' }]
    tables.reminders = [reminder()]; tables.user_settings = [person('u1', {}, true)]
    expect((await run()).body).toEqual({ sent: 0, failed: 0 }) // the email part still runs on its own; nothing is said about notifications
    expect(push.send).not.toHaveBeenCalled()
    expect(tables.reminders[0]!.pushed_at).toBeNull()
    push.setVapid.mockReset()
  })
  it('never gives the private key, and gives nothing to anyone who is not signed in', async () => {
    env.VAPID_PUBLIC_KEY = 'public-key'; env.VAPID_PRIVATE_KEY = 'private-key'
    expect(JSON.stringify((await post({ op: 'push' }, 'person-token')).body)).not.toContain('private-key')
    expect((await post({ op: 'push' }, 'nobody')).status).toBe(401)
    expect((await post({ op: 'push' })).status).toBe(401)
  })
})

describe('notifications on a computer or phone', () => {
  const sub = (over: Row = {}): Row => ({ id: crypto.randomUUID(), user_id: 'u1', endpoint: 'https://push.example/' + Math.random(), p256dh: 'p256', auth: 'authkey', ...over })
  beforeEach(() => { env.VAPID_PUBLIC_KEY = 'pub'; env.VAPID_PRIVATE_KEY = 'priv'; env.VAPID_SUBJECT = 'mailto:help@example.com' })
  const sentTo = () => push.send.mock.calls.map(([s]) => s.endpoint)
  const pushedAt = (id: unknown) => tables.reminders!.find((r) => r.id === id)!.pushed_at

  it('sends a due reminder to each browser of the person who turned notifications on, as a short message, once', async () => {
    const a = sub(); const b = sub()
    tables.push_subscriptions = [a, b]
    const r = reminder({ title: 'Call Sandra' }); tables.reminders = [r]; tables.user_settings = [person('u1', {}, true)]
    expect((await run()).body).toEqual({ sent: 0, failed: 0, pushed: 1, pushFailed: 0 })
    expect(sentTo().sort()).toEqual([a.endpoint, b.endpoint].sort())
    const [target, payload, options] = push.send.mock.calls[0]!
    expect(target.keys).toEqual({ p256dh: 'p256', auth: 'authkey' })
    expect(JSON.parse(payload)).toEqual({ title: 'Taskflo', body: 'Call Sandra', tag: r.id, url: '/app' })
    expect(options).toMatchObject({ urgency: 'high' })
    expect(push.setVapid).toHaveBeenCalledWith('mailto:help@example.com', 'pub', 'priv')
    expect(pushedAt(r.id)).not.toBeNull()
    await run()
    await Promise.all([run(), run()])
    expect(push.send).toHaveBeenCalledTimes(2) // two browsers, once each: later runs and overlapping runs send nothing more
  })

  it('does not email someone who only asked for notifications, nor push to someone who only asked for email, and each is told by the other kind alone', async () => {
    tables.push_subscriptions = [sub({ user_id: 'u1' }), sub({ user_id: 'u2' })]
    tables.reminders = [reminder({ user_id: 'u1', title: 'only push' }), reminder({ user_id: 'u2', title: 'only email' })]
    tables.user_settings = [person('u1', {}, true), person('u2', { emailNotify: true }, false)]
    expect((await run()).body).toEqual({ sent: 1, failed: 0, pushed: 1, pushFailed: 0 })
    expect(mail.mock.calls.map(([m]) => m.body.to[0])).toEqual(['bola@example.com'])
    expect(sentTo()).toHaveLength(1)
    expect(push.send.mock.calls[0]![0].endpoint).toBe(tables.push_subscriptions[0]!.endpoint)
  })

  it('tells someone who turned on both by both, each marked on its own', async () => {
    tables.push_subscriptions = [sub()]
    const r = reminder(); tables.reminders = [r]; tables.user_settings = [person('u1', { emailNotify: true }, true)]
    expect((await run()).body).toEqual({ sent: 1, failed: 0, pushed: 1, pushFailed: 0 })
    expect(emailedAt(r.id)).not.toBeNull()
    expect(pushedAt(r.id)).not.toBeNull()
  })

  it('keeps people apart: a browser is sent only the reminders of the person it belongs to', async () => {
    const ada = sub({ user_id: 'u1' }); const bola = sub({ user_id: 'u2' })
    tables.push_subscriptions = [ada, bola]
    tables.reminders = [reminder({ user_id: 'u1', title: 'Ada only' }), reminder({ user_id: 'u2', title: 'Bola only' })]
    tables.user_settings = [person('u1', {}, true), person('u2', {}, true)]
    await run()
    for (const [target, payload] of push.send.mock.calls) {
      const body = JSON.parse(payload).body
      expect(target.endpoint === ada.endpoint ? body : '').not.toContain('Bola')
      expect(target.endpoint === bola.endpoint ? body : '').not.toContain('Ada')
    }
    expect(push.send).toHaveBeenCalledTimes(2)
  })

  it('sends nothing when notifications or task reminders are off, when no key pair is set, or when no browser has subscribed (and then claims nothing)', async () => {
    tables.push_subscriptions = [sub()]
    tables.reminders = [reminder()]
    tables.user_settings = [person('u1', {}, false)]
    await run()
    tables.user_settings = [person('u1', { reminderNotify: false }, true)]
    await run()
    expect(push.send).not.toHaveBeenCalled()
    tables.user_settings = [person('u1', {}, true)]
    env.VAPID_PRIVATE_KEY = undefined
    env.EMAIL_API_KEY = undefined
    expect((await run()).status).toBe(503) // nothing set up at all
    env.VAPID_PRIVATE_KEY = 'priv'
    tables.push_subscriptions = []
    await run()
    expect(push.send).not.toHaveBeenCalled()
    expect(pushedAt(tables.reminders[0]!.id)).toBeNull() // still waiting for a browser to subscribe
    tables.push_subscriptions = [sub()]
    await run()
    expect(push.send).toHaveBeenCalledTimes(1)
  })

  it('works with no email service set up at all, when only notifications are', async () => {
    env.EMAIL_API_KEY = undefined
    tables.push_subscriptions = [sub()]; tables.reminders = [reminder()]; tables.user_settings = [person('u1', { emailNotify: true }, true)]
    expect((await run()).body).toEqual({ sent: 0, failed: 0, pushed: 1, pushFailed: 0 })
    expect(mail).not.toHaveBeenCalled()
  })

  it('forgets a browser that has dropped its subscription (gone), and tries a browser that could not be reached again on the next run', async () => {
    const dead = sub(); const live = sub()
    tables.push_subscriptions = [dead, live]
    const r = reminder(); tables.reminders = [r]; tables.user_settings = [person('u1', {}, true)]
    push.send.mockImplementation(async (s: { endpoint: string }) => { if (s.endpoint === dead.endpoint) throw Object.assign(new Error('gone'), { statusCode: 410 }); return { statusCode: 201 } })
    expect((await run()).body).toMatchObject({ pushed: 1, pushFailed: 0 })
    expect(tables.push_subscriptions.map((x) => x.id)).toEqual([live.id]) // the dead one is deleted
    // the push service is down: not claimed, so it is tried again
    const r2 = reminder({ title: 'second' }); tables.reminders = [r2]
    push.send.mockRejectedValue(Object.assign(new Error('down'), { statusCode: 503 }))
    expect((await run()).body).toMatchObject({ pushed: 0, pushFailed: 1 })
    expect(pushedAt(r2.id)).toBeNull()
    push.send.mockResolvedValue({ statusCode: 201 })
    expect((await run()).body).toMatchObject({ pushed: 1, pushFailed: 0 })
    expect(pushedAt(r2.id)).not.toBeNull()
  })

  it('does not try for ever what the push service refuses outright (a bad request), and does not lose a reminder to a network error', async () => {
    tables.push_subscriptions = [sub()]
    const r = reminder(); tables.reminders = [r]; tables.user_settings = [person('u1', {}, true)]
    push.send.mockRejectedValue(Object.assign(new Error('bad'), { statusCode: 400 }))
    await run()
    expect(pushedAt(r.id)).not.toBeNull()
    expect(push.send).toHaveBeenCalledTimes(1)
    await run()
    expect(push.send).toHaveBeenCalledTimes(1)
    const r2 = reminder({ title: 'no network' }); tables.reminders = [r2]
    push.send.mockRejectedValue(new Error('network down')) // no status at all
    await run()
    expect(pushedAt(r2.id)).toBeNull()
  })

  it('leaves what is not due, too old, cancelled or already pushed alone, and counts a message that is long as one line', async () => {
    tables.push_subscriptions = [sub()]
    tables.user_settings = [person('u1', {}, true)]
    tables.reminders = [
      reminder({ title: 'later', remind_at: new Date(Date.now() + 3600_000).toISOString() }),
      reminder({ title: 'old', remind_at: ago(7 * 60) }),
      reminder({ title: 'cancelled', status: 'cancelled' }),
      reminder({ title: 'pushed already', pushed_at: ago(1) }),
      reminder({ title: 'Line one\n\n   line two ' + 'x'.repeat(400), status: 'sent' }),
    ]
    await run()
    expect(push.send).toHaveBeenCalledTimes(1)
    const body = JSON.parse(push.send.mock.calls[0]![1]).body as string
    expect(body.startsWith('Line one line two')).toBe(true)
    expect(body.length).toBeLessThanOrEqual(200)
    expect(body).not.toMatch(/[\r\n]/)
  })
})

describe('feedback to the team', () => {
  const feedback = (over: Row = {}): Row => ({ id: crypto.randomUUID(), user_id: 'u1', message: 'Please add a dark mode', page: '/app/tasks', created_at: ago(2), emailed_at: null, ...over })
  const sentAt = (id: unknown) => tables.feedback!.find((f) => f.id === id)!.emailed_at
  beforeEach(() => { env.FEEDBACK_TO = 'team@example.org' })

  it('emails each message to the support address, with the sender as the reply-to, and says how many it sent', async () => {
    const f = feedback({ message: 'Please add a dark mode\nand a darker one' })
    tables.feedback = [f]
    expect((await run()).body).toEqual({ sent: 0, failed: 0, feedbackSent: 1, feedbackFailed: 0 })
    const [m] = mail.mock.calls[0]!
    expect(m.url).toBe('https://api.resend.com/emails')
    expect(m.headers.Authorization).toBe('Bearer email-key')
    expect(m.body).toMatchObject({ from: 'TaskFlow <reminders@example.com>', to: ['team@example.org'], reply_to: ['ada@example.com'], subject: 'Taskflo feedback: Please add a dark mode and a darker one' })
    expect(m.body.text).toContain('Please add a dark mode\nand a darker one') // the message as it was written
    expect(m.body.text).toContain('From: ada@example.com')
    expect(m.body.text).toContain('Page: /app/tasks')
    expect(m.body.text).toContain('Sent: ')
    expect(sentAt(f.id)).not.toBeNull()
  })

  it('sends each message once: a second run, or two at the same moment, sends nothing more', async () => {
    tables.feedback = [feedback(), feedback({ message: 'Second' })]
    await Promise.all([run(), run()])
    expect(mail).toHaveBeenCalledTimes(2)
    expect((await run()).body.feedbackSent).toBe(0)
    expect(mail).toHaveBeenCalledTimes(2)
  })

  it('sends the oldest first, and no more than twenty in a run', async () => {
    tables.feedback = Array.from({ length: 25 }, (_, i) => feedback({ message: `m${i}`, created_at: ago(100 - i) }))
    expect((await run()).body.feedbackSent).toBe(20)
    expect(mail.mock.calls[0]![0].body.subject).toBe('Taskflo feedback: m0')
    expect((await run()).body.feedbackSent).toBe(5)
  })

  it('cannot be tricked by what a person writes: the subject is one line, and the address of the sender is the only reply-to', async () => {
    tables.feedback = [feedback({ message: 'hello\r\nBcc: someone@else.com\nSubject: nope', page: '/app\nBcc: x@y.com' })]
    await run()
    const [m] = mail.mock.calls[0]!
    expect(m.body.subject).not.toMatch(/[\r\n]/)
    expect(m.body.to).toEqual(['team@example.org'])
    expect(m.body.reply_to).toEqual(['ada@example.com'])
    expect(Object.keys(m.body).sort()).toEqual(['from', 'reply_to', 'subject', 'text', 'to'])
    expect(m.body.text).toContain('Page: /app Bcc: x@y.com') // the page is one line too
  })

  it('cuts a long message at the two thousand characters the form allows', async () => {
    tables.feedback = [feedback({ message: 'x'.repeat(5000) })]
    await run()
    expect(mail.mock.calls[0]![0].body.text.split('\n')[0]).toHaveLength(2000)
  })

  it('says it came from an account with no address, and sets no reply-to, when there is none', async () => {
    tables.feedback = [feedback({ user_id: 'nobody' })]
    await run()
    const [m] = mail.mock.calls[0]!
    expect(m.body.text).toContain('From: an account with no email address')
    expect(m.body).not.toHaveProperty('reply_to')
  })

  it('uses its own email key and sender when they are given, so the support inbox can have an account of its own', async () => {
    env.FEEDBACK_EMAIL_API_KEY = 'feedback-key'; env.FEEDBACK_EMAIL_FROM = 'Taskflo <onboarding@resend.dev>'
    tables.feedback = [feedback()]
    await run()
    const [m] = mail.mock.calls[0]!
    expect(m.headers.Authorization).toBe('Bearer feedback-key')
    expect(m.body.from).toBe('Taskflo <onboarding@resend.dev>')
  })

  it('does not send reminders by that key: they keep the reminder email key', async () => {
    env.FEEDBACK_EMAIL_API_KEY = 'feedback-key'
    tables.reminders = [reminder()]; tables.user_settings = [person('u1', { emailNotify: true })]
    tables.feedback = [feedback()]
    await run()
    const byTo = Object.fromEntries(mail.mock.calls.map(([m]) => [m.body.to[0], m.headers.Authorization]))
    expect(byTo['ada@example.com']).toBe('Bearer email-key')
    expect(byTo['team@example.org']).toBe('Bearer feedback-key')
  })

  it('does nothing about feedback until a support address is set, and answers as it always did', async () => {
    env.FEEDBACK_TO = undefined
    tables.feedback = [feedback()]
    expect((await run()).body).toEqual({ sent: 0, failed: 0 })
    expect(mail).not.toHaveBeenCalled()
    expect(sentAt(tables.feedback[0]!.id)).toBeNull()
  })

  it('does not take something that is not a plain address for the support address', async () => {
    for (const bad of ['team', 'team@example.org,other@example.org', 'team@example.org?bcc=x@y.com', '<team@example.org>']) {
      env.FEEDBACK_TO = bad
      tables.feedback = [feedback()]
      expect((await run()).body).toEqual({ sent: 0, failed: 0 })
    }
    expect(mail).not.toHaveBeenCalled()
  })

  it('works with feedback alone, with no reminders set up', async () => {
    env.EMAIL_API_KEY = undefined; env.EMAIL_FROM = undefined
    env.FEEDBACK_EMAIL_API_KEY = 'feedback-key'; env.FEEDBACK_EMAIL_FROM = 'Taskflo <onboarding@resend.dev>'
    tables.feedback = [feedback()]
    expect((await run()).body).toEqual({ sent: 0, failed: 0, feedbackSent: 1, feedbackFailed: 0 })
  })

  it('leaves a message waiting, and does not hammer the service, when the key or sender is not allowed yet', async () => {
    providerOk = false; refusedWith = 403
    const a = feedback({ created_at: ago(3) }), b = feedback({ created_at: ago(2) })
    tables.feedback = [a, b]
    expect((await run()).body).toMatchObject({ feedbackSent: 0, feedbackFailed: 1 })
    expect(mail).toHaveBeenCalledTimes(1) // one try, and the rest wait for the next run
    expect(sentAt(a.id)).toBeNull()
    expect(sentAt(b.id)).toBeNull()
    providerOk = true // once it is fixed, both go out, in order
    expect((await run()).body.feedbackSent).toBe(2)
    expect(mail.mock.calls.slice(-2).map(([m]) => m.body.to[0])).toEqual(['team@example.org', 'team@example.org'])
  })

  it('tries again later when the service is busy or down, and never again when it says the message itself is wrong', async () => {
    const a = feedback()
    tables.feedback = [a]
    providerOk = false; refusedWith = 503
    await run()
    expect(sentAt(a.id)).toBeNull() // busy: it waits
    refusedWith = 422
    expect((await run()).body.feedbackFailed).toBe(1)
    expect(sentAt(a.id)).not.toBeNull() // refused for good: not tried again every minute
    mail.mockClear()
    await run()
    expect(mail).not.toHaveBeenCalled()
  })

  it('keeps going past a message that can never be sent', async () => {
    providerOk = false; refusedWith = 422
    tables.feedback = [feedback({ created_at: ago(3) }), feedback({ created_at: ago(2) })]
    expect((await run()).body.feedbackFailed).toBe(2)
    expect(mail).toHaveBeenCalledTimes(2)
  })
})
