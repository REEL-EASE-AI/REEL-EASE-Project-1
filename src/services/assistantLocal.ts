import type { AiAction, ChatMessage, Priority, Snapshot } from '../types'
import type { AssistantReply, AssistantService, DataService } from './types'
import { ServiceError } from './types'
import { buildBriefing } from '../lib/briefing'
import { addDays, formatDue, isOverdue, startOfDay } from '../lib/dates'
import { executeAction } from './actions'
import { blockedReason, decide, normaliseOra } from '../../supabase/functions/_shared/ora'

interface ActionStore {
  add(a: AiAction): void
  update(id: string, patch: Partial<AiAction>): AiAction
  get(id: string): AiAction | undefined
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

/** Finds an explicit day word. Returns null when none is given: we never guess a date. */
export function parseDay(text: string, now = new Date()): Date | null {
  const t = text.toLowerCase()
  if (/\btoday\b/.test(t)) return startOfDay(now)
  if (/\btomorrow\b/.test(t)) return addDays(startOfDay(now), 1)
  for (let i = 0; i < 7; i++) {
    if (new RegExp(`\\b${DAYS[i]}\\b`).test(t)) {
      const diff = (i - now.getDay() + 7) % 7 || 7
      return addDays(startOfDay(now), diff)
    }
  }
  return null
}

export function parseTime(text: string): { h: number; m: number } | null {
  const m = text.toLowerCase().match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) ?? text.match(/\bat\s+(\d{1,2}):(\d{2})\b/)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  const ap = m[3]?.toLowerCase()
  if (ap === 'pm' && h < 12) h += 12
  if (ap === 'am' && h === 12) h = 0
  if (h > 23 || min > 59) return null
  return { h, m: min }
}

