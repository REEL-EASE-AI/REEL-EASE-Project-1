import { useEffect, useRef } from 'react'
import { useStore } from '../../app/DataProvider'
import { normalisePreferences } from '../../lib/preferences'

/**
 * Delivers due reminders as browser notifications while Taskflo is open in a tab, when the user has turned notifications on and granted
 * permission. This is the whole of it in demo mode, which has no server. Online, the server also sends the notification to the browser
 * (it arrives with Taskflo closed: see usePushSync and public/sw.js); both use the reminder's id as the notification's tag, so a
 * browser that has the page open and gets both shows one.
 */
export function useReminderNotifier(intervalMs = 30_000) {
  const { reminders, tasks, settings, updateReminder } = useStore()
  const latest = useRef({ reminders, tasks, settings, updateReminder })
  latest.current = { reminders, tasks, settings, updateReminder }

  useEffect(() => {
    const tick = () => {
      const { reminders: rs, tasks: ts, settings: s, updateReminder: mark } = latest.current
      // Push notifications must be on (that is the permission), and so must task reminders (that is what to announce).
      if (!s.browser_notifications || !normalisePreferences(s.preferences).reminderNotify) return
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      const now = Date.now()
      const done = new Set(ts.filter((t) => t.is_completed).map((t) => t.id))
      for (const r of rs) {
        if (r.status !== 'pending' || new Date(r.remind_at).getTime() > now) continue
        // A task that is done by the time its reminder is due needs no reminder: it is dropped, not announced.
        if (r.task_id && done.has(r.task_id)) { void mark(r.id, { status: 'cancelled' }).catch(() => undefined); continue }
        try {
          new Notification('Taskflo', { body: r.title, tag: r.id, icon: '/icon-192.png' })
        } catch {
          continue
        }
        // Mark as sent only after the notification was actually handed to the browser.
        void mark(r.id, { status: 'sent' }).catch(() => undefined)
      }
    }
    tick()
    const id = window.setInterval(tick, intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
}
