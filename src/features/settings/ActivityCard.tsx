import { useMemo } from 'react'
import { useMedia } from '../../hooks/useMedia'
import { HeatGrid, HeatLegend } from '../productivity/HeatGrid'
import { buildGrid, buildVisitDays, daysInLastMonths, PHONE_MONTHS, YEAR } from '../productivity/series'
import { useVisits } from '../productivity/useVisits'
import { SettingsCard } from './ui'

/** Narrower than `sm`: a phone held upright. */
const PHONE = '(max-width: 639px)'

/**
 * The days you checked in, mapped: a square for each day of the last year (the last six months on a phone), in blue, darker for the days you
 * opened Taskflo more times. A day counts when Taskflo was opened, whatever was done in it, so a day of ticking off nothing still shows.
 */
export function ActivityCard() {
  const phone = useMedia(PHONE)
  const length = phone ? daysInLastMonths(PHONE_MONTHS) : YEAR
  const visits = useVisits(YEAR)
  const grid = useMemo(() => buildGrid(buildVisitDays(length, visits), 'visits'), [length, visits])
  return (
    <SettingsCard title="Activity">
      <HeatGrid grid={grid} measure="visits" gap={phone ? 2 : 3} label={`Check-ins each day, for the last ${phone ? `${PHONE_MONTHS} months` : 'year'}`}
        footer={<HeatLegend className="mt-3" />} />
    </SettingsCard>
  )
}
