// Deletes the signed-in person's account, and with it everything they own.
//
// Removing a user needs the service key, which must never reach a browser, so it is done here. The function does exactly one
// thing, and only for the person whose session it was called with: it reads who that is from their own token (never from the
// request), then deletes that user. Every table that holds their data refers to the user with "on delete cascade", so their
// lists, tasks, schedule, reminders, assistant activity and settings go with the account.
//
// Deploy with:  supabase functions deploy delete-account
// It uses SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, which Supabase gives every function.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anon = Deno.env.get('SUPABASE_ANON_KEY')
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const token = req.headers.get('Authorization') ?? ''
    if (!url || !anon || !service) return json({ error: 'The service is not set up' }, 500)
    if (!token.startsWith('Bearer ')) return json({ error: 'Sign in again' }, 401)

    // Who is asking: the person this token belongs to, and nobody else.
    const asPerson = createClient(url, anon, { global: { headers: { Authorization: token } } })
    const { data, error } = await asPerson.auth.getUser()
    if (error || !data.user) return json({ error: 'Sign in again' }, 401)

    const admin = createClient(url, service)
    const { error: failed } = await admin.auth.admin.deleteUser(data.user.id)
    if (failed) return json({ error: 'The account could not be deleted' }, 500)
    return json({ ok: true })
  } catch {
    return json({ error: 'Something went wrong. Try again' }, 500)
  }
})
