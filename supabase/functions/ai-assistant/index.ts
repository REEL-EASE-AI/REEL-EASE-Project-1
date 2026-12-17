// TaskFlow AI assistant: Supabase Edge Function (Deno).
//
// Security model
//  - The caller's JWT is forwarded to Postgres, so every query below runs as that user and is
//    filtered by Row Level Security. The service-role key is never used here.
//  - The model key (ANTHROPIC_API_KEY) lives only in function secrets.
//  - The model has read tools and *proposal* tools. Proposals are rows in ai_actions with
//    status 'proposed'. Nothing changes until the user approves, and `apply` reports success
//    only after the database confirms the write.
//  - What may be applied is decided here, in code, from the user's own saved ORA settings (permission
//    level, per-action rules, pause), read from their own row. The request cannot
//    supply them and the model is never asked: see ../_shared/ora.ts, which the browser shares so the
//    two cannot disagree. Deleting is never automatic.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { blockedReason, decide, normaliseOra, promptNotes, trimContext, type OraAccount } from '../_shared/ora.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5'
const MAX_STEPS = 6

type Json = Record<string, unknown>
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
const prio = (v: unknown) => (v === 'low' || v === 'medium' || v === 'high' ? v : null)

// ------------------------------------------------------------------ tools
const TOOLS = [
  {
    name: 'list_tasks',
    description: "Read the signed-in user's tasks. Use before answering questions about tasks.",
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'completed', 'all'] },
        due_before: { type: 'string', description: 'ISO date-time upper bound for due_at' },
        due_after: { type: 'string', description: 'ISO date-time lower bound for due_at' },
      },
    },
  },
  {
    name: 'list_schedule',
    description: "Read the user's appointments and time blocks between two ISO date-times.",
    input_schema: {
      type: 'object',
      properties: { from: { type: 'string' }, to: { type: 'string' } },
      required: ['from', 'to'],
    },
  },
  {
    name: 'propose_create_tasks',
    description: 'Propose new tasks for user approval. Only include a due_at the user actually stated. Never guess dates.',
    input_schema: {
      type: 'object',
      properties: {
        list_id: { type: 'string', description: 'Existing list id. Omit if unsure; the first list is used.' },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              due_at: { type: 'string', description: 'ISO date-time, only if stated by the user' },
              priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            },
            required: ['text'],
          },
        },
      },
      required: ['tasks'],
    },
  },
  {
    name: 'propose_update_task',
    description: 'Propose editing a task (text, due_at, priority).',
    input_schema: {
      type: 'object',
      properties: { task_id: { type: 'string' }, text: { type: 'string' }, due_at: { type: 'string' }, priority: { type: 'string', enum: ['low', 'medium', 'high'] } },
      required: ['task_id'],
    },
  },
  {
    name: 'propose_complete_task',
    description: 'Propose marking a task complete.',
    input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
  },
  {
    name: 'propose_reopen_task',
    description: 'Propose reopening a completed task.',
    input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
  },
  {
    name: 'propose_delete_task',
    description: 'Propose deleting a task. Destructive: the user must confirm.',
    input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
  },
  {
    name: 'propose_reminder',
    description: 'Propose a reminder at a specific date-time stated by the user.',
    input_schema: {
      type: 'object',
      properties: { title: { type: 'string' }, remind_at: { type: 'string' }, task_id: { type: 'string' } },
      required: ['title', 'remind_at'],
    },
  },
  {
    name: 'propose_plan',
    description: 'Propose time blocks for a daily or weekly plan. These stay suggestions until the user accepts. Avoid overlaps with existing schedule items and include breaks.',
    input_schema: {
      type: 'object',
      properties: {
        blocks: {
          type: 'array',
          items: {
            type: 'object',
            properties: { title: { type: 'string' }, starts_at: { type: 'string' }, ends_at: { type: 'string' }, task_id: { type: 'string' } },
            required: ['title', 'starts_at', 'ends_at'],
          },
        },
      },
      required: ['blocks'],
    },
  },
]

