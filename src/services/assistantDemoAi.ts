import type { AiAction, ChatMessage, Snapshot } from '../types'
import type { AssistantReply, AssistantService, SendOptions } from './types'
import { ServiceError } from './types'
import { activeZone } from '../lib/dates'
import type { UiAction } from '../../supabase/functions/_shared/brain'
import { firstName, isLearned } from '../../supabase/functions/_shared/ora'
import { clipHistory } from '../../supabase/functions/_shared/dialogue'

interface ProposalStore { add(a: AiAction): void }

const AI_DESCRIBE = 'Answers from your own tasks and schedule. Changes are made at once, and you can undo them for 30 seconds.'

/**
 * Demo mode with a real model. Demo data lives in this browser, so the model cannot be reached from here directly (and its key must
 * never be in the browser). When the dev server on this computer has a key (see server/oraDev.ts), each message goes to it together
 * with a copy of the person's own tasks and schedule; the model reads that copy and asks for changes, and they come back to be
 * made by the chat (and logged) in the same way as any other. With no key, or no such server (a plain static copy of the site), everything goes to the basic
 * helper instead, and says so.
 *
 * Making and undoing a change are the basic helper's own: they run through the normal data service, so a change works the same either way.
 */
export function withDemoModel(basic: AssistantService, store: ProposalStore, fetchImpl: typeof fetch = (...a) => fetch(...a)): AssistantService {
  let live = false

  const service: AssistantService = {
    kind: basic.kind,
    describe: basic.describe,
    async detect() {
      try {
        const res = await fetchImpl('/api/ora/status', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(4000) })
        const body = res.ok && (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as { configured?: unknown }) : null
        live = body?.configured === true
      } catch {
        live = false
      }
      service.kind = live ? 'ai' : basic.kind
      service.describe = live ? AI_DESCRIBE : basic.describe
      return service.kind
    },
    async send(history: ChatMessage[], snap: Snapshot, opts?: SendOptions): Promise<AssistantReply> {
      if (!live) await service.detect!()
      if (!live) return basic.send(history, snap, opts)
      let res: Response
      try {
        res = await fetchImpl('/api/ora/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(opts?.spoken ? 15_000 : 40_000), // something typed may be a long answer
          body: JSON.stringify({
            messages: clipHistory(history.map((m) => ({ role: m.role, content: m.content }))), // the latest forty, the latest few whole: a long chat is not sent whole
            now: new Date().toISOString(),
            tz: activeZone(),
            ora: snap.settings.ora,
            day_start: snap.settings.day_start,
            day_end: snap.settings.day_end,
            name: firstName(snap.settings.display_name), // only the first word: enough to be addressed by, never the email
            ...(opts?.spoken ? { spoken: true } : {}), // only said when true: a typed message is sent exactly as before
            snapshot: { lists: snap.lists, tasks: snap.tasks, schedule: snap.schedule, reminders: snap.reminders },
          }),
        })
      } catch {
        throw new ServiceError('The assistant could not be reached. Try again in a moment')
      }
      let body: { reply?: unknown; proposals?: unknown; ui?: unknown; error?: unknown; code?: unknown } = {}
      try { body = await res.json() } catch { /* not JSON: treated as unreachable below */ }
      if (res.status === 503 && body.code === 'not_configured') {
        live = false
        service.kind = basic.kind
        service.describe = basic.describe
        return basic.send(history, snap, opts)
      }
      if (!res.ok) throw new ServiceError(typeof body.error === 'string' && body.error ? body.error : 'The assistant could not be reached. Try again in a moment')
      const proposals = (Array.isArray(body.proposals) ? body.proposals : []) as AiAction[]
      for (const a of proposals) store.add(a)
      const ui = (Array.isArray(body.ui) ? body.ui : []).filter((u): u is UiAction => Boolean(u) && typeof u === 'object' && ((u as UiAction).type === 'navigate' || (u as UiAction).type === 'theme' || isLearned(u)))
      return { reply: typeof body.reply === 'string' ? body.reply : '', proposals, ui }
    },
    apply: (id, snap) => basic.apply(id, snap),
    reject: (id) => basic.reject(id),
    markUndone: (ids) => basic.markUndone(ids),
  }
  return service
}
