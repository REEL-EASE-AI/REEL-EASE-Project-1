import { useState } from 'react'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { normalisePreferences } from '../../lib/preferences'
import { TWIN } from '../ai-assistant/twin'
import { Lines, SettingsCard, ToggleLine, UnavailableLine } from './ui'

/** What can tell you something, and what cannot yet. */
export function NotificationsCard() {
  const { settings, saveSettings } = useStore()
  const reminders = useAction()
  const ora = useAction()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
  const oraNotify = normalisePreferences(settings.preferences).oraNotify

  const setReminders = (on: boolean) => void reminders.run(async () => {
    if (!on) return saveSettings({ browser_notifications: false })
    if (typeof Notification === 'undefined') throw new Error('This browser does not support notifications')
    const result = await Notification.requestPermission()
    setPerm(result)
    if (result !== 'granted') throw new Error('Permission was not granted. Allow notifications for this site in your browser settings, then try again')
    await saveSettings({ browser_notifications: true })
  })

  return (
    <SettingsCard title="Notifications">
      <Lines>
        <UnavailableLine title="Email notifications">TaskFlow does not send email yet, other than the codes and links for signing in and resetting a password.</UnavailableLine>
        <UnavailableLine title="Push notifications">Push needs a push service, which TaskFlow does not have. Reminders can still show as browser notifications while TaskFlow is open.</UnavailableLine>

        <ToggleLine label="Task reminders" checked={settings.browser_notifications} disabled={reminders.busy || perm === 'unsupported'} onChange={setReminders}
          hint={perm === 'unsupported' ? 'This browser does not support notifications.' : 'Shows a browser notification when a reminder is due, while TaskFlow is open in a tab.'} />

        <ToggleLine label={`${TWIN.name} notifications`} checked={oraNotify} disabled={ora.busy}
          onChange={(on) => void ora.run(async () => { await saveSettings({ preferences: { ...settings.preferences, oraNotify: on } }) })}
          hint={`A dot on ${TWIN.name}'s button, and an entry in the bell, while a change waits for your approval.`} />
      </Lines>
      {(reminders.error || ora.error) && <div className="mt-3"><Notice tone="error">{reminders.error ?? ora.error}</Notice></div>}
    </SettingsCard>
  )
}
