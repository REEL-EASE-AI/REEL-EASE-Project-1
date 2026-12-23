// Tells a person about a reminder when it falls due, by email and by a notification on their computer or phone (even with Taskflo
// closed), for whichever of the two they have turned on.
//
// It has three jobs, told apart by who is asking:
//   { op: 'status' }  from a signed-in person: can email reach THIS person on this server? (The Settings switch asks before it lets itself
//                     be turned on, so it is never on for something that would not happen.) Nothing is sent.
//   { op: 'push' }    from a signed-in person: the public key a browser needs to subscribe to notifications, or null when this server
//                     cannot send them.
//   { op: 'run' }     from the schedule, with the service key: sends what is due. See the README for setting up the schedule.
//
// Who is told is decided here, from each person's own saved settings, read from the database (never from the request): task reminders
// must be on, and then email, or notifications, or both. A reminder is claimed (per channel, `emailed_at` and `pushed_at`) before it is
// sent, in one statement the database makes atomic, so two runs at once cannot send it twice. A reminder that was due more than six
// hours ago is left alone, so turning a switch on does not unleash a pile of old messages, and so is one whose task is already done
// (it is cancelled instead).
//
// Email needs the secrets  EMAIL_API_KEY  and  EMAIL_FROM  (an address the email service has verified for you), and optionally
// APP_URL. The email service is Resend by default; EMAIL_API_URL can point at another service that takes the same request. While
// EMAIL_FROM is Resend's shared test sender (an address at resend.dev) the service delivers only to the address the Resend account
// belongs to: set EMAIL_SANDBOX_TO to that address and only it is ever told "email is ready" or sent to (and the addresses at resend.dev
// that Resend gives for testing); verify a domain, use an address on it, and everyone can be sent to.
// Notifications need  VAPID_PUBLIC_KEY  and  VAPID_PRIVATE_KEY  (a key pair made once for this server) and optionally  VAPID_SUBJECT.
//
// The same run also emails the team the feedback people have sent (the Feedback button saves it in the `feedback` table; this sends each one
// to the support address once, with the sender's email address as the reply-to). It needs  FEEDBACK_TO  (the support address) and an email key:
// FEEDBACK_EMAIL_API_KEY if there is one, else EMAIL_API_KEY. The sender is FEEDBACK_EMAIL_FROM if set, else EMAIL_FROM. The shared test sender
// reaches only the address its Resend account belongs to, so FEEDBACK_EMAIL_API_KEY lets the support inbox have an account of its own. A message
// the service will not take for now (a key or a sender not allowed yet, busy, down) is left waiting and tried again on the next run; the feedback
// itself is already saved, and can always be read in the dashboard.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import webpush from 'npm:web-push@3.6.7'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

type Json = Record<string, unknown>

/** How far back a due reminder is still worth telling anyone about. */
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

/** What happened to one message: it went, it should be tried again later, or it will never be accepted (so it is not tried again). */
type Outcome = 'ok' | 'retry' | 'never'
const byStatus = (status: unknown): Outcome => {
  const code = typeof status === 'number' ? status : 0
  return code >= 400 && code < 500 && code !== 408 && code !== 429 ? 'never' : 'retry'
}

// ---------------------------------------------------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------------------------------------------------

interface EmailSetup { key: string; from: string; appUrl: string; sandbox: boolean; sandboxTo: string }

function emailSetup(): EmailSetup | null {
  const key = Deno.env.get('EMAIL_API_KEY')
  const from = Deno.env.get('EMAIL_FROM')
  if (!key || !from) return null
  return {
    key, from, appUrl: Deno.env.get('APP_URL') ?? '',
    sandbox: /@resend\.dev>?\s*$/i.test(from), sandboxTo: (Deno.env.get('EMAIL_SANDBOX_TO') ?? '').trim().toLowerCase(),
  }
}

/** Whether this setup can really deliver to this address (the shared test sender can reach only one person, and Resend's own test addresses). */
function canReach(setup: EmailSetup, address: string): boolean {
  if (!setup.sandbox) return true
  const a = address.trim().toLowerCase()
  return a.endsWith('@resend.dev') || (setup.sandboxTo !== '' && a === setup.sandboxTo)
}

