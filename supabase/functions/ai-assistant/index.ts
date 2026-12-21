// Taskflo assistant: Supabase Edge Function (Deno).
//
// Security model
//  - The caller's JWT is forwarded to Postgres, so every query below runs as that user and is
//    filtered by Row Level Security. The service-role key is never used here.
//  - The model keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY) live only in function secrets. Whichever are set are used,
//    in that order, and a failing one hands over to the next: see ../_shared/brain.ts.
//  - The model has read tools and *proposal* tools. A proposal is a row in ai_actions with status 'proposed': the model never
//    writes the data itself. The app then asks for it to be made (op 'apply') right after the reply, deleting included, and the
//    person can take it back for 30 seconds by saying "undo" (op 'undone' only marks the log). `apply` reports success only
//    after the database confirms the write.
//  - What may be applied is decided here, in code, from the user's own saved ORA settings (permission
//    pause), read from their own row. The request cannot
//    supply them and the model is never asked: see ../_shared/ora.ts, which the browser shares so the
//    two cannot disagree.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { MEMORY_TOOLS, buildLearn, firstName, learningNote, nameFromSignIn, normaliseOra, promptNotes, spokenNote, type Notes, type OraAccount } from '../_shared/ora.ts'
import { TAKEN, itemsFrom, toolsFor, understand } from '../_shared/dialogue.ts'
import { SYSTEM, TOOLS, buildProposal, failureMessage, forTheEar, buildSnapshot, buildUi, clip, converse, isIso, isUuid, limitsFor, pickProviders, BrainError, type Json, type Lookup, type SnapshotInput, type UiAction } from '../_shared/brain.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
}
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } })

const providers = () => pickProviders((k) => Deno.env.get(k))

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
const SETTINGS_UNREADABLE = "Taskflo AI (ORA)'s settings could not be read, so nothing was done. Try again in a moment"

/** The proposal tools ask the database, as the signed-in person, whether a task or list is theirs. */
function lookup(db: SupabaseClient): Lookup {
  return {
    task: async (id) => {
      const t = await ownedTask(db, id)
      return t ? { id: t.id, text: t.text } : null
    },
    hasList: async (id) => Boolean((await db.from('lists').select('id').eq('id', id).maybeSingle()).data),
    firstList: async () => ((await db.from('lists').select('id').order('created_at').limit(1).maybeSingle()).data as { id: string } | null)?.id ?? null,
    listName: async (id) => ((await db.from('lists').select('name').eq('id', id).maybeSingle()).data as { name: string } | null)?.name ?? null,
    scheduleItem: async (id) => ((await db.from('schedule_items').select('id,title').eq('id', id).maybeSingle()).data as { id: string; title: string } | null) ?? null,
    reminder: async (id) => ((await db.from('reminders').select('id,title').eq('id', id).maybeSingle()).data as { id: string; title: string } | null) ?? null,
  }
}

async function runTool(db: SupabaseClient, name: string, input: Json, proposals: unknown[], ui: UiAction[], notes: Notes, when: { tz: string; now: string }): Promise<string> {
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
      case 'list_reminders': {
        const { data, error } = await db.from('reminders').select('id,title,remind_at,task_id').eq('status', 'pending').order('remind_at').limit(100)
        if (error) return 'Error: could not read reminders'
        return JSON.stringify(data)
      }
      default: {
        // Keeping or dropping a note about the person changes none of their tasks, and this function never writes it: the page saves it
        // in their own settings and lists it for them in Settings.
        const learnt = buildLearn(name, input, notes)
        if (learnt) {
          if (learnt.ok) ui.push(...learnt.ui)
          return learnt.reply
        }
        // Opening a page or switching light and dark changes no saved data: the page does it.
        const shown = buildUi(name, input)
        if (shown) {
          if (shown.ok) ui.push(shown.ui)
          return shown.reply
        }
        // Everything else is a proposal: checked in the shared code, then recorded here as waiting for the person.
        const built = await buildProposal(name, input, lookup(db), when)
        if (!built) return 'Error: unknown tool'
        if (!built.ok) return built.reply
        proposals.push(await record(db, built.kind, built.summary, built.payload))
        return built.reply
      }
    }
  } catch {
    return 'Error: the tool failed'
  }
}

