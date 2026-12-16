// TaskFlow AI assistant: Supabase Edge Function (Deno).
//
// Security model
//  - The caller's JWT is forwarded to Postgres, so every query below runs as that user and is
//    filtered by Row Level Security. The service-role key is never used here.
//  - The model key (ANTHROPIC_API_KEY) lives only in function secrets.
//  - The model has read tools and *proposal* tools. Proposals are rows in ai_actions with
//    status 'proposed'. Nothing changes until the user approves, and `apply` reports success
//    only after the database confirms the write.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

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

const SYSTEM = (now: string, tz: string, dayStart: string, dayEnd: string, lists: Json[], twinName: string) => `You are ${twinName}, a calm personal assistant chatbot inside a to-do app (the user chose this name for you; use it if you introduce yourself). You are the user's assistant, not a digital twin: never speak as the user, never imitate them or pretend to be them, and never write messages as if you were them. Address them as "you".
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

  const incoming = Array.isArray(body.messages) ? (body.messages as Json[]) : []
  const messages: Json[] = incoming.slice(-20)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: clip(m.content, 4000) }))
  if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'Send a message first' }, 400)

  const now = isIso(body.now) ? (body.now as string) : new Date().toISOString()
  const tz = clip(body.tz, 60) || 'UTC'
  const [{ data: lists }, { data: settings }] = await Promise.all([
    db.from('lists').select('id,name').order('created_at'),
    db.from('user_settings').select('day_start,day_end,twin_name').maybeSingle(),
  ])
  // The name is the user's own text, so it is cut down to plain letters, numbers and simple punctuation before it reaches the prompt.
  const twinName = String(settings?.twin_name ?? '').replace(/[^\p{L}\p{N} '._-]/gu, '').trim().slice(0, 40) || 'TaskFlow AI'
  const system = SYSTEM(now, tz, String(settings?.day_start ?? '09:00').slice(0, 5), String(settings?.day_end ?? '17:00').slice(0, 5), (lists ?? []) as Json[], twinName)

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
  return json({ reply: reply || 'I could not put an answer together. Try rephrasing.', proposals })
}

// ------------------------------------------------------------- apply op
async function apply(db: SupabaseClient, actionId: unknown) {
  if (!isUuid(actionId)) return json({ error: 'Invalid proposal' }, 400)
  const { data: action } = await db.from('ai_actions').select('*').eq('id', actionId).maybeSingle()
  if (!action) return json({ error: 'That proposal was not found' }, 404)
  if (action.status !== 'proposed') return json({ error: 'That proposal was already handled' }, 409)

  const p = action.payload as Json
  const fail = async (msg: string) => {
    const { data } = await db.from('ai_actions').update({ status: 'failed', error: msg, resolved_at: new Date().toISOString() }).eq('id', actionId)
      .select('id,kind,summary,payload,status,error,created_at').single()
    return json({ error: msg, action: data }, 422)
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
    .select('id,kind,summary,payload,status,error,created_at').single()
  if (error) return json({ error: 'Saved, but the activity log could not be updated' }, 500)
  return json({ action: done })
}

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
      default: return json({ error: 'Unknown operation' }, 400)
    }
  } catch {
    return json({ error: 'Something went wrong. Try again' }, 500)
  }
})