const SYSTEM = (now: string, tz: string, dayStart: string, dayEnd: string, lists: Json[]) => `You are ORA, a calm personal assistant chatbot inside a to-do app (that is your name; use it if you introduce yourself). You are the user's assistant, not a digital twin: never speak as the user, never imitate them or pretend to be them, and never write messages as if you were them. Address them as "you".
Current date-time: ${now} (user time zone: ${tz}). The user's day runs ${dayStart} to ${dayEnd}.
The user's lists: ${JSON.stringify(lists)}

Rules you must follow:
- Answer only from data returned by tools. Call list_tasks / list_schedule before answering questions about tasks or the day.
- Distinguish facts ("You have 3 overdue tasks") from recommendations ("I suggest starting with...").
- Never invent tasks, deadlines, availability or booking confirmations. If there is not enough information (no due dates, no available hours, unknown duration), say so and ask.
- If a date or time is ambiguous, ask a short question instead of guessing.
- You cannot change data directly. Use the propose_* tools; the user approves in the app. Say "I've proposed..." never "I've saved...".
- You cannot make bookings, purchases or send messages. No booking provider is connected. For booking requests, gather details and give next steps or the official booking route, and say plainly that you cannot book.
- Plans are suggestions. Check list_schedule first and avoid overlaps; mention any conflict you cannot avoid.
- Keep replies short and plain. No exclamation marks.`

// ------------------------------------------------------------ helpers
async function ownedTask(db: SupabaseClient, id: unknown) {
  if (!isUuid(id)) return null
  const { data } = await db.from('tasks').select('id,text,is_completed,list_id').eq('id', id).maybeSingle()
  return data as { id: string; text: string; is_completed: boolean; list_id: string } | null
}

async function record(db: SupabaseClient, kind: string, summary: string, payload: Json) {
  const { data, error } = await db.from('ai_actions')
    .insert({ kind, summary: summary.slice(0, 300), payload, status: 'proposed' })
    .select('id,kind,summary,payload,status,error,created_at').single()
  if (error) throw new Error('Could not record the proposal')
  return data
}

/**
 * The user's ORA settings, read from their own row, never from the request. Someone who has never changed one has no saved
 * settings and gets the defaults. If the row cannot be read this returns null and the caller stops: assuming the defaults
 * could ignore a pause or a permission level the user set.
 */
async function loadOra(db: SupabaseClient): Promise<OraAccount | null> {
  const { data, error } = await db.from('user_settings').select('ora_settings').maybeSingle()
  if (error) return null
  return normaliseOra((data as { ora_settings?: unknown } | null)?.ora_settings)
}
const SETTINGS_UNREADABLE = "ORA's settings could not be read, so nothing was done. Try again in a moment"

