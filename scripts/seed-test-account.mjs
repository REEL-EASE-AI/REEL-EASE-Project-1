// Creates the shared test account with one list of open and completed tasks.
// Run locally only: needs the service-role key, which must never be committed or put in the browser.
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY first.')
  process.exit(1)
}

const EMAIL = process.env.TEST_EMAIL ?? 'test@taskflow.example'
const PASSWORD = process.env.TEST_PASSWORD ?? 'TaskFlow-test-1'

const admin = createClient(url, key, { auth: { persistSession: false } })

const { data: created, error: createErr } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
let userId = created?.user?.id
if (createErr) {
  if (!/already|registered/i.test(createErr.message)) throw createErr
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 })
  userId = data.users.find((u) => u.email === EMAIL)?.id
}
if (!userId) throw new Error('Could not resolve the test user')

await admin.from('lists').delete().eq('user_id', userId) // idempotent: tasks cascade

const { data: list, error: listErr } = await admin.from('lists').insert({ user_id: userId, name: 'Website launch' }).select().single()
if (listErr) throw listErr

const at = (d, h) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.toISOString() }
const { error: taskErr } = await admin.from('tasks').insert([
  { user_id: userId, list_id: list.id, text: 'Finish the pricing page copy', is_completed: false, due_at: at(0, 15), priority: 'high' },
  { user_id: userId, list_id: list.id, text: 'Send the invoice to Marlow Studio', is_completed: false, due_at: at(-1, 12), priority: 'medium' },
  { user_id: userId, list_id: list.id, text: 'Review analytics setup', is_completed: false, due_at: at(2, 11), priority: 'low' },
  { user_id: userId, list_id: list.id, text: 'Write the launch announcement', is_completed: true },
  { user_id: userId, list_id: list.id, text: 'Choose the final logo', is_completed: true },
])
if (taskErr) throw taskErr

console.log(`Test account ready.\n  email:    ${EMAIL}\n  password: ${PASSWORD}`)
