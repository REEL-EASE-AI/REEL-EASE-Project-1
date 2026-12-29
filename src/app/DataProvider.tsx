import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { backend } from '../services'
import type { DataService } from '../services/types'
import type {
  NewScheduleInput, NewTaskInput, Reminder, ScheduleItem, SchedulePatch, Snapshot, Task, TaskList, TaskPatch, UserSettings,
} from '../types'
import { setTimeZone } from '../lib/dates'
import { normalisePreferences } from '../lib/preferences'
import { useAuth } from './AuthProvider'

/**
 * When a load did not come, the next try is made after `load` ms (a little later each time, and then every half minute). A page that opened without its
 * reminders or activity asks for them again after `extrasAfter` ms, up to `extrasTries` times. (An object, so a test can make the waits short.)
 */
export const RETRY = { load: [3000, 6000, 12000, 30000], extrasAfter: 8000, extrasTries: 3 }

const EMPTY: Snapshot = {
  lists: [], tasks: [], schedule: [], reminders: [], actions: [],
  settings: { display_name: null, avatar_url: null, browser_notifications: false, day_start: '09:00', day_end: '17:00' },
}

interface Store extends Snapshot {
  loading: boolean
  loadError: string | null
  reload(): Promise<void>
  /** Re-reads data without showing the loading screen. */
  refresh(): Promise<void>
  openCount(listId: string): number
  createList(name: string): Promise<TaskList>
  renameList(id: string, name: string): Promise<void>
  deleteList(id: string): Promise<void>
  createTask(input: NewTaskInput): Promise<Task>
  updateTask(id: string, patch: TaskPatch): Promise<void>
  deleteTask(id: string): Promise<void>
  createScheduleItem(input: NewScheduleInput): Promise<ScheduleItem>
  updateScheduleItem(id: string, patch: SchedulePatch): Promise<void>
  deleteScheduleItem(id: string): Promise<void>
  createReminder(input: { title: string; remind_at: string; task_id?: string | null }): Promise<Reminder>
  updateReminder(id: string, patch: Partial<Pick<Reminder, 'remind_at' | 'status' | 'title'>>): Promise<void>
  deleteReminder(id: string): Promise<void>
  saveSettings(patch: Partial<UserSettings>): Promise<void>
  /** Deletes ORA's finished activity entries (optionally only older than N days). Resolves with how many were deleted. */
  deleteActivity(olderThanDays?: number): Promise<number>
  /** Sends the team a message from the person. Resolves once it is stored. */
  sendFeedback(message: string, page: string): Promise<void>
  /** Adds a visit to this day (YYYY-MM-DD) in the person's check-ins. */
  checkIn(day: string): Promise<void>
  /** The visits kept for each day from `since` (YYYY-MM-DD) on. */
  loadCheckIns(since: string): Promise<Record<string, number>>
}

const Ctx = createContext<Store | null>(null)

