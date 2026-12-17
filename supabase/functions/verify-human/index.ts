// TaskFlow AI robot check: Supabase Edge Function (Deno).
//
// The browser shows a Cloudflare Turnstile widget and sends us the token it produced. Only Cloudflare
// can say whether that token is real, and that needs the secret key, which lives here in function
// secrets and never reaches the browser:
//   supabase secrets set TURNSTILE_SECRET_KEY=...
// The function answers { ok: true } only when Cloudflare confirms the token, which can be used once.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405)

  const secret = Deno.env.get('TURNSTILE_SECRET_KEY')
  if (!secret) return json({ ok: false, error: 'The robot check is not set up on the server' }, 500)

  let token = ''
  try {
    const body = await req.json()
    token = typeof body?.token === 'string' ? body.token.slice(0, 2048) : ''
  } catch {
    return json({ ok: false, error: 'Bad request' }, 400)
  }
  if (!token) return json({ ok: false, error: 'No token' }, 400)

  const form = new URLSearchParams({ secret, response: token })
  const ip = req.headers.get('CF-Connecting-IP')
  if (ip) form.set('remoteip', ip)

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    const result = await res.json()
    return json({ ok: result?.success === true })
  } catch {
    return json({ ok: false, error: 'Could not reach the check' }, 502)
  }
})
