import type { Task } from '../../types'
import { tickedAt } from '../dashboard/todayTasks'

/**
 * A task that is ticked off stays in the My Tasks list for this long, then slips away from it. It is not gone: the Task history lists every
 * completed task from the moment it is ticked (it reads them from the data), and keeps them there after they have left this list.
 */
export const DONE_LISTED_MS = 60 * 60 * 1000

/**
 * When a completed task leaves the list: an hour after it was ticked. The time the tick was made in this browser is believed first (it does
 * not depend on the clock of the server), else the time the server recorded, else, for an old task that has none, when it was made.
 */
export function listedUntil(t: Task): number {
  const at = tickedAt.get(t.id) ?? Date.parse(t.completed_at ?? t.created_at)
  return (Number.isFinite(at) ? at : 0) + DONE_LISTED_MS
}
