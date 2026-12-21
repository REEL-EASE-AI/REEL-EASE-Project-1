// What Taskflo AI (ORA) can read, and the changes it can ask for, when Taskflo runs in demo mode.
//
// In demo mode there is no database: the person's tasks live in their own browser. So the browser sends a small copy of them with
// each message, and the model reads that copy through the same tools the online version has (see supabase/functions/_shared/brain.ts).
// The requested changes come back to the browser, which makes them right away and keeps them undoable for 30 seconds, like any other.

import { buildProposal, buildUi, isIso, isUuid, clip, type Json, type Lookup, type UiAction } from '../supabase/functions/_shared/brain'
import { buildLearn, type Notes } from '../supabase/functions/_shared/ora'

// Type aliases (not interfaces) so they can be given to code that takes plain JSON objects.
export type DemoList = { id: string; name: string }
export type DemoTask = { id: string; list_id: string; text: string; is_completed: boolean; completed_at: string | null; due_at: string | null; priority: string | null }
export type DemoItem = { id: string; title: string; kind: string; starts_at: string; ends_at: string }
export type DemoReminder = { id: string; title: string; remind_at: string; task_id: string | null; status: string }
export interface DemoData { lists: DemoList[]; tasks: DemoTask[]; schedule: DemoItem[]; reminders: DemoReminder[] }

export interface Proposal {
  id: string
  kind: string
  summary: string
  payload: Json
  status: 'proposed'
  error: null
  created_at: string
}

const rows = (v: unknown, cap: number): Json[] => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object').slice(0, cap) as Json[] : [])
const iso = (v: unknown) => (isIso(v) ? String(v) : null)

/** Takes what the browser sent and keeps only the fields the tools use, with sizes capped. Anything else is dropped. */
export function cleanSnapshot(raw: unknown): DemoData {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Json
  const tasks = rows(s.tasks, 2000).map((t): DemoTask => ({
    id: String(t.id ?? ''), list_id: String(t.list_id ?? ''), text: clip(t.text, 500), is_completed: t.is_completed === true,
    completed_at: iso(t.completed_at), due_at: iso(t.due_at), priority: t.priority === 'low' || t.priority === 'medium' || t.priority === 'high' ? t.priority : null,
  })).filter((t) => isUuid(t.id) && t.text)
  const open = tasks.filter((t) => !t.is_completed).slice(0, 300)
  const done = tasks.filter((t) => t.is_completed).sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at))).slice(0, 100)
  return {
    lists: rows(s.lists, 50).map((l) => ({ id: String(l.id ?? ''), name: clip(l.name, 100) })).filter((l) => isUuid(l.id)),
    tasks: [...open, ...done],
    schedule: rows(s.schedule, 500).map((i): DemoItem => ({ id: String(i.id ?? ''), title: clip(i.title, 200), kind: i.kind === 'appointment' ? 'appointment' : 'block', starts_at: String(iso(i.starts_at) ?? ''), ends_at: String(iso(i.ends_at) ?? '') }))
      .filter((i) => isUuid(i.id) && i.starts_at && i.ends_at),
    reminders: rows(s.reminders, 200).map((r): DemoReminder => ({ id: String(r.id ?? ''), title: clip(r.title, 200), remind_at: String(iso(r.remind_at) ?? ''), task_id: isUuid(r.task_id) ? r.task_id : null, status: String(r.status ?? '') }))
      .filter((r) => isUuid(r.id) && r.remind_at),
  }
}

const byDue = (a: DemoTask, b: DemoTask) => (a.due_at ?? '9999').localeCompare(b.due_at ?? '9999')

/**
 * The tools, answering from the copy. Read tools return what is in it. Proposal tools are checked by the shared code and added to
 * `proposals`; nothing is changed, here or anywhere. The model can also ask the page to keep or drop notes about the person, which go
 * back in `ui`. Like the online version, it never throws.
 */
export function snapshotTools(data: DemoData, proposals: Proposal[], ui: UiAction[] = [], notes?: Notes, when?: { tz: string; now: string }): (name: string, input: Json) => Promise<string> {
  const look: Lookup = {
    task: async (id) => data.tasks.find((t) => t.id === id) ?? null,
    hasList: async (id) => data.lists.some((l) => l.id === id),
    firstList: async () => data.lists[0]?.id ?? null,
    listName: async (id) => data.lists.find((l) => l.id === id)?.name ?? null,
    scheduleItem: async (id) => data.schedule.find((i) => i.id === id) ?? null,
    reminder: async (id) => data.reminders.find((r) => r.id === id) ?? null,
  }
  return async (name, input) => {
    try {
      switch (name) {
        case 'list_tasks': {
          let out = data.tasks
          if (input.status === 'open') out = out.filter((t) => !t.is_completed)
          if (input.status === 'completed') out = out.filter((t) => t.is_completed)
          if (isIso(input.due_before)) out = out.filter((t) => t.due_at && Date.parse(t.due_at) <= Date.parse(input.due_before as string))
          if (isIso(input.due_after)) out = out.filter((t) => t.due_at && Date.parse(t.due_at) >= Date.parse(input.due_after as string))
          return JSON.stringify([...out].sort(byDue).slice(0, 200).map(({ id, list_id, text, is_completed, due_at, priority }) => ({ id, list_id, text, is_completed, due_at, priority })))
        }
        case 'list_schedule': {
          if (!isIso(input.from) || !isIso(input.to)) return 'Error: from and to must be ISO date-times'
          const from = Date.parse(input.from)
          const to = Date.parse(input.to)
          return JSON.stringify(data.schedule.filter((i) => Date.parse(i.ends_at) >= from && Date.parse(i.starts_at) <= to)
            .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map(({ id, title, kind, starts_at, ends_at }) => ({ id, title, kind, starts_at, ends_at })))
        }
        case 'list_reminders':
          return JSON.stringify(data.reminders.filter((r) => r.status === 'pending').sort((a, b) => a.remind_at.localeCompare(b.remind_at))
            .slice(0, 100).map(({ id, title, remind_at, task_id }) => ({ id, title, remind_at, task_id })))
        default: {
          // Keeping or dropping a note about the person: the page saves it (this changes none of their tasks). Without `notes` these tools do not exist.
          const learnt = notes ? buildLearn(name, input, notes) : null
          if (learnt) {
            if (learnt.ok) ui.push(...learnt.ui)
            return learnt.reply
          }
          const shown = buildUi(name, input)
          if (shown) {
            if (shown.ok) ui.push(shown.ui)
            return shown.reply
          }
          const built = await buildProposal(name, input, look, when)
          if (!built) return 'Error: unknown tool'
          if (!built.ok) return built.reply
          proposals.push({ id: crypto.randomUUID(), kind: built.kind, summary: built.summary.slice(0, 300), payload: built.payload, status: 'proposed', error: null, created_at: new Date().toISOString() })
          return built.reply
        }
      }
    } catch {
      return 'Error: the tool failed'
    }
  }
}
