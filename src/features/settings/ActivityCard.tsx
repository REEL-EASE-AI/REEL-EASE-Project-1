import { useMemo } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useMedia } from '../../hooks/useMedia'
import { HeatGrid, HeatLegend } from '../productivity/HeatGrid'
import { buildActivityDays, buildGrid, daysInLastMonths, PHONE_MONTHS, YEAR } from '../productivity/series'
import { useTaskLog } from '../productivity/useTaskLog'
import { useVisits } from '../productivity/useVisits'
import { SettingsCard } from './ui'

/** Narrower than `sm`: a phone held upright. */
const PHONE = '(max-width: 639px)'

/**
 * The days you used Taskflo, mapped: a square for each day of the last year (the last six months on a phone), in blue. A day Taskflo was only opened is
 * the first shade; adding, completing and deleting tasks each make it darker (see `gradeOf`).
 */
export function ActivityCard() {
  const phone = useMedia(PHONE)
  const length = phone ? daysInLastMonths(PHONE_MONTHS) : YEAR
  const { tasks } = useStore()
  const { user } = useAuth()
  const log = useTaskLog(user?.id ?? '')
  const visits = useVisits(YEAR)
  const grid = useMemo(() => buildGrid(buildActivityDays(length, tasks, log, visits), 'activity'), [length, tasks, log, visits])
  return (
    <SettingsCard title="Activity">
      <HeatGrid grid={grid} measure="activity" gap={phone ? 2 : 3} label={`Activity each day, for the last ${phone ? `${PHONE_MONTHS} months` : 'year'}`}
        footer={<HeatLegend className="mt-3" />} />
    </SettingsCard>
  )
}