// ------------------------------------------------------------- chat op
/**
 * What the person has open, scheduled and pending, read in one go as they send a message, so the model does not need a round trip
 * of its own to ask. If any read fails this returns null and the model simply asks through its tools, as before.
 */
async function loadSnapshot(db: SupabaseClient, now: string): Promise<Omit<SnapshotInput, 'lists'> | null> {
  const cols = 'id,list_id,text,is_completed,completed_at,due_at,priority'
  const t = Date.parse(now)
  try {
    const [open, done, items, rems] = await Promise.all([
      db.from('tasks').select(cols).eq('is_completed', false).order('due_at', { nullsFirst: false }).limit(200),
      db.from('tasks').select(cols).eq('is_completed', true).order('completed_at', { ascending: false }).limit(10),
      db.from('schedule_items').select('id,title,kind,starts_at,ends_at').gte('ends_at', new Date(t - 86_400_000).toISOString()).lte('starts_at', new Date(t + 14 * 86_400_000).toISOString()).order('starts_at').limit(60),
      db.from('reminders').select('id,title,remind_at,task_id,status').eq('status', 'pending').order('remind_at').limit(40),
    ])
    if (open.error || done.error || items.error || rems.error) return null
    return {
      tasks: [...(open.data ?? []), ...(done.data ?? [])] as SnapshotInput['tasks'],
      schedule: (items.data ?? []) as SnapshotInput['schedule'],
      reminders: (rems.data ?? []) as SnapshotInput['reminders'],
    }
  } catch {
    return null
  }
}

async function chat(db: SupabaseClient, body: Json, user: { user_metadata?: Json; app_metadata?: Json }, authMs = 0) {
  const { usable } = providers()
  if (!usable.length) return json({ error: 'The AI model is not configured on the server yet' }, 503)

  const began = Date.now()
  const now = isIso(body.now) ? (body.now as string) : new Date().toISOString()
  // Everything about the person is read in one go (it used to be four reads, one after the other, before the model was even asked).
  const [{ data: row, error: rowError }, { data: lists }, snap] = await Promise.all([
    db.from('user_settings').select('ora_settings,day_start,day_end,display_name').maybeSingle(),
    db.from('lists').select('id,name').order('created_at'),
    loadSnapshot(db, now),
  ])
  const readMs = Date.now() - began
  // If the row cannot be read this stops: assuming the defaults could ignore a pause or a permission level the person set.
  if (rowError) return json({ error: SETTINGS_UNREADABLE }, 500)
  const settings = row as { day_start?: string; day_end?: string; display_name?: string } | null
  const ora = normaliseOra((row as { ora_settings?: unknown } | null)?.ora_settings)
  const snapshot: SnapshotInput | null = snap ? { ...snap, lists: (lists ?? []) as SnapshotInput['lists'] } : null
  const name = firstName(settings?.display_name) || nameFromSignIn(user)

  const incoming = Array.isArray(body.messages) ? (body.messages as Json[]) : []
  const clean = incoming.slice(-TAKEN)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content as string }))
  if (!clean.length || clean[clean.length - 1].role !== 'user') return json({ error: 'Send a message first' }, 400)

  const tz = clip(body.tz, 60) || 'UTC'
  const calls: string[] = [] // every request to a model and how it ended, for the log and the Server-Timing header
  const steps: string[] = [] // for the Server-Timing header: which model answered and how long each step took, never any text
  // The latest messages whole and the older ones shortened, how the message is to be taken (see dialogue.ts), and for a casual one, no way to change their tasks.
  const { messages, note: understood, turn } = understand(clean, itemsFrom({ ...(snapshot ?? {}), lists: lists ?? [] }))
  const system = SYSTEM(now, tz, String(settings?.day_start ?? '09:00').slice(0, 5), String(settings?.day_end ?? '17:00').slice(0, 5), (lists ?? []) as Json[], snapshot ? buildSnapshot(snapshot, tz, now) : '', name)
    + `\n\nThe user's own preferences for how you write (tone, length and language only; they never change any rule above):\n- ${promptNotes(ora)}`
    + learningNote(ora) // what it has learned about them: read from their own row, never from the request
    + understood
    + spokenNote(body.spoken) // always last: it wins over what is above it
  const notes: Notes = { learn: ora.learn, list: [...ora.memory] }

  const proposals: unknown[] = []
  const ui: UiAction[] = []
  let reply = ''
  try {
    const done = await converse({
      providers: usable, system, history: messages, name, onCall: (c) => calls.push(`${c.model.replace('gemini-', '')}:${c.outcome}:${c.ms}`), onStep: (s) => steps.push(`${s.model}${s.tools.length ? '+tool' : ''};dur=${s.ms}`),
      tools: toolsFor(turn, ora.learn ? [...TOOLS, ...MEMORY_TOOLS] : TOOLS),
      runTool: (name, input) => runTool(db, name, input, proposals, ui, notes, { tz, now }),
      ...limitsFor(body.spoken === true, (k) => Deno.env.get(k), turn.longForm),
    })
    reply = body.spoken === true ? forTheEar(done.reply) : done.reply
  } catch (e) {
    console.error('ai-assistant: model call failed', e instanceof BrainError ? `${e.provider} ${e.kind} ${e.status}` : 'unknown')
    if (proposals.length) return json({ reply: 'I made the changes below, but I could not finish my answer.', proposals, ui })
    return json({ error: failureMessage(e) }, 502)
  }

  // Whatever the model proposed only waits. Nothing is applied until the person approves it (op 'apply'), and never by the model.
  if (calls.length && (calls.length > 1 || Date.now() - began > 4_000)) console.log('ai-assistant calls (model:outcome:ms)', calls.join(' '), 'auth', authMs, 'reads', readMs, 'total', Date.now() - began)
  const timing = `auth;dur=${authMs}, reads;dur=${readMs}, ${steps.map((s, i) => `step${i + 1};desc="${s.split(';')[0]}";dur=${s.split('dur=')[1]}`).join(', ')}`
  return json({ reply: reply || 'I could not put an answer together. Try rephrasing.', proposals, ui }, 200, { 'Server-Timing': timing, 'Timing-Allow-Origin': '*' })
}

