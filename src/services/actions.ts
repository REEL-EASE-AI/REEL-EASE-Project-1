import type { AiAction, NewScheduleInput, NewTaskInput, Snapshot, TaskPatch } from '../types'
import type { DataService } from './types'
import { ServiceError } from './types'

type P = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Runs an approved action through the normal data service, so validation and ownership still apply. */
export async function executeAction(data: DataService, action: AiAction, snap: Snapshot): Promise<void> {
  const p = action.payload as P
  switch (action.kind) {
    case 'create_tasks': {
      const tasks = (p.tasks as NewTaskInput[] | undefined) ?? []
      if (!tasks.length) throw new ServiceError('Nothing to add')
      for (const t of tasks) await data.createTask(t)
      return
    }
    case 'update_task':
      await data.updateTask(str(p.task_id), (p.patch ?? {}) as TaskPatch)
      return
    case 'complete_task':
      await data.updateTask(str(p.task_id), { is_completed: true })
      return
    case 'reopen_task':
      await data.updateTask(str(p.task_id), { is_completed: false })
      return
    case 'delete_task':
      await data.deleteTask(str(p.task_id))
      return
    case 'create_reminder':
      await data.createReminder({ title: str(p.title), remind_at: str(p.remind_at), task_id: (p.task_id as string) ?? null })
      return
    case 'accept_plan': {
      const blocks = (p.blocks as NewScheduleInput[] | undefined) ?? []
      if (!blocks.length) throw new ServiceError('Nothing to schedule')
      for (const b of blocks) await data.createScheduleItem({ ...b, kind: 'block', source: 'ai' })
      return
    }
    default:
      void snap
      throw new ServiceError('Unknown action')
  }
}
