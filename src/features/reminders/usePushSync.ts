import { useEffect } from 'react'
import { useStore } from '../../app/DataProvider'
import { ensurePush, pushSupported } from '../../lib/push'
import { backend } from '../../services'

/**
 * Keeps this browser's subscription to notifications (the ones that arrive with Taskflo closed) in step with the setting: when it is
 * on and the browser has allowed notifications, the server is told about this browser each time the app opens, so a subscription the
 * browser renewed, or one the person made on another account here, is not left pointing at the wrong place. Quiet when it cannot
 * (demo mode, a server with no key pair, a browser without push): reminders are then shown while the page is open, by the notifier.
 */
export function usePushSync() {
  const { settings } = useStore()
  const on = settings.browser_notifications
  useEffect(() => {
    if (!on || !pushSupported() || Notification.permission !== 'granted') return
    let cancelled = false
    void (async () => {
      const key = await backend.notify.pushKey()
      if (key && !cancelled) await ensurePush(key)
    })().catch(() => undefined)
    return () => { cancelled = true }
  }, [on])
}