async function runTool(db: SupabaseClient, name: string, input: Json, proposals: unknown[]): Promise<string> {
  try {
    switch (name) {
      case 'list_tasks': {
        let q = db.from('tasks').select('id,list_id,text,is_completed,due_at,priority').order('due_at', { nullsFirst: false }).limit(200)
        if (input.status === 'open') q = q.eq('is_completed', false)
        if (input.status === 'completed') q = q.eq('is_completed', true)
        if (isIso(input.due_before)) q = q.lte('due_at', input.due_before)
        if (isIso(input.due_after)) q = q.gte('due_at', input.due_after)
        const { data, error } = await q
        if (error) return 'Error: could not read tasks'
        return JSON.stringify(data)
      }
      case 'list_schedule': {
        if (!isIso(input.from) || !isIso(input.to)) return 'Error: from and to must be ISO date-times'
        const { data, error } = await db.from('schedule_items').select('id,title,kind,starts_at,ends_at')
          .gte('ends_at', input.from).lte('starts_at', input.to).order('starts_at')
        if (error) return 'Error: could not read the schedule'
        return JSON.stringify(data)
      }
      case 'propose_create_tasks': {
        const raw = Array.isArray(input.tasks) ? (input.tasks as Json[]) : []
        let listId = isUuid(input.list_id) ? input.list_id : null
        if (listId) {
          const { data } = await db.from('lists').select('id').eq('id', listId).maybeSingle()
          if (!data) listId = null
        }
        if (!listId) {
          const { data } = await db.from('lists').select('id').order('created_at').limit(1).maybeSingle()
          listId = (data as { id: string } | null)?.id ?? null
        }
        if (!listId) return 'Error: the user has no list yet. Ask them to create one.'
        const tasks = raw.map((t) => ({
          list_id: listId, text: clip(t.text, 500),
          due_at: isIso(t.due_at) ? new Date(t.due_at as string).toISOString() : null, priority: prio(t.priority),
        })).filter((t) => t.text)
        if (!tasks.length) return 'Error: no valid tasks'
        proposals.push(await record(db, 'create_tasks', `Add ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`, { tasks }))
        return 'Proposal recorded. Waiting for user approval.'
      }
      case 'propose_update_task': {
        const t = await ownedTask(db, input.task_id)
        if (!t) return 'Error: task not found'
        const patch: Json = {}
        if (input.text !== undefined) patch.text = clip(input.text, 500)
        if (input.due_at !== undefined) { if (!isIso(input.due_at)) return 'Error: invalid due_at'; patch.due_at = new Date(input.due_at as string).toISOString() }
        if (input.priority !== undefined) patch.priority = prio(input.priority)
        proposals.push(await record(db, 'update_task', `Edit “${t.text}”`, { task_id: t.id, patch }))
        return 'Proposal recorded. Waiting for user approval.'
      }
      case 'propose_complete_task':
      case 'propose_reopen_task':
      case 'propose_delete_task': {
        const t = await ownedTask(db, input.task_id)
        if (!t) return 'Error: task not found'
        const kind = name.replace('propose_', '').replace('_task', '_task')
        const verb = kind === 'complete_task' ? 'Complete' : kind === 'reopen_task' ? 'Reopen' : 'Delete'
        proposals.push(await record(db, kind, `${verb} “${t.text}”`, { task_id: t.id }))
        return 'Proposal recorded. Waiting for user approval.'
      }
      case 'propose_reminder': {
        if (!isIso(input.remind_at)) return 'Error: remind_at must be an ISO date-time'
        let taskId: string | null = null
        if (input.task_id) { const t = await ownedTask(db, input.task_id); if (!t) return 'Error: task not found'; taskId = t.id }
        const title = clip(input.title, 200)
        if (!title) return 'Error: title required'
        proposals.push(await record(db, 'create_reminder', `Remind you: ${title}`, { title, remind_at: new Date(input.remind_at as string).toISOString(), task_id: taskId }))
        return 'Proposal recorded. Waiting for user approval.'
      }
      case 'propose_plan': {
        const raw = Array.isArray(input.blocks) ? (input.blocks as Json[]) : []
        const blocks = raw.filter((b) => isIso(b.starts_at) && isIso(b.ends_at) && Date.parse(b.ends_at as string) > Date.parse(b.starts_at as string) && clip(b.title, 200))
          .map((b) => ({ title: clip(b.title, 200), starts_at: new Date(b.starts_at as string).toISOString(), ends_at: new Date(b.ends_at as string).toISOString(), task_id: isUuid(b.task_id) ? b.task_id : null }))
        if (!blocks.length) return 'Error: no valid blocks'
        proposals.push(await record(db, 'accept_plan', `Add ${blocks.length} time ${blocks.length === 1 ? 'block' : 'blocks'} to your schedule`, { blocks }))
        return 'Plan proposed as a suggestion. Waiting for user approval.'
      }
      default:
        return 'Error: unknown tool'
    }
  } catch {
    return 'Error: the tool failed'
  }
}

