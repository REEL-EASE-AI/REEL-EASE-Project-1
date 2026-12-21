import { FunctionRegion, type SupabaseClient } from '@supabase/supabase-js'
import type { AiAction, ChatMessage, Snapshot } from '../types'
import type { AssistantReply, AssistantService, SendOptions } from './types'
import { activeZone } from '../lib/dates'
import { ServiceError } from './types'
import { clipHistory } from '../../supabase/functions/_shared/dialogue'

/**
 * Where the function runs: next to the database (Europe, Ireland). By default it runs wherever is nearest to the person's network,
 * which for some connections is the other side of the world from the database, and every read and write then crosses it. Measured from
 * Nigeria this halved the time of a bare call (about 760 ms to 400 ms) and the answer to the page's pre-flight request (575 ms to 270).
 */
const REGION = FunctionRegion.EuWest1

/** A request that never got any answer (the connection dropped, or the gateway could not start the function), as opposed to one the function answered with an error. */
const noAnswer = (e: unknown) => ['FunctionsFetchError', 'FunctionsRelayError'].includes((e as { name?: string } | null)?.name ?? '')

async function call<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const invoke = () => client.functions.invoke('ai-assistant', { body, region: REGION })
  let { data, error } = await invoke()
  // A chat message that got no answer at all is sent once more: nothing was done by it, so nothing can be done twice. Changes are never
  // repeated this way (a lost answer to "apply" would only be told "already handled"), and neither is a reply the function did give.
  if (error && body.op === 'chat' && noAnswer(error)) {
    await new Promise((r) => setTimeout(r, 600))
    ;({ data, error } = await invoke())
  }
  if (error) {
    // A reply with an error status (refused, expired, not found) arrives here, with the server's own words inside the response.
    // Only when there are none is it a failure to reach the service at all.
    let said: { error?: unknown; action?: AiAction } | null = null
    const response = (error as { context?: unknown }).context
    if (typeof Response !== 'undefined' && response instanceof Response) {
      try { said = await response.clone().json() } catch { /* not JSON: treated as unreachable */ }
    }
    if (said && typeof said.error === 'string' && said.error) throw new ServiceError(said.error, undefined, said.action)
    throw new ServiceError('The assistant could not be reached. Try again in a moment')
  }
  if (data?.error) throw new ServiceError(String(data.error), undefined, data.action)
  return data as T
}

/**
 * Talks to the `ai-assistant` Supabase Edge Function. The function runs with the
 * caller's own session, so every read and write is still checked by RLS.
 * No model key ever reaches the browser.
 */
export function remoteAssistant(client: SupabaseClient): AssistantService {
  return {
    kind: 'ai',
    describe: 'Answers from your own tasks and schedule. Changes are made at once, and you can undo them for 30 seconds.',
    async send(history: ChatMessage[], _snapshot: Snapshot, opts?: SendOptions): Promise<AssistantReply> {
      const messages = clipHistory(history.map((m) => ({ role: m.role, content: m.content }))) // the latest forty, the latest few whole
      return call<AssistantReply>(client, {
        op: 'chat',
        messages,
        now: new Date().toISOString(),
        tz: activeZone(),
        ...(opts?.spoken ? { spoken: true } : {}), // only said when true
      })
    },
    async apply(actionId: string): Promise<AiAction> {
      const res = await call<{ action: AiAction }>(client, { op: 'apply', action_id: actionId })
      return res.action
    },
    async markUndone(actionIds: string[]): Promise<AiAction[]> {
      const res = await call<{ actions: AiAction[] }>(client, { op: 'undone', action_ids: actionIds })
      return res.actions
    },
    async reject(actionId: string): Promise<AiAction> {
      const res = await call<{ action: AiAction }>(client, { op: 'reject', action_id: actionId })
      return res.action
    },
  }
}
