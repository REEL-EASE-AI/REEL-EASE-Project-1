import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { normalisePreferences } from '../../lib/preferences'
import { backend } from '../../services'
import { TWIN } from '../ai-assistant/twin'
import { Lines, SettingsCard, ToggleLine } from './ui'

/** What may tell you something, and what about. */
export function NotificationsCard() {
  const { mode } = useAuth()
  const { settings, saveSettings } = useStore()
  const email = useAction()
  const push = useAction()
  const choice = useAction()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  const prefs = normalisePreferences(settings.preferences)

  // Turning email on is refused unless the server can really send it, so the switch is never on for something that would not happen.
  const setEmail = (on: boolean) => void email.run(async () => {
    if (on && !(await backend.notify.emailReady())) throw new Error('Email reminders are not set up on this server yet, so nothing would be sent. Nothing was changed.')
    await saveSettings({ preferences: { ...settings.preferences, emailNotify: on } })
  })
  const setPush = (on: boolean) => void push.run(async () => {
    if (!on) return saveSettings({ browser_notifications: false })
    if (typeof Notification === 'undefined') throw new Error('This browser does not support notifications')
    const result = await Notification.requestPermission()
    setPerm(result)
    if (result !== 'granted') throw new Error('Permission was not granted. Allow notifications for this site in your browser settings, then try again')
    await saveSettings({ browser_notifications: true })
  })
  const setChoice = (patch: Partial<typeof prefs>) => void choice.run(async () => { await saveSettings({ preferences: { ...settings.preferences, ...patch } }) })

  return (
    <SettingsCard title="Notifications">
      <Lines>
        <ToggleLine label="Email notifications" checked={prefs.emailNotify} disabled={email.busy || mode === 'demo'} onChange={setEmail}
          why="Emails are sent by the online version of Taskflo. Demo mode sends none." />

        <ToggleLine label="Push notifications" checked={settings.browser_notifications} disabled={push.busy || perm === 'unsupported'} onChange={setPush}
          why="This browser does not support notifications." />

        <ToggleLine label="Task reminders" checked={prefs.reminderNotify} disabled={choice.busy} onChange={(on) => setChoice({ reminderNotify: on })} />

        <ToggleLine label={`${TWIN.full} notifications`} checked={prefs.oraNotify} disabled={choice.busy} onChange={(on) => setChoice({ oraNotify: on })} />
      </Lines>
      {(email.error || push.error || choice.error) && <div className="mt-3"><Notice tone="error">{email.error ?? push.error ?? choice.error}</Notice></div>}
    </SettingsCard>
  )
}