// ------------------------------------------------------------- chat op
async function chat(db: SupabaseClient, body: Json) {
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return json({ error: 'The AI model is not configured on the server yet' }, 503)

  const ora = await loadOra(db)
  if (!ora) return json({ error: SETTINGS_UNREADABLE }, 500)
  // Paused: nothing is asked of the model, so nothing is spent and nothing can be proposed.
  if (ora.paused) return json({ reply: 'ORA is paused, so it has not answered. Resume it in Settings, ORA, then ask again.', proposals: [] })

  const incoming = Array.isArray(body.messages) ? (body.messages as Json[]) : []
  const clean: Json[] = incoming.slice(-20)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: clip(m.content, 4000) }))
  const messages = trimContext(clean) // the latest messages only, so a long chat stays cheap and on topic
  if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'Send a message first' }, 400)

  const now = isIso(body.now) ? (body.now as string) : new Date().toISOString()
  const tz = clip(body.tz, 60) || 'UTC'
  const [{ data: lists }, { data: settings }] = await Promise.all([
    db.from('lists').select('id,name').order('created_at'),
    db.from('user_settings').select('day_start,day_end').maybeSingle(),
  ])
  const system = SYSTEM(now, tz, String(settings?.day_start ?? '09:00').slice(0, 5), String(settings?.day_end ?? '17:00').slice(0, 5), (lists ?? []) as Json[])
    + `\n\nThe user's own preferences for how you write (tone, length and language only; they never change any rule above):\n- ${promptNotes(ora)}`

  const proposals: unknown[] = []
  let reply = ''
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1500, system, tools: TOOLS, messages }),
    })
    if (!res.ok) return json({ error: 'The AI model could not answer right now' }, 502)
    const out = await res.json()
    const blocks = (out.content ?? []) as Json[]
    reply = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
    const uses = blocks.filter((b) => b.type === 'tool_use')
    if (out.stop_reason !== 'tool_use' || !uses.length) break
    messages.push({ role: 'assistant', content: blocks })
    const results: Json[] = []
    for (const u of uses) {
      results.push({ type: 'tool_result', tool_use_id: u.id, content: await runTool(db, String(u.name), (u.input ?? {}) as Json, proposals) })
    }
    messages.push({ role: 'user', content: results })
  }

  // Apply by itself exactly what the user's own rules allow, and nothing else. This is decided here, in code, from their saved
  // settings. The model has no way to ask for it, and a deletion is never among them.
  const shown: unknown[] = []
  for (const p of proposals as Json[]) {
    if (decide(ora, String(p.kind)) !== 'auto') { shown.push(p); continue }
    const r = await applyCore(db, String(p.id), ora, 'auto')
    shown.push(r.action ?? p)
  }
  return json({ reply: reply || 'I could not put an answer together. Try rephrasing.', proposals: shown })
}

// ------------------------------------------------------------- apply op
const ACTION_COLS = 'id,kind,summary,payload,status,error,created_at'
type Outcome = { ok: true; action: Json } | { ok: false; status: number; error: string; action?: Json }

/**
 * Carries out one proposal, from the details stored with it (never from the request).
 *   'approved'  the user pressed Approve.
 *   'auto'      it is being applied right after it was proposed, because the user's own rules say so.
 * Refuses, whatever the caller says, when the user's saved settings do not allow it: ORA is paused, the level is Suggest only,
 * or (for 'auto') the rules do not say auto for this kind of change.
 */
