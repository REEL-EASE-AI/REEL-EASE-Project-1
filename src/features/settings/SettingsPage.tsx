import { AccountCard } from './AccountCard'
import { ActivityCard } from './ActivityCard'
import { NotificationsCard } from './NotificationsCard'
import { OraCard } from './OraCard'
import { ProfileHeader } from './ProfileHeader'

/**
 * Profile and settings on one page: who you are (the header) and what you have done so far (Activity), how Taskflo reaches you (Notifications) and, last, deleting the account.
 * ORA has settings of its own, one click away. The guide and the policies are not here: they are in the footer of the public pages.
 */
export function SettingsPage() {
  return (
    <div className="grid gap-6">
      <ProfileHeader />

      <ActivityCard />

      <OraCard />

      <NotificationsCard />

      <AccountCard />
    </div>
  )
}