async function sendEmail(setup: EmailSetup, to: string, title: string, dueIso: string): Promise<Outcome> {
  const url = Deno.env.get('EMAIL_API_URL') || 'https://api.resend.com/emails'
  const due = new Date(dueIso).toUTCString().replace(' GMT', ' UTC')
  const text = [
    `Reminder: ${oneLine(title, 200)}`,
    `Due: ${due}`,
    ...(setup.appUrl ? ['', `Open Taskflo: ${setup.appUrl}`] : []),
    '',
    'You are getting this because email reminders are turned on in your Taskflo settings.',
  ].join('\n')
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${setup.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: setup.from, to: [to], subject: `Reminder: ${oneLine(title, 100)}`, text }),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok ? 'ok' : byStatus(res.status)
  } catch {
    return 'retry'
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Feedback to the team
// ---------------------------------------------------------------------------------------------------------------------

interface FeedbackSetup { key: string; from: string; to: string }

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/
const FEEDBACK_BATCH = 20

function feedbackSetup(): FeedbackSetup | null {
  const to = (Deno.env.get('FEEDBACK_TO') ?? '').trim()
  const key = Deno.env.get('FEEDBACK_EMAIL_API_KEY') || Deno.env.get('EMAIL_API_KEY')
  const from = Deno.env.get('FEEDBACK_EMAIL_FROM') || Deno.env.get('EMAIL_FROM')
  if (!PLAIN_ADDRESS.test(to) || !key || !from) return null
  return { key, from, to }
}

/** A key or a sender that is not allowed (yet) is a thing to fix, so the message waits for it; any other refusal is final for that message. */
const feedbackOutcome = (status: unknown): Outcome => (status === 401 || status === 403 ? 'retry' : byStatus(status))

async function sendFeedbackEmail(setup: FeedbackSetup, f: Json, sender: string): Promise<Outcome> {
  const url = Deno.env.get('FEEDBACK_EMAIL_API_URL') || Deno.env.get('EMAIL_API_URL') || 'https://api.resend.com/emails'
  const when = new Date(String(f.created_at)).toUTCString().replace(' GMT', ' UTC')
  const text = [
    String(f.message ?? '').trim().slice(0, 2000),
    '',
    '--',
    `From: ${sender || 'an account with no email address'}`,
    `Page: ${oneLine(f.page, 100) || 'not known'}`,
    `Sent: ${when}`,
    ...(sender ? ['', 'Reply to this email to answer them.'] : []),
  ].join('\n')
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${setup.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: setup.from, to: [setup.to], subject: `Taskflo feedback: ${oneLine(f.message, 70)}`, text,
        ...(PLAIN_ADDRESS.test(sender) ? { reply_to: [sender] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok ? 'ok' : feedbackOutcome(res.status)
  } catch {
    return 'retry'
  }
}

/**
 * Sends the feedback that has not been sent yet, oldest first. Each is claimed before it is sent (`emailed_at`, in one statement the
 * database makes atomic), so two runs at once cannot send it twice. When the service says to wait (a key or a sender not allowed yet, busy,
 * down) the message is put back and the rest are left for the next run, so a setup that is not finished costs one request a minute.
 */
async function deliverFeedback(admin: SupabaseClient, setup: FeedbackSetup) {
  const out = { feedbackSent: 0, feedbackFailed: 0 }
  const { data } = await admin.from('feedback').select('id,user_id,message,page,created_at').is('emailed_at', null).order('created_at', { ascending: true }).limit(FEEDBACK_BATCH)
  for (const f of (data ?? []) as Json[]) {
    const id = String(f.id)
    const { data: claimed } = await admin.from('feedback').update({ emailed_at: new Date().toISOString() }).eq('id', id).is('emailed_at', null).select('id').maybeSingle()
    if (!claimed) continue
    const { data: found } = await admin.auth.admin.getUserById(String(f.user_id))
    const outcome = await sendFeedbackEmail(setup, f, found?.user?.email ?? '')
    if (outcome === 'ok') { out.feedbackSent++; continue }
    out.feedbackFailed++
    if (outcome === 'retry') { await admin.from('feedback').update({ emailed_at: null }).eq('id', id); break }
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------------
// Notifications on a computer or phone (web push)
// ---------------------------------------------------------------------------------------------------------------------

interface PushSetup { publicKey: string; privateKey: string; subject: string }

function pushSetup(): PushSetup | null {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) return null
  const subject = Deno.env.get('VAPID_SUBJECT') || 'mailto:support@taskflo.invalid'
  // A key pair that is not a real one is "not set up" (so no browser is told it can subscribe), not a failure every minute.
  try { webpush.setVapidDetails(subject, publicKey, privateKey) } catch { return null }
  return { publicKey, privateKey, subject }
}

interface Subscription { id: string; endpoint: string; p256dh: string; auth: string }

/** `gone` means the browser has dropped the subscription for good, so it is deleted here. */
async function sendPush(sub: Subscription, title: string, reminderId: string): Promise<Outcome | 'gone'> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ title: 'Taskflo', body: oneLine(title, 200), tag: reminderId, url: '/app' }),
      { TTL: 6 * 3600, urgency: 'high', timeout: 10_000 },
    )
    return 'ok'
  } catch (e) {
    const status = (e as { statusCode?: number } | null)?.statusCode
    if (status === 404 || status === 410) return 'gone'
    return byStatus(status)
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------------------------------------------------

async function run(admin: SupabaseClient, email: EmailSetup | null, push: PushSetup | null) {
  const now = Date.now()
  const { data: due } = await admin.from('reminders').select('id,user_id,task_id,title,remind_at,emailed_at,pushed_at')
    .or('emailed_at.is.null,pushed_at.is.null').in('status', ['pending', 'sent'])
    .lte('remind_at', new Date(now).toISOString()).gte('remind_at', new Date(now - WINDOW_MS).toISOString()).limit(BATCH)

  const byPerson = new Map<string, Json[]>()
  for (const r of (due ?? []) as Json[]) {
    const id = String(r.user_id)
    byPerson.set(id, [...(byPerson.get(id) ?? []), r])
  }

  const result = { sent: 0, failed: 0, pushed: 0, pushFailed: 0 }
  for (const [userId, reminders] of byPerson) {
    const { data: row } = await admin.from('user_settings').select('preferences,browser_notifications').eq('user_id', userId).maybeSingle()
    const prefs = ((row as Json | null)?.preferences ?? {}) as Json
    if (prefs.reminderNotify === false) continue // reminders are off
    const wantsEmail = Boolean(email) && prefs.emailNotify === true
    const wantsPush = Boolean(push) && (row as Json | null)?.browser_notifications === true
    if (!wantsEmail && !wantsPush) continue

    // A reminder whose task is already done is not announced: it is cancelled.
    const taskIds = reminders.map((r) => r.task_id).filter((t): t is string => typeof t === 'string')
    const finished = new Set<string>()
    if (taskIds.length) {
      const { data: done } = await admin.from('tasks').select('id').in('id', taskIds).eq('is_completed', true)
      for (const t of (done ?? []) as Json[]) finished.add(String(t.id))
    }

    let address = ''
    if (wantsEmail) {
      const { data: found } = await admin.auth.admin.getUserById(userId)
      address = found?.user?.email ?? ''
    }
    let subs: Subscription[] = []
    if (wantsPush) {
      const { data } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', userId)
      subs = (data ?? []) as unknown as Subscription[]
    }

    for (const r of reminders) {
      const id = String(r.id)
      if (typeof r.task_id === 'string' && finished.has(r.task_id)) {
        await admin.from('reminders').update({ status: 'cancelled' }).eq('id', id)
        continue
      }

      if (wantsEmail && email && address && r.emailed_at == null && canReach(email, address)) {
        // Claim it first. Only the caller that gets a row back may send, so a second run at the same moment sends nothing.
        const { data: claimed } = await admin.from('reminders').update({ emailed_at: new Date().toISOString() })
          .eq('id', id).is('emailed_at', null).select('id').maybeSingle()
        if (claimed) {
          const outcome = await sendEmail(email, address, String(r.title), String(r.remind_at))
          if (outcome === 'ok') result.sent++
          else {
            result.failed++
            // Not accepted for now: it can be tried again. Refused for good (a bad address, a sender that is not allowed): it stays claimed, or it would be tried every minute for six hours.
            if (outcome === 'retry') await admin.from('reminders').update({ emailed_at: null }).eq('id', id)
          }
        }
      }

      // With no browser subscribed there is nobody to tell, and nothing is claimed: the person may subscribe in the next minutes.
      if (wantsPush && push && subs.length && r.pushed_at == null) {
        const { data: claimed } = await admin.from('reminders').update({ pushed_at: new Date().toISOString() })
          .eq('id', id).is('pushed_at', null).select('id').maybeSingle()
        if (claimed) {
          const outcomes = await Promise.all(subs.map((s) => sendPush(s, String(r.title), id)))
          for (let i = 0; i < subs.length; i++) if (outcomes[i] === 'gone') await admin.from('push_subscriptions').delete().eq('id', subs[i]!.id)
          if (outcomes.includes('ok')) result.pushed++
          else {
            result.pushFailed++
            if (outcomes.includes('retry')) await admin.from('reminders').update({ pushed_at: null }).eq('id', id)
          }
        }
      }
    }
  }
  // What is said about the notifications is left out until they are set up, so the answer is the same shape it always was.
  return push ? result : { sent: result.sent, failed: result.failed }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anon = Deno.env.get('SUPABASE_ANON_KEY')
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const email = emailSetup()
    const push = pushSetup()
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
    if (!url || !anon) return json({ error: 'The service is not set up' }, 500)
    let body: Json = {}
    try { body = (await req.json()) as Json } catch { /* no body: handled below as an unknown operation */ }

    if (body.op === 'status' || body.op === 'push') {
      const asPerson = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } })
      const { data, error } = await asPerson.auth.getUser()
      if (error || !data.user) return json({ error: 'Sign in again' }, 401)
      if (body.op === 'push') return json({ publicKey: push ? push.publicKey : null })
      return json({ configured: Boolean(email && (!email.sandbox || canReach(email, data.user.email ?? ''))) })
    }

    if (body.op === 'run') {
      if (!service || !token || !same(token, service)) return json({ error: 'Not allowed' }, 403)
      const feedback = feedbackSetup()
      if (!email && !push && !feedback) return json({ error: 'Email is not set up' }, 503)
      const admin = createClient(url, service)
      const result: Json = email || push ? await run(admin, email, push) : { sent: 0, failed: 0 }
      // What is said about feedback is left out until it is set up, so the answer is the same shape it always was.
      if (feedback) Object.assign(result, await deliverFeedback(admin, feedback))
      return json(result)
    }

    return json({ error: 'Unknown operation' }, 400)
  } catch {
    return json({ error: 'Something went wrong' }, 500)
  }
})
