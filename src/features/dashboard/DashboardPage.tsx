import { CalendarTimeline } from './CalendarTimeline'
import { ProjectCards } from './ProjectCards'
import { SidePanel } from './SidePanel'

/** Centre column (lists and calendar) beside the day panel, as a desktop workspace. */
export function DashboardPage() {
  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
      <div className="rail-scroll min-w-0 flex-1 lg:overflow-y-auto">
        <div className="px-4 pb-0 pt-6 sm:px-6 lg:px-8"><ProjectCards /></div>
        <div className="bg-card"><CalendarTimeline /></div>
      </div>
      <SidePanel />
    </div>
  )
}
