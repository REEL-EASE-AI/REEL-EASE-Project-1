import { useState, type FormEvent } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Notice'
import { Switch } from '../../components/ui/Switch'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { useAction } from '../../hooks/useAction'
import { AccountSecurity } from './AccountSecurity'
import { MyLists } from './MyLists'
import { ProfileHeader } from './ProfileHeader'

/** Profile and settings on one page: who you are, how you work, and how the app reaches you. */
export function SettingsPage() {
  const { mode } = useAuth()
  const { settings, saveSettings } = useStore()
  const [start, setStart] = useState(settings.day_start)
  const [end, setEnd] = useState(settings.day_end)
  const [dayError, setDayError] = useState<string | null>(null)
  const [daySaved, setDaySaved] = useState(false)
  const day = useAction()
  const notif = useAction()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

  const dayChanged = start !== settings.day_start || end !== settings.day_end

  const saveDay = async (e: FormEvent) => {
    e.preventDefault()
    setDaySaved(false)
    if (end <= start) return setDayError('Your day must end after it starts')
    setDayError(null)
    const ok = await day.run(async () => { await saveSettings({ day_start: start, day_end: end }); return true })
    if (ok) setDaySaved(true)
  }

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

  const timeBox = 'h-10 w-full rounded-control border border-line bg-card px-3 text-[14px] transition-colors duration-150 ease-calm hover:border-ink/25'

  return (
    <div className="grid gap-6">
      <ProfileHeader />

      <MyLists />

      <div className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
          <section aria-label="Notifications" className="card p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Notifications</h2>
            <div className="mt-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[14px]">Browser notifications</p>
                <p className="meta mt-0.5">Reminders pop up while TaskFlow is open in a tab on this device. There is no email or phone push yet.</p>
                <p className="meta mt-1">Browser permission: {perm}</p>
              </div>
              <Switch label="Browser notifications" checked={settings.browser_notifications} disabled={notif.busy || perm === 'unsupported'} onChange={(on) => void setNotifications(on)} />
            </div>
            {notif.error && <div className="mt-3"><Notice tone="error">{notif.error}</Notice></div>}

            <form onSubmit={saveDay} noValidate className="mt-5 border-t border-line pt-5">
              <p className="text-[14px] font-medium">Your day</p>
              <p className="meta mt-0.5">The assistant plans inside these hours.</p>
              <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-3">
                <div>
                  <label htmlFor="day-from" className="label block">From</label>
                  <input id="day-from" type="time" value={start} onChange={(e) => { setStart(e.target.value); setDaySaved(false) }} className={`${timeBox} mt-1.5`} />
                </div>
                <div>
                  <label htmlFor="day-to" className="label block">To</label>
                  <input id="day-to" type="time" value={end} onChange={(e) => { setEnd(e.target.value); setDaySaved(false) }} className={`${timeBox} mt-1.5`} />
                </div>
              </div>
              {(dayError || day.error) && <div className="mt-3"><Notice tone="error">{dayError ?? day.error}</Notice></div>}
              <div className="mt-3 flex items-center gap-3">
                <Button type="submit" size="sm" disabled={day.busy || !dayChanged}>Save</Button>
                {daySaved && <span role="status" className="text-[13px] text-accent">Saved</span>}
              </div>
            </form>
          </section>

          <AccountSecurity />

          <div className="grid gap-6">
          <section aria-label="Appearance" className="card p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Appearance</h2>
            <div className="mt-3"><ThemeToggle /></div>
          </section>

          <section aria-label="Connections" className="card p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Connections</h2>
            <ul className="ruled mt-2 text-[14px]">
              <li className="flex justify-between gap-3 py-3"><span>Storage</span><span className="meta text-right">{mode === 'supabase' ? 'Supabase, synced across devices' : 'Demo mode, this browser only'}</span></li>
              <li className="flex justify-between gap-3 py-3"><span>Calendar sync</span><span className="meta">Not connected</span></li>
              <li className="flex justify-between gap-3 py-3"><span>Bookings</span><span className="meta text-right">Not connected. The assistant cannot book anything</span></li>
            </ul>
          </section>
          </div>
      </div>
    </div>
  )
}
