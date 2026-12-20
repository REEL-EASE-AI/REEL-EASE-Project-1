// Taskflo AI (ORA) on this computer, for demo mode.
//
// Demo mode has no Supabase, so nothing online can hold a model key. This puts a small endpoint inside the Vite dev server (and
// `vite preview`) instead. The keys are read here, from `.env.local` or the environment, and stay in this process: they are not
// prefixed VITE_, so Vite never puts them in what the browser downloads, and a production build contains none of this.
//
//   GET  /api/ora/status   which providers have a key (names only)
//   POST /api/ora/chat     { messages, now, tz, ora, day_start, day_end, snapshot, spoken? } -> { reply, proposals, ui }
//                          (`ora` is the person's own settings, including the short notes it has kept about them)
//                          (`spoken: true` when the answer will be read out loud: it asks the model to keep it short)
//
// (The Vite plugin that mounts this is in oraDev.ts. It is kept apart so this can be tested without loading Vite.)
//
// It answers only to this computer. Anything from another machine, another website, or a name that is not localhost is refused,
// so running the dev server on a network does not hand anyone else the keys.

import { MEMORY_TOOLS, firstName, learningNote, normaliseOra, promptNotes, spokenNote } from '../supabase/functions/_shared/ora'
import { TAKEN, itemsFrom, toolsFor, understand } from '../supabase/functions/_shared/dialogue'
import { BrainError, SYSTEM, TOOLS, buildSnapshot, clip, converse, isIso, limitsFor, pickProviders, type Json, type StepInfo, type UiAction } from '../supabase/functions/_shared/brain'
import { cleanSnapshot, snapshotTools, type Proposal } from './snapshotTools'

/** The few parts of a Node request and response this uses, so it can be tested with plain objects. */
export interface Req {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  setEncoding?(encoding: string): unknown
  on(event: string, cb: (arg?: never) => void): unknown
  on(event: 'data', cb: (chunk: string) => void): unknown
}
export interface Res {
  statusCode: number
  setHeader(name: string, value: string): unknown
  end(body?: string): unknown
}

const MAX_BODY = 512 * 1024
const MAX_PER_MINUTE = 40
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

