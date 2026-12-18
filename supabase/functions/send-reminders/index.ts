// Emails a reminder to the person it belongs to when it falls due, if they have turned email reminders on.
//
// It has two jobs, told apart by who is asking:
//   { op: 'status' }  from a signed-in person: is email set up on this server? (The Settings switch asks before it lets itself be
//                     turned on, so it is never on for something that would not happen.) Nothing is sent.
//   { op: 'run' }     from the schedule, with the service key: sends what is due. See the README for setting up the schedule.
//
// Who gets an email is decided here, from each person's own saved settings, read from the database (never from the request): the
// person must have turned email reminders on, and task reminders must be on. A reminder is claimed before it is sent, in one
// statement the database makes atomic, so two runs at once cannot send it twice. A reminder that was due more than six hours ago is
// left alone, so turning the switch on does not unleash a pile of old emails.
//
// It needs the secrets  EMAIL_API_KEY  and  EMAIL_FROM  (an address the email service has verified for you), and optionally
// APP_URL. The email service is Resend by default; EMAIL_API_URL can point at another service that takes the same request.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

type Json = Record<string, unknown>

/** How far back a due reminder is still worth an email. */
const WINDOW_MS = 6 * 3600_000
const BATCH = 200

/** Compares two secrets without stopping at the first difference, so the time taken says nothing about how much matched. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** One line, so a title cannot add headers or break the subject. */
const oneLine = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

async function send(key: string, from: string, to: string, title: string, dueIso: string, appUrl: string): Promise<boolean> {
  const url = Deno.env.get('EMAIL_API_URL') || 'https://api.resend.com/emails'
  const due = new Date(dueIso).toUTCString().replace(' GMT', ' UTC')
  const text = [
    `Reminder: ${oneLine(title, 200)}`,
    `Due: ${due}`,
    ...(appUrl ? ['', `Open Taskflo: ${appUrl}`] : []),
    '',
    'You are getting this because email reminders are turned on in your Taskflo settings.',
  ].join('\n')
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: `Reminder: ${oneLine(title, 100)}`, text }),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok
  } catch {
    return false
  }
}

async function run(admin: SupabaseClient, key: string, from: string, appUrl: string): Promise<{ sent: number; failed: number }> {
  const now = Date.now()
  const { data: due } = await admin.from('reminders').select('id,user_id,title,remind_at')
    .is('emailed_at', null).in('status', ['pending', 'sent'])
    .lte('remind_at', new Date(now).toISOString()).gte('remind_at', new Date(now - WINDOW_MS).toISOString()).limit(BATCH)

  const byPerson = new Map<string, Json[]>()
  for (const r of (due ?? []) as Json[]) {
    const id = String(r.user_id)
    byPerson.set(id, [...(byPerson.get(id) ?? []), r])
  }

  let sent = 0
  let failed = 0
  for (const [userId, reminders] of byPerson) {
    const { data: row } = await admin.from('user_settings').select('preferences').eq('user_id', userId).maybeSingle()
    const prefs = ((row as Json | null)?.preferences ?? {}) as Json
    if (prefs.emailNotify !== true || prefs.reminderNotify === false) continue // not asked for, or reminders are off
    const { data: found } = await admin.auth.admin.getUserById(userId)
    const email = found?.user?.email
    if (!email) continue

    for (const r of reminders) {
      // Claim it first. Only the caller that gets a row back may send, so a second run at the same moment sends nothing.
      const id = String(r.id)
      const { data: claimed } = await admin.from('reminders').update({ emailed_at: new Date().toISOString() })
        .eq('id', id).is('emailed_at', null).select('id').maybeSingle()
      if (!claimed) continue
      if (await send(key, from, email, String(r.title), String(r.remind_at), appUrl)) sent++
      else {
        failed++
        await admin.from('reminders').update({ emailed_at: null }).eq('id', id) // it did not go, so it can be tried again
      }
    }
  }
  return { sent, failed }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anon = Deno.env.get('SUPABASE_ANON_KEY')
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const key = Deno.env.get('EMAIL_API_KEY')
    const from = Deno.env.get('EMAIL_FROM')
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
    if (!url || !anon) return json({ error: 'The service is not set up' }, 500)
    let body: Json = {}
    try { body = (await req.json()) as Json } catch { /* no body: handled below as an unknown operation */ }

    if (body.op === 'status') {
      const asPerson = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } })
      const { data, error } = await asPerson.auth.getUser()
      if (error || !data.user) return json({ error: 'Sign in again' }, 401)
      return json({ configured: Boolean(key && from) })
    }

    if (body.op === 'run') {
      if (!service || !token || !same(token, service)) return json({ error: 'Not allowed' }, 403)
      if (!key || !from) return json({ error: 'Email is not set up' }, 503)
      return json(await run(createClient(url, service), key, from, Deno.env.get('APP_URL') ?? ''))
    }

    return json({ error: 'Unknown operation' }, 400)
  } catch {
    return json({ error: 'Something went wrong' }, 500)
  }
})