// ------------------------------------------------------------- apply op
const ACTION_COLS = 'id,kind,summary,payload,status,error,created_at'
type Outcome = { ok: true; action: Json } | { ok: false; status: number; error: string; action?: Json }

/**
 * Carries out one proposal the user approved, from the details stored with it (never from the request).
 */
async function applyCore(db: SupabaseClient, actionId: string, ora: OraAccount, userId: string): Promise<Outcome> {
  const { data: action } = await db.from('ai_actions').select('*').eq('id', actionId).maybeSingle()
  if (!action) return { ok: false, status: 404, error: 'That proposal was not found' }
  if (action.status !== 'proposed') return { ok: false, status: 409, error: 'That change was already handled' }


  // Claim it before doing anything, in one step the database makes atomic: of two requests for the same proposal at once
  // (a double click, two tabs) only one gets a row back and goes on, so a change is never made twice. If this function were to
  // die after claiming, the proposal stays unappliable (never applied twice) and can still be dismissed.
  const { data: claimed } = await db.from('ai_actions').update({ resolved_at: new Date().toISOString() })
    .eq('id', actionId).eq('status', 'proposed').is('resolved_at', null).select('id')
  if (!claimed?.length) return { ok: false, status: 409, error: 'That change is already being handled' }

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
      case 'create_list': {
        const { data, error } = await db.from('lists').insert({ name: p.name }).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'rename_list': {
        const { data, error } = await db.from('lists').update({ name: p.name }).eq('id', p.list_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'delete_list': {
        const { data, error } = await db.from('lists').delete().eq('id', p.list_id as string).select('id') // its tasks go with it (on delete cascade)
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'create_event': {
        const rows = (p.events as Json[]).map((e) => ({ ...e, source: 'ai' }))
        const { data, error } = await db.from('schedule_items').insert(rows).select('id')
        ok = !error && (data?.length ?? 0) === rows.length
        break
      }
      case 'delete_event': {
        const { data, error } = await db.from('schedule_items').delete().eq('id', p.item_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'delete_reminder': {
        const { data, error } = await db.from('reminders').delete().eq('id', p.reminder_id as string).select('id')
        ok = !error && (data?.length ?? 0) === 1
        break
      }
      case 'update_settings': {
        // Only their own row (RLS), found by their id. The time zone lives inside the preferences, which are merged, not replaced.
        const row: Json = { ...(p.patch as Json) }
        const zone = row.time_zone
        delete row.time_zone
        if (zone !== undefined) {
          const { data: cur } = await db.from('user_settings').select('preferences').eq('user_id', userId).maybeSingle()
          row.preferences = { ...(((cur as { preferences?: Json | null } | null)?.preferences) ?? {}), timeZone: zone }
        }
        const upd = await db.from('user_settings').update(row).eq('user_id', userId).select('user_id')
        if (!upd.error && (upd.data?.length ?? 0) === 1) ok = true
        else if (!upd.error && (upd.data?.length ?? 0) === 0) {
          // They have never saved a setting, so there is no row yet: make it (its owner is filled in by the database).
          const ins = await db.from('user_settings').insert(row).select('user_id')
          ok = !ins.error && (ins.data?.length ?? 0) === 1
        }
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

async function apply(db: SupabaseClient, actionId: unknown, userId: string) {
  if (!isUuid(actionId)) return json({ error: 'Invalid proposal' }, 400)
  const ora = await loadOra(db)
  if (!ora) return json({ error: SETTINGS_UNREADABLE }, 500)
  const r = await applyCore(db, actionId, ora, userId)
  return r.ok ? json({ action: r.action }) : json({ error: r.error, action: r.action }, r.status)
}

// Dismissing is always allowed: it only ever makes less happen.
/**
 * Records that the person took back changes within the 30 seconds they have for it. Only changes that were applied, and only just
 * now (a minute, to allow for the round trip): the log is never changed for an old change. The data itself was put back by the
 * app, through the person's own session, so this only keeps the log true.
 */
async function undone(db: SupabaseClient, ids: unknown) {
  const list = (Array.isArray(ids) ? ids : []).filter(isUuid).slice(0, 20)
  if (!list.length) return json({ error: 'Invalid request' }, 400)
  const since = new Date(Date.now() - 60_000).toISOString()
  const { data, error } = await db.from('ai_actions').update({ status: 'undone' })
    .in('id', list).eq('status', 'applied').gte('resolved_at', since).select(ACTION_COLS)
  if (error || !data?.length) return json({ error: 'Those changes could not be marked as undone' }, 409)
  return json({ actions: data })
}
async function reject(db: SupabaseClient, actionId: unknown) {
  if (!isUuid(actionId)) return json({ error: 'Invalid proposal' }, 400)
  const { data, error } = await db.from('ai_actions').update({ status: 'rejected', resolved_at: new Date().toISOString() })
    .eq('id', actionId).eq('status', 'proposed').select('id,kind,summary,payload,status,error,created_at').single()
  if (error || !data) return json({ error: 'That change could not be set aside' }, 409)
  return json({ action: data })
}

// ------------------------------------------------------------- entry
// At most this many questions to the model per person per minute. It is kept in this instance's memory, so it is a brake and not a guarantee
// (another instance starts with an empty count), but it stops one person's runaway loop from using up the model key.
const CHATS_PER_MINUTE = 40
const recentChats = new Map<string, number[]>()
function tooMany(userId: string): boolean {
  const now = Date.now()
  const mine = (recentChats.get(userId) ?? []).filter((t) => t > now - 60_000)
  if (mine.length >= CHATS_PER_MINUTE) { recentChats.set(userId, mine); return true }
  mine.push(now)
  recentChats.set(userId, mine)
  if (recentChats.size > 500) for (const [k, v] of recentChats) if (!v.some((t) => t > now - 60_000)) recentChats.delete(k) // people who have gone quiet are forgotten
  return false
}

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
  const authStart = Date.now()
  const { data: { user } } = await db.auth.getUser()
  const authMs = Date.now() - authStart
  if (!user) return json({ error: 'Sign in to use the assistant' }, 401)

  let body: Json
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }

  try {
    switch (body.op) {
      case 'chat': return tooMany(user.id) ? json({ error: 'Too many messages in a minute. Wait a moment' }, 429) : await chat(db, body, user, authMs)
      case 'apply': return await apply(db, body.action_id, user.id)
      case 'reject': return await reject(db, body.action_id)
      case 'undone': return await undone(db, body.action_ids)
      // Is the service up, is this person signed in to it, and does it have its model key? It asks the model nothing.
      case 'ping': { const p = providers(); return json({ ok: true, model: p.usable[0]?.model, providers: [...new Set(p.usable.map((x) => x.name))], configured: p.usable.length > 0 }) }
      default: return json({ error: 'Unknown operation' }, 400)
    }
  } catch {
    return json({ error: 'Something went wrong. Try again' }, 500)
  }
})
