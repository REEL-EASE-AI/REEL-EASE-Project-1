import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Notice } from '../../components/ui/Notice'
import { Switch } from '../../components/ui/Switch'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { useAction } from '../../hooks/useAction'
import { AccountSecurity } from './AccountSecurity'
import { MyLists } from './MyLists'
import { ProfileHeader } from './ProfileHeader'
import { YourTwin } from './YourTwin'

/** Profile and settings on one page: who you are, how you work, and how the app reaches you. */
export function SettingsPage() {
  const { mode } = useAuth()
  const { settings, saveSettings } = useStore()
  const notif = useAction()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

  const setNotifications = async (on: boolean) => {
    await notif.run(async () => {
      if (!on) return saveSettings({ browser_notifications: false })
      if (typeof Notification === 'undefined') throw new Error('This browser does not support notifications')
      const result = await Notification.requestPermission()
      setPerm(result)
      if (result !== 'granted') throw new Error('Permission was not granted. Allow notifications for this site in your browser settings, then try again')
      await saveSettings({ browser_notifications: true })
    })
  }

  return (
    <div className="grid gap-6">
      <ProfileHeader />

      <MyLists />

      <YourTwin />

      <div className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
        <section aria-label="Notifications and appearance" className="card p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Notifications</h2>
          <div className="mt-4 flex items-center justify-between gap-4">
            <p className="min-w-0 text-[14px]">Browser notifications</p>
            <Switch label="Browser notifications" checked={settings.browser_notifications} disabled={notif.busy || perm === 'unsupported'} onChange={(on) => void setNotifications(on)} />
          </div>
          {notif.error && <div className="mt-3"><Notice tone="error">{notif.error}</Notice></div>}

          <div className="mt-5 border-t border-line pt-5">
            <h2 className="text-[15px] font-semibold">Appearance</h2>
            <div className="mt-3"><ThemeToggle /></div>
          </div>
        </section>

        <section aria-label="Connections" className="card p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Connections</h2>
          <ul className="ruled mt-2 text-[14px]">
            <li className="flex justify-between gap-3 py-3"><span>Storage</span><span className="meta text-right">{mode === 'supabase' ? 'Supabase, synced across devices' : 'Demo mode, this browser only'}</span></li>
            <li className="flex justify-between gap-3 py-3"><span>Calendar sync</span><span className="meta">Not connected</span></li>
            <li className="flex justify-between gap-3 py-3"><span>Bookings</span><span className="meta text-right">Not connected. The assistant cannot book anything</span></li>
          </ul>
        </section>

        <AccountSecurity />
      </div>
    </div>
  )
}
