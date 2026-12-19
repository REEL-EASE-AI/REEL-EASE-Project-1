import { useEffect, useRef } from 'react'
import { useStore } from '../../app/DataProvider'
import { normalisePreferences } from '../../lib/preferences'

/**
 * Delivers due reminders as browser notifications, but only while Taskflo is open in a tab
 * and the user has turned notifications on and granted permission. There is no background push
 * or email delivery yet, and the Settings page says so.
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
