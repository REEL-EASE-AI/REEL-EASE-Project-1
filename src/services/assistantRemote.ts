import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiAction, ChatMessage } from '../types'
import type { AssistantReply, AssistantService } from './types'
import { ServiceError } from './types'

async function call<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.functions.invoke('ai-assistant', { body })
  if (error) throw new ServiceError('The assistant could not be reached. Try again in a moment')
  if (data?.error) throw new ServiceError(String(data.error))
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
    describe: 'Answers from your own tasks and schedule. Changes need your approval.',
    async send(history: ChatMessage[]): Promise<AssistantReply> {
      const messages = history.map((m) => ({ role: m.role, content: m.content }))
      return call<AssistantReply>(client, {
        op: 'chat',
        messages,
        now: new Date().toISOString(),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    },
    async apply(actionId: string): Promise<AiAction> {
      const res = await call<{ action: AiAction }>(client, { op: 'apply', action_id: actionId })
      return res.action
    },
    async reject(actionId: string): Promise<AiAction> {
      const res = await call<{ action: AiAction }>(client, { op: 'reject', action_id: actionId })
      return res.action
    },
  }
}