function cleanTitle(raw: string): string {
  const t = raw
    .replace(/^\s*(please\s+)?(remind me to|i need to|add a task to|add task|add|remember to|i have to)\s+/i, '')
    .replace(/\b(on\s+)?(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '')
    .replace(/\b(at\s+)?\d{1,2}(:\d{2})?\s*(am|pm)\b/gi, '')
    .replace(/\b(high|urgent)\s+priority\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,.]+$/, '')
    .trim()
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

/**
 * Basic helper used when no AI backend is connected (demo mode). It understands a small set of
 * commands, answers from real data, and never invents dates. It is not a language model and
 * the interface says so.
 */
export function localAssistant(userId: string, data: DataService, store: ActionStore): AssistantService {
  const propose = (kind: AiAction['kind'], summary: string, payload: Record<string, unknown>): AiAction => {
    const a: AiAction = {
      id: crypto.randomUUID(), kind, summary, payload, status: 'proposed', error: null, created_at: new Date().toISOString(),
    }
    store.add(a)
    return a
  }

  return {
    kind: 'basic',
    describe: 'Basic helper, not an AI model. It answers from your tasks and can draft tasks from simple sentences.',
    async send(history: ChatMessage[], snap: Snapshot): Promise<AssistantReply> {
      void userId
      // The same rules the server applies, from the person's own saved settings: see supabase/functions/_shared/ora.ts.
      const ora = normaliseOra(snap.settings.ora)
      if (ora.paused) return { reply: 'ORA is paused, so it has not answered. Resume it in Settings, ORA, then ask again.', proposals: [] }
      const text = history[history.length - 1]?.content.trim() ?? ''
      const q = text.toLowerCase()
      const now = new Date()
      const b = buildBriefing(snap.tasks, snap.schedule, now)
      const name = (id: string) => snap.lists.find((l) => l.id === id)?.name ?? ''

      if (/overdue|late|behind/.test(q)) {
        if (!b.overdue.length) return { reply: 'You have no overdue tasks.', proposals: [] }
        return {
          reply: `Fact: ${b.overdue.length} overdue ${b.overdue.length === 1 ? 'task' : 'tasks'}.\n` +
            b.overdue.map((t) => `• ${t.text} (was due ${formatDue(t.due_at!, now)})`).join('\n'),
          proposals: [],
        }
      }
      if (/first|prioriti|focus|start with/.test(q)) {
        if (!b.suggestedOrder.length) {
          return { reply: 'There is not enough information yet. None of your open tasks has a due date or a high priority, so I cannot suggest an order without guessing.', proposals: [] }
        }
        return {
          reply: 'Recommendation, based on due dates and priority:\n' +
            b.suggestedOrder.slice(0, 5).map((t, i) => `${i + 1}. ${t.text}${t.due_at ? ` (${formatDue(t.due_at, now)})` : ''}`).join('\n') +
            '\nThe final order is your call.',
          proposals: [],
        }
      }
      if (/today|what do i have|schedule|agenda/.test(q) && !/remind|add|need to/.test(q)) {
        const lines: string[] = []
        b.appointmentsToday.forEach((s) => lines.push(`• ${new Date(s.starts_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}  ${s.title}`))
        b.dueToday.forEach((t) => lines.push(`• Due today: ${t.text}`))
        if (!lines.length) return { reply: `Nothing is scheduled or due today. You have ${b.openCount} open ${b.openCount === 1 ? 'task' : 'tasks'} without a date.`, proposals: [] }
        return { reply: `Today, from your data:\n${lines.join('\n')}`, proposals: [] }
      }
      if (/plan|week/.test(q)) {
        return { reply: 'Planning needs the AI assistant, which is not connected in demo mode. See the README to connect Supabase and a model key. Meanwhile, the Schedule page lets you add time blocks by hand.', proposals: [] }
      }
      if (/book|reserv|restaurant|table/.test(q)) {
        return { reply: 'I cannot make bookings. No booking provider is connected. Use the restaurant\'s own booking page or phone number, then add the time to your schedule so it shows up here.', proposals: [] }
      }

      // Task creation: split "A and B" into separate tasks when the sentence asks for several.
      if (/remind me|need to|add|remember|have to/.test(q)) {
        const parts = text.split(/\s+(?:and|then)\s+/i).filter(Boolean)
        const list = snap.lists[0]
        if (!list) return { reply: 'Create a list first, then I can add tasks to it.', proposals: [] }
        const tasks = parts.map((p) => {
          const day = parseDay(p, now)
          const time = parseTime(p)
          let due: string | null = null
          if (day) {
            const d = new Date(day)
            if (time) d.setHours(time.h, time.m, 0, 0)
            due = d.toISOString()
          }
          const pr: Priority | null = /high priority|urgent/i.test(p) ? 'high' : null
          return { text: cleanTitle(p), due_at: due, priority: pr, list_id: list.id }
        }).filter((t) => t.text)
        if (!tasks.length) return { reply: 'I could not find a task in that. Try “Remind me to call Sandra on Friday”.', proposals: [] }
        const undated = tasks.filter((t) => !t.due_at).length
        const a = propose(
          'create_tasks',
          `Add ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} to “${name(list.id)}”`,
          { tasks },
        )
        const note = undated ? `\n${undated} without a date, since you did not give one.` : ''
        const decision = decide(ora, a.kind)
        if (decision === 'auto') {
          // Your settings let it add tasks by itself: it does, and says so, and says plainly if that did not work.
          try {
            await executeAction(data, a, snap)
            return { reply: 'Here is what I understood. It is saved, because your ORA settings let it add tasks by itself.' + note, proposals: [store.update(a.id, { status: 'applied', error: null })] }
          } catch (e) {
            const failed = store.update(a.id, { status: 'failed', error: e instanceof Error ? e.message : 'Failed' })
            return { reply: 'Here is what I understood, but it could not be saved.' + note, proposals: [failed] }
          }
        }
        return {
          reply: decision === 'blocked'
            ? 'Here is what I understood. ORA is set to suggest only, so it will not save this. You can change that in Settings, ORA.' + note
            : `Here is what I understood. Nothing is saved until you approve it.` + note,
          proposals: [a],
        }
      }

      return {
        reply: 'I can answer “What do I have today?”, “Which tasks are overdue?” and “What should I work on first?”, and draft tasks from sentences like “Remind me to call Sandra on Friday”.',
        proposals: [],
      }
    },
    async apply(actionId: string, snap: Snapshot): Promise<AiAction> {
      const a = store.get(actionId)
      if (!a) throw new ServiceError('That proposal no longer exists')
      if (a.status !== 'proposed') throw new ServiceError('That proposal was already handled')
      const ora = normaliseOra(snap.settings.ora)
      if (decide(ora, a.kind) === 'blocked') throw new ServiceError(blockedReason(ora))
      try {
        await executeAction(data, a, snap)
        return store.update(actionId, { status: 'applied', error: null })
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed'
        const failed = store.update(actionId, { status: 'failed', error: msg })
        throw new ServiceError(msg, undefined, failed)
      }
    },
    async reject(actionId: string): Promise<AiAction> {
      return store.update(actionId, { status: 'rejected' })
    },
  }
}

export { isOverdue }
