import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { remoteAssistant } from '../../src/services/assistantRemote'

/** A client whose function calls answer as scripted, in order, and record what they were asked. */
function client(answers: Array<{ data?: unknown; error?: unknown }>) {
  const invoke = vi.fn(async () => answers.shift() ?? { data: null, error: { name: 'FunctionsFetchError' } })
  return { invoke, client: { functions: { invoke } } as unknown as SupabaseClient }
}
const dropped = { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' }
const reply = { data: { reply: 'Hi', proposals: [], ui: [] }, error: null }
const history = [{ id: 'm1', role: 'user' as const, content: 'hello', created_at: '2026-12-21T10:00:00.000Z' }]

describe('asking the assistant over the network', () => {
  it('runs the function next to the database, not wherever is nearest to the person', async () => {
    const { invoke, client: c } = client([reply])
    await remoteAssistant(c).send(history as never, {} as never)
    expect(invoke).toHaveBeenCalledWith('ai-assistant', expect.objectContaining({ region: 'eu-west-1' }))
  })

  it('sends a chat message once more when the first got no answer at all, so a dropped connection is not an error', async () => {
    vi.useFakeTimers()
    const { invoke, client: c } = client([{ data: null, error: dropped }, reply])
    const out = remoteAssistant(c).send(history as never, {} as never)
    await vi.advanceTimersByTimeAsync(700)
    expect(await out).toMatchObject({ reply: 'Hi' })
    expect(invoke).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('does the same when the gateway could not start the function', async () => {
    vi.useFakeTimers()
    const { invoke, client: c } = client([{ data: null, error: { name: 'FunctionsRelayError' } }, reply])
    const out = remoteAssistant(c).send(history as never, {} as never)
    await vi.advanceTimersByTimeAsync(700)
    expect(await out).toMatchObject({ reply: 'Hi' })
    expect(invoke).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('says it could not be reached only when the second try failed too', async () => {
    vi.useFakeTimers()
    const { invoke, client: c } = client([{ data: null, error: dropped }, { data: null, error: dropped }])
    const out = remoteAssistant(c).send(history as never, {} as never).catch((e: Error) => e)
    await vi.advanceTimersByTimeAsync(700)
    expect(((await out) as Error).message).toBe('The assistant could not be reached. Try again in a moment')
    expect(invoke).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('never repeats a change: a lost answer to "apply" is reported, not applied a second time', async () => {
    const { invoke, client: c } = client([{ data: null, error: dropped }, { data: { action: { id: 'a' } }, error: null }])
    await expect(remoteAssistant(c).apply('a', {} as never)).rejects.toThrow('could not be reached')
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when the function did answer, even with an error', async () => {
    const { invoke, client: c } = client([{ data: null, error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify({ error: 'Too many messages in a minute. Wait a moment' }), { status: 429 }) } }])
    await expect(remoteAssistant(c).send(history as never, {} as never)).rejects.toThrow('Too many messages in a minute')
    expect(invoke).toHaveBeenCalledTimes(1)
  })
})
