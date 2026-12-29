import { CalendarTimeline } from './CalendarTimeline'
import { ProjectCards } from './ProjectCards'
import { SidePanel } from './SidePanel'

/** Centre column (lists and calendar) beside the day panel, as a desktop workspace. */
export function DashboardPage() {
  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
      <div className="rail-scroll min-w-0 flex-1 lg:flex lg:flex-col lg:overflow-y-auto">
        <div className="px-4 pb-0 pt-6 sm:px-6 lg:shrink-0 lg:px-8"><ProjectCards /></div>
        {/* On a desktop the calendar takes the rest of the column, so it runs down to the bottom of the screen instead of stopping short. */}
        <div className="bg-card dark:bg-page lg:flex lg:flex-1 lg:flex-col"><CalendarTimeline /></div>
      </div>
      <SidePanel />
    </div>
  )
}
