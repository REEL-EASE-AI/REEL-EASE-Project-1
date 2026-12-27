import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The dashboard's data comes in six requests. One dropped connection, a busy moment on the server, or a sign-in that ran out must not leave the person on the
 * 404 page: a request that did not arrive is asked again, the reminders and the assistant's activity are extras, and a sign-in that cannot be renewed sends
 * the person to log in again.
 */
type Reply = { data: unknown; error: null | { message: string; code: string; details: string; hint: string }; status: number }
const good = (data: unknown): Reply => ({ data, error: null, status: 200 })
const bad = (status: number, message = 'x', code = ''): Reply => ({ data: null, error: { message, code, details: '', hint: '' }, status })

/** What each table answers, in turn: the last answer is repeated. */
let script: Record<string, Reply[]> = {}
const asked: string[] = []
const auth = { refreshSession: vi.fn(), signOut: vi.fn() }

function builder(table: string) {
  const b: Record<string, unknown> = {}
  const self = () => b
  for (const m of ['select', 'order', 'limit', 'maybeSingle']) b[m] = self
  b.then = (ok: (r: Reply) => unknown, no?: (e: unknown) => unknown) => {
    asked.push(table)
    const queue = script[table] ?? [good([])]
    const reply = queue.length > 1 ? queue.shift()! : queue[0]!
    return Promise.resolve(reply).then(ok, no)
  }
  return b
}

vi.mock('../../src/lib/supabase', () => ({
  arrivedByRecoveryLink: false,
  isSupabaseConfigured: true,
  supabase: { from: (t: string) => builder(t), auth, functions: { invoke: vi.fn() } },
}))

const ROW = { display_name: 'A', avatar_url: null, browser_notifications: false, day_start: '09:00:00', day_end: '17:00:00' }
const everythingFine = () => ({
  lists: [good([{ id: 'l1', name: 'L', created_at: 'x' }])],
  tasks: [good([])], schedule_items: [good([])], reminders: [good([{ id: 'r1' }])], user_settings: [good(ROW)], ai_actions: [good([{ id: 'a1' }])],
})

async function service() {
  const { supabaseBackend } = await import('../../src/services/supabaseService')
  return supabaseBackend.data('u1')
}
/** Lets the waits between tries pass, and gives back what the load answered (a rejection is caught at once, so it is not reported as unhandled while the clock moves). */
const finish = async <T,>(p: Promise<T>) => {
  const outcome = p.then((value) => ({ value }), (error: unknown) => ({ error }))
  await vi.advanceTimersByTimeAsync(10_000)
  const r = await outcome
  if ('error' in r) throw r.error
  return r.value
}

beforeEach(() => {
  vi.useFakeTimers()
  script = everythingFine()
  asked.length = 0
  auth.refreshSession.mockReset().mockResolvedValue({ error: null })
  auth.signOut.mockReset().mockResolvedValue({ error: null })
})
afterEach(() => { vi.useRealTimers() })

describe('loading the dashboard', () => {
  it('loads all six at once when nothing is wrong, and asks nothing twice', async () => {
    const snap = await finish((await service()).load())
    expect(snap.lists).toHaveLength(1)
    expect(snap.reminders).toHaveLength(1)
    expect(snap.actions).toHaveLength(1)
    expect(snap.settings.day_start).toBe('09:00')
    expect(snap.partial).toBeUndefined()
    expect([...asked].sort()).toEqual(['ai_actions', 'lists', 'reminders', 'schedule_items', 'tasks', 'user_settings'])
  })

  it('asks again for a request whose connection was dropped (status 0), and opens the page with what comes', async () => {
    script.tasks = [bad(0, 'TypeError: Failed to fetch'), bad(0, 'TypeError: Failed to fetch'), good([{ id: 't1' }])]
    const snap = await finish((await service()).load())
    expect(snap.tasks).toEqual([{ id: 't1' }])
    expect(asked.filter((t) => t === 'tasks')).toHaveLength(3)
    expect(asked.filter((t) => t === 'lists')).toHaveLength(1) // the ones that came are not asked for again
  })

  it('asks again for a busy server (500 and 503, 429), but not for an answer that says no', async () => {
    script.lists = [bad(503, 'upstream'), good([])]
    script.schedule_items = [bad(429, 'slow down'), good([])]
    await finish((await service()).load())
    expect(asked.filter((t) => t === 'lists')).toHaveLength(2)
    expect(asked.filter((t) => t === 'schedule_items')).toHaveLength(2)
    asked.length = 0
    script = everythingFine()
    script.tasks = [bad(400, 'column does not exist', '42703')]
    await expect(finish((await service()).load())).rejects.toThrow('Could not load your data')
    expect(asked.filter((t) => t === 'tasks')).toHaveLength(1) // a refusal is not asked again
  })

  it('treats a request that throws as one that did not come', async () => {
    let first = true
    script.lists = [good([])]
    const real = script.lists
    Object.defineProperty(script, 'lists', { get: () => { if (first) { first = false; throw new TypeError('boom') } return real }, configurable: true })
    const snap = await finish((await service()).load())
    expect(snap.lists).toEqual([])
  })

  it('gives up on the page only when an essential request still has not come after the last try, and says to check the connection', async () => {
    script.lists = [bad(0, 'TypeError: Failed to fetch')]
    await expect(finish((await service()).load())).rejects.toThrow(/Network problem|Could not load your data/)
    expect(asked.filter((t) => t === 'lists')).toHaveLength(4) // the first ask and three more
  })

  it('opens the page without the reminders and the activity when only those will not come, and says so (partial) so they are asked for again soon', async () => {
    script.reminders = [bad(500, 'oops')]
    script.ai_actions = [bad(0, 'TypeError: Failed to fetch')]
    const snap = await finish((await service()).load())
    expect(snap.reminders).toEqual([])
    expect(snap.actions).toEqual([])
    expect(snap.lists).toHaveLength(1)
    expect(snap.partial).toBe(true)
  })

  it('renews the sign-in when it is no longer accepted, and loads again with the new one', async () => {
    script.lists = [bad(401, 'JWT expired', 'PGRST301'), good([{ id: 'l1', name: 'L', created_at: 'x' }])]
    const snap = await finish((await service()).load())
    expect(auth.refreshSession).toHaveBeenCalledTimes(1)
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(snap.lists).toHaveLength(1)
  })

  it('signs the person out, and says the session has ended, when the sign-in cannot be renewed: no page that can never load', async () => {
    script.tasks = [bad(401, 'JWT expired', 'PGRST301')]
    auth.refreshSession.mockResolvedValue({ error: { message: 'Invalid Refresh Token' } })
    const error = await finish((await service()).load()).catch((e: unknown) => e) as Error & { code?: string }
    expect(error.message).toMatch(/session has ended/i)
    expect(error.code).toBe('session_ended')
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('signs the person out too when the new sign-in is refused as well', async () => {
    script.user_settings = [bad(401, 'JWT expired', 'PGRST301')]
    const error = await finish((await service()).load()).catch((e: unknown) => e) as Error & { code?: string }
    expect(error.code).toBe('session_ended')
    expect(auth.refreshSession).toHaveBeenCalledTimes(1)
    expect(auth.signOut).toHaveBeenCalledTimes(1)
  })
})