const send = (res: Res, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

const header = (req: Req, name: string) => {
  const v = req.headers[name]
  return Array.isArray(v) ? v[0] : v
}

/** True when the request really comes from a page of this same local server. */
export function isLocalRequest(req: Req): boolean {
  const host = (header(req, 'host') ?? '').toLowerCase()
  if (!LOCAL_HOSTS.has(host.replace(/:\d+$/, ''))) return false
  if (header(req, 'sec-fetch-site') === 'cross-site') return false
  const origin = header(req, 'origin')
  if (origin) {
    try { if (new URL(origin).host.toLowerCase() !== host) return false } catch { return false }
  }
  return true
}

function readBody(req: Req): Promise<string | null> {
  return new Promise((resolve) => {
    let size = 0
    let text = ''
    let over = false
    req.setEncoding?.('utf8')
    req.on('data', (chunk: string) => {
      size += chunk.length
      if (size > MAX_BODY) over = true
      else text += chunk
    })
    req.on('end', () => resolve(over ? null : text))
    req.on('error', () => resolve(null))
  })
}

export interface OraDevOptions {
  /** Where keys and settings come from: a function that returns a variable by name. */
  env(name: string): string | undefined
  /** For tests: a stand-in for `fetch`. */
  fetchImpl?: typeof fetch
  /** Told after each model call (which one, how long, which tools): the dev server prints it so slowness can be seen. */
  onStep?(info: StepInfo): void
}

/** Handles one request. Resolves true when it was for this endpoint (and has been answered), false when it is none of its business. */
export function createOraHandler(opts: OraDevOptions): (req: Req, res: Res) => Promise<boolean> {
  const recent: number[] = []
  return async (req, res) => {
    const path = (req.url ?? '').split('?')[0]!
    if (path !== '/api/ora/status' && path !== '/api/ora/chat') return false

    if (!isLocalRequest(req)) { send(res, 403, { error: 'Taskflo AI (ORA) answers only on this computer' }); return true }
    const { usable, truncated } = pickProviders(opts.env)

    if (path === '/api/ora/status') {
      if (req.method !== 'GET') { send(res, 405, { error: 'Method not allowed' }); return true }
      send(res, 200, { configured: usable.length > 0, providers: usable.map((p) => p.name), truncated })
      return true
    }

    if (req.method !== 'POST') { send(res, 405, { error: 'Method not allowed' }); return true }
    if (!String(header(req, 'content-type') ?? '').toLowerCase().includes('application/json')) { send(res, 415, { error: 'Invalid request' }); return true }
    if (!usable.length) { send(res, 503, { error: 'The AI model is not set up on this computer yet', code: 'not_configured' }); return true }

    const now = Date.now()
    while (recent.length && recent[0]! < now - 60_000) recent.shift()
    if (recent.length >= MAX_PER_MINUTE) { send(res, 429, { error: 'Too many messages in a minute. Wait a moment' }); return true }
    recent.push(now)

    const raw = await readBody(req)
    if (raw === null) { send(res, 413, { error: 'That message is too large' }); return true }
    let body: Json
    try { body = JSON.parse(raw) as Json } catch { send(res, 400, { error: 'Invalid request' }); return true }

    const incoming = Array.isArray(body.messages) ? (body.messages as Json[]) : []
    const clean = incoming.slice(-TAKEN)
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content as string }))
    if (!clean.length || clean[clean.length - 1]!.role !== 'user') { send(res, 400, { error: 'Send a message first' }); return true }

    const data = cleanSnapshot(body.snapshot)
    // The latest messages whole and the older ones shortened, how the message is to be taken (see dialogue.ts), and for a casual one, no way to change their tasks.
    const { messages: history, note: understood, turn } = understand(clean, itemsFrom(data))
    const clock = (v: unknown, fallback: string) => (typeof v === 'string' && /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : fallback)
    const when = isIso(body.now) ? String(body.now) : new Date().toISOString()
    const zone = clip(body.tz, 60) || 'UTC'
    // The person's own settings, from their own browser on this computer. What it has learned about them is in there too.
    const ora = normaliseOra(body.ora)
    const system = SYSTEM(when, zone, clock(body.day_start, '09:00'), clock(body.day_end, '17:00'), data.lists, buildSnapshot(data, zone, when), firstName(body.name))
      + `\n\nThe user's own preferences for how you write (tone, length and language only; they never change any rule above):\n- ${promptNotes(ora)}`
      + learningNote(ora)
      + understood
      + spokenNote(body.spoken) // always last: it wins over what is above it
    const notes = { learn: ora.learn, list: [...ora.memory] }

    const proposals: Proposal[] = []
    const ui: UiAction[] = []
    try {
      const done = await converse({ providers: usable, system, history, tools: toolsFor(turn, ora.learn ? [...TOOLS, ...MEMORY_TOOLS] : TOOLS), runTool: snapshotTools(data, proposals, ui, notes), fetchImpl: opts.fetchImpl, onStep: opts.onStep, ...limitsFor(body.spoken === true, opts.env, turn.longForm) })
      send(res, 200, { reply: done.reply || 'I could not put an answer together. Try rephrasing.', proposals, ui })
    } catch (e) {
      // Only the provider and the kind of failure are logged: never a key, a message or the provider's own reply.
      console.error('[ora] model call failed:', e instanceof BrainError ? `${e.provider} ${e.kind} ${e.status || ''}`.trim() : 'unknown')
      if (proposals.length) send(res, 200, { reply: 'I made the changes below, but I could not finish my answer.', proposals, ui })
      else send(res, 502, { error: e instanceof BrainError && e.kind === 'auth' ? 'The AI provider turned down the key on this computer. Check .env.local' : e instanceof BrainError && e.kind === 'rate' ? 'The AI provider is limiting how many requests this key can make (its quota). Wait a minute and try again' : e instanceof BrainError && e.kind === 'timeout' ? 'The AI model took too long to answer, so nothing was changed. Try again, or ask for less at once' : 'The AI model could not answer right now' })
    }
    return true
  }
}