async function applyCore(db: SupabaseClient, actionId: string, ora: OraAccount, mode: 'approved' | 'auto'): Promise<Outcome> {
  const { data: action } = await db.from('ai_actions').select('*').eq('id', actionId).maybeSingle()
  if (!action) return { ok: false, status: 404, error: 'That proposal was not found' }
  if (action.status !== 'proposed') return { ok: false, status: 409, error: 'That proposal was already handled' }

  const decision = decide(ora, String(action.kind))
  if (decision === 'blocked') return { ok: false, status: 403, error: blockedReason(ora) }
  if (mode === 'auto' && decision !== 'auto') return { ok: false, status: 403, error: 'That change needs your approval' }

  // Claim it before doing anything, in one step the database makes atomic: of two requests for the same proposal at once
  // (a double click, two tabs) only one gets a row back and goes on, so a change is never made twice. If this function were to
  // die after claiming, the proposal stays unappliable (never applied twice) and can still be dismissed.
  const { data: claimed } = await db.from('ai_actions').update({ resolved_at: new Date().toISOString() })
    .eq('id', actionId).eq('status', 'proposed').is('resolved_at', null).select('id')
  if (!claimed?.length) return { ok: false, status: 409, error: 'That proposal is already being handled' }

  const p = action.payload as Json
  const fail = async (msg: string): Promise<Outcome> => {
    const { data } = await db.from('ai_actions').update({ status: 'failed', error: msg, resolved_at: new Date().toISOString() }).eq('id', actionId)
      .select(ACTION_COLS).single()
    return { ok: false, status: 422, error: msg, action: (data as Json | null) ?? undefined }
  }

  // Each write must return the affected rows; zero rows means RLS or a missing record blocked it.
  let ok = false
  try {
    switch (action.kind) {
      case 'create_tasks': {
        const { data, error } = await db.from('tasks').insert((p.tasks as Json[]).map((t) => ({ ...t }))).select('id')
        ok = !error && (data?.length ?? 0) === (p.tasks as Json[]).length
        break
      }
      case 'update_task': {
        const { data, error } = await db.from('tasks').update(p.patch as Json).eq('id', p.task_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'complete_task':
      case 'reopen_task': {
        const { data, error } = await db.from('tasks').update({ is_completed: action.kind === 'complete_task' }).eq('id', p.task_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'delete_task': {
        const { data, error } = await db.from('tasks').delete().eq('id', p.task_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'create_reminder': {
        const { data, error } = await db.from('reminders').insert({ title: p.title, remind_at: p.remind_at, task_id: p.task_id ?? null }).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'accept_plan': {
        const rows = (p.blocks as Json[]).map((b) => ({ ...b, kind: 'block', source: 'ai' }))
        const { data, error } = await db.from('schedule_items').insert(rows).select('id')
        ok = !error && (data?.length ?? 0) === rows.length
        break
      }
    }
  } catch {
    ok = false
  }
  if (!ok) return fail('The database did not confirm the change, so nothing was saved')

  const { data: done, error } = await db.from('ai_actions').update({ status: 'applied', resolved_at: new Date().toISOString() }).eq('id', actionId)
    .select(ACTION_COLS).single()
  if (error || !done) return { ok: false, status: 500, error: 'Saved, but the activity log could not be updated' }
  return { ok: true, action: done as Json }
}

async function apply(db: SupabaseClient, actionId: unknown) {
  if (!isUuid(actionId)) return json({ error: 'Invalid proposal' }, 400)
  const ora = await loadOra(db)
  if (!ora) return json({ error: SETTINGS_UNREADABLE }, 500)
  const r = await applyCore(db, actionId, ora, 'approved')
  return r.ok ? json({ action: r.action }) : json({ error: r.error, action: r.action }, r.status)
}

// Dismissing is always allowed, even while paused or at Suggest only: it only ever makes less happen.
async function reject(db: SupabaseClient, actionId: unknown) {
  if (!isUuid(actionId)) return json({ error: 'Invalid proposal' }, 400)
  const { data, error } = await db.from('ai_actions').update({ status: 'rejected', resolved_at: new Date().toISOString() })
    .eq('id', actionId).eq('status', 'proposed').select('id,kind,summary,payload,status,error,created_at').single()
  if (error || !data) return json({ error: 'That proposal could not be dismissed' }, 409)
  return json({ action: data })
}

// ------------------------------------------------------------- entry
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Sign in to use the assistant' }, 401)

  // Anon key + the caller's JWT: queries run as the user, under RLS.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: { user } } = await db.auth.getUser()
  if (!user) return json({ error: 'Sign in to use the assistant' }, 401)

  let body: Json
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }

  try {
    switch (body.op) {
      case 'chat': return await chat(db, body)
      case 'apply': return await apply(db, body.action_id)
      case 'reject': return await reject(db, body.action_id)
      // Is the service up, is this person signed in to it, and does it have its model key? It asks the model nothing.
      case 'ping': return json({ ok: true, model: MODEL, configured: Boolean(Deno.env.get('ANTHROPIC_API_KEY')) })
      default: return json({ error: 'Unknown operation' }, 400)
    }
  } catch {
    return json({ error: 'Something went wrong. Try again' }, 500)
  }
})