/**
 * State only changes after the service confirms the write. A failed save throws,
 * the screen shows the error, and nothing in the list pretends it worked.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [snap, setSnap] = useState<Snapshot>(EMPTY)
  // Days and times are read in the zone the person chose. This is set while rendering, so everything drawn in this pass uses it.
  setTimeZone(normalisePreferences(snap.settings.preferences).timeZone)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [failed, setFailed] = useState(0) // how many loads in a row did not come
  const svc = useRef<DataService | null>(null)
  const extras = useRef(0) // how many times the reminders and activity have been asked for again after a partial load

  const load = useCallback(async (silent: boolean) => {
    if (!user) return
    svc.current = backend.data(user.id)
    if (!silent) setLoading(true)
    try {
      const next = await svc.current.load()
      setSnap(next)
      setLoadError(null)
      setFailed(0)
      // The page opened without its reminders or the assistant's activity: they are asked for again soon (a few times), quietly.
      if (next.partial && extras.current < RETRY.extrasTries) { extras.current++; window.setTimeout(() => void load(true), RETRY.extrasAfter) } else if (!next.partial) extras.current = 0
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your data')
      setFailed((n) => n + 1)
    } finally {
      setLoading(false)
    }
  }, [user])
  const reload = useCallback(() => load(false), [load])
  const refresh = useCallback(() => load(true), [load])

  useEffect(() => {
    if (!user) {
      setSnap(EMPTY)
      return
    }
    void reload()
  }, [user, reload])

  // While the page cannot be shown for want of its data, the load is tried again by itself (a little later each time), when the network comes back, and
  // when the person returns to the tab, so the page opens as soon as it can and nobody has to press anything. "Try again" is the same, at once.
  useEffect(() => {
    if (!loadError || !user) return
    const timer = window.setTimeout(() => void load(true), RETRY.load[Math.min(failed, RETRY.load.length) - 1] ?? RETRY.load[0]!)
    const now = () => { if (document.visibilityState === 'visible') void load(true) }
    window.addEventListener('online', now)
    document.addEventListener('visibilitychange', now)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', now)
      document.removeEventListener('visibilitychange', now)
    }
  }, [loadError, failed, user, load])

  const s = () => {
    if (!svc.current) throw new Error('Not signed in')
    return svc.current
  }

  const store = useMemo<Store>(() => ({
    ...snap,
    loading,
    loadError,
    reload,
    refresh,
    openCount: (listId) => snap.tasks.filter((t) => t.list_id === listId && !t.is_completed).length,
    async createList(name) {
      const l = await s().createList(name)
      setSnap((p) => ({ ...p, lists: [...p.lists, l] }))
      return l
    },
    async renameList(id, name) {
      const l = await s().renameList(id, name)
      setSnap((p) => ({ ...p, lists: p.lists.map((x) => (x.id === id ? l : x)) }))
    },
    async deleteList(id) {
      await s().deleteList(id)
      setSnap((p) => {
        const gone = new Set(p.tasks.filter((t) => t.list_id === id).map((t) => t.id))
        return {
          ...p,
          lists: p.lists.filter((l) => l.id !== id),
          tasks: p.tasks.filter((t) => t.list_id !== id),
          reminders: p.reminders.filter((r) => !r.task_id || !gone.has(r.task_id)),
        }
      })
    },
    async createTask(input) {
      const t = await s().createTask(input)
      setSnap((p) => ({ ...p, tasks: [...p.tasks, t] }))
      return t
    },
    async updateTask(id, patch) {
      const t = await s().updateTask(id, patch)
      setSnap((p) => ({ ...p, tasks: p.tasks.map((x) => (x.id === id ? t : x)) }))
    },
    async deleteTask(id) {
      await s().deleteTask(id)
      setSnap((p) => ({
        ...p,
        tasks: p.tasks.filter((t) => t.id !== id),
        reminders: p.reminders.filter((r) => r.task_id !== id),
      }))
    },
    async createScheduleItem(input) {
      const i = await s().createScheduleItem(input)
      setSnap((p) => ({ ...p, schedule: [...p.schedule, i].sort((a, b) => a.starts_at.localeCompare(b.starts_at)) }))
      return i
    },
    async updateScheduleItem(id, patch) {
      const i = await s().updateScheduleItem(id, patch)
      setSnap((p) => ({ ...p, schedule: p.schedule.map((x) => (x.id === id ? i : x)).sort((a, b) => a.starts_at.localeCompare(b.starts_at)) }))
    },
    async deleteScheduleItem(id) {
      await s().deleteScheduleItem(id)
      setSnap((p) => ({ ...p, schedule: p.schedule.filter((x) => x.id !== id) }))
    },
    async createReminder(input) {
      const r = await s().createReminder(input)
      setSnap((p) => ({ ...p, reminders: [...p.reminders, r] }))
      return r
    },
    async updateReminder(id, patch) {
      const r = await s().updateReminder(id, patch)
      setSnap((p) => ({ ...p, reminders: p.reminders.map((x) => (x.id === id ? r : x)) }))
    },
    async deleteReminder(id) {
      await s().deleteReminder(id)
      setSnap((p) => ({ ...p, reminders: p.reminders.filter((x) => x.id !== id) }))
    },
    async saveSettings(patch) {
      const settings = await s().saveSettings(patch)
      setSnap((p) => ({ ...p, settings }))
    },
    sendFeedback: (message, page) => s().sendFeedback(message, page),
    checkIn: (day) => s().checkIn(day),
    loadCheckIns: (since) => s().loadCheckIns(since),
    async deleteActivity(olderThanDays) {
      const count = await s().deleteActivity(olderThanDays)
      const cutoff = olderThanDays ? Date.now() - olderThanDays * 86_400_000 : Infinity
      setSnap((p) => ({ ...p, actions: p.actions.filter((a) => a.status === 'proposed' || Date.parse(a.created_at) >= cutoff) }))
      return count
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [snap, loading, loadError, reload, refresh])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore must be used inside DataProvider')
  return v
}
