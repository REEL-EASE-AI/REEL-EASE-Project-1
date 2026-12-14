import { useEffect, useRef } from 'react'
import { useStore } from '../../app/DataProvider'

/**
 * Delivers due reminders as browser notifications, but only while TaskFlow is open in a tab
 * and the user has turned notifications on and granted permission. There is no background push
 * or email delivery yet, and the Settings page says so.
 */
export function useReminderNotifier(intervalMs = 30_000) {
  const { reminders, settings, updateReminder } = useStore()
  const latest = useRef({ reminders, settings, updateReminder })
  latest.current = { reminders, settings, updateReminder }

  useEffect(() => {
    const tick = () => {
      const { reminders: rs, settings: s, updateReminder: mark } = latest.current
      if (!s.browser_notifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      const now = Date.now()
      for (const r of rs) {
        if (r.status !== 'pending' || new Date(r.remind_at).getTime() > now) continue
        try {
          new Notification('TaskFlow AI', { body: r.title, tag: r.id })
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
