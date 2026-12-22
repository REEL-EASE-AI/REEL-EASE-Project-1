import { AccountCard } from './AccountCard'
import { NotificationsCard } from './NotificationsCard'
import { OraCard } from './OraCard'
import { PoliciesCard } from './PoliciesCard'
import { ProfileHeader } from './ProfileHeader'

/**
 * Profile and settings on one page: who you are (the header), how you sign in (Account settings) and how Taskflo reaches you
 * (Notifications). ORA has settings of its own, one click away, and the guide and policies are listed below Account settings.
 */
export function SettingsPage() {
  return (
    <div className="grid gap-6">
      <ProfileHeader />

      <OraCard />

      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="grid gap-6">
          <AccountCard />
          <PoliciesCard />
        </div>
        <NotificationsCard />
      </div>
    </div>
  )
}
