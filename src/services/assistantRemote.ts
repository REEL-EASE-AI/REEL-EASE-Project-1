import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiAction, ChatMessage, Snapshot } from '../types'
import type { AssistantReply, AssistantService, SendOptions } from './types'
import { activeZone } from '../lib/dates'
import { ServiceError } from './types'
import { clipHistory } from '../../supabase/functions/_shared/dialogue'

async function call<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.functions.invoke('ai-assistant', { body })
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
