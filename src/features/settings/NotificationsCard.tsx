import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { normalisePreferences } from '../../lib/preferences'
import { ensurePush, forgetPush, pushSupported } from '../../lib/push'
import { backend } from '../../services'
import { Lines, SettingsCard, ToggleLine } from './ui'

/** What may tell you something, and what about. */
export function NotificationsCard() {
  const { mode } = useAuth()
  const { settings, saveSettings } = useStore()
  // One for the whole card: what the last switch said replaces what an earlier one did, so a message about the email switch is not left on
  // the screen after the push switch has been turned on.
  const act = useAction()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  const prefs = normalisePreferences(settings.preferences)

  // Turning email on is refused unless the server can really send it, so the switch is never on for something that would not happen.
  const setEmail = (on: boolean) => void act.run(async () => {
    if (on && !(await backend.notify.emailReady())) throw new Error('Email reminders are not set up on this server yet, so nothing would be sent. Nothing was changed.')
    await saveSettings({ preferences: { ...settings.preferences, emailNotify: on } })
  })
  const setPush = (on: boolean) => void act.run(async () => {
    if (!on) {
      await forgetPush() // this browser is no longer sent reminders
      return saveSettings({ browser_notifications: false })
    }
    if (typeof Notification === 'undefined') throw new Error('This browser does not support notifications')
    const result = await Notification.requestPermission()
    setPerm(result)
    if (result !== 'granted') throw new Error('Permission was not granted. Allow notifications for this site in your browser settings')
    await saveSettings({ browser_notifications: true })
    // Online, the server can send them to this browser with Taskflo closed. It is on either way: while the page is open they are shown from here.
    const key = await backend.notify.pushKey().catch(() => null)
    if (key) {
      try {
        if (!pushSupported()) throw new Error('unsupported')
        await ensurePush(key)
      } catch {
        throw new Error('Reminders will show while Taskflo is open, but this browser would not set up notifications for when it is closed.')
      }
    }
  })
  const setChoice = (patch: Partial<typeof prefs>) => void act.run(async () => { await saveSettings({ preferences: { ...settings.preferences, ...patch } }) })

  return (
    <SettingsCard title="Notifications" collapsible>
      <Lines>
        <ToggleLine label="Email notifications" checked={prefs.emailNotify} disabled={act.busy || mode === 'demo'} onChange={setEmail}
          why="Emails are sent by the online version of Taskflo. Demo mode sends none." />

        <ToggleLine label="Push notifications" checked={settings.browser_notifications} disabled={act.busy || perm === 'unsupported'} onChange={setPush}
          why="This browser does not support notifications." />

        <ToggleLine label="Task reminders" checked={prefs.reminderNotify} disabled={act.busy} onChange={(on) => setChoice({ reminderNotify: on })} />
      </Lines>
      {act.error && <div className="mt-3"><Notice tone="error">{act.error}</Notice></div>}
    </SettingsCard>
  )
}
