import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { addDays, startOfDay } from '../../lib/dates'
import { dayKey } from '../tasks/taskLog'

/** Tells the Activity map that a visit has just been kept, so it reads them again. */
export const CHECKED_IN = 'taskflow:checked-in'

/** Coming back after this long away is a new visit; coming back sooner is the same one. */
export const VISIT_GAP_MS = 30 * 60_000
/** While the person is using Taskflo, the time of their last move is kept at most this often. */
const ALIVE_MS = 60_000

/**
 * Keeps a check-in for the person: a visit is added to today when Taskflo is opened, and again when they come back to it after
 * VISIT_GAP_MS or more without touching it (the last move is remembered on this device, so a reload, or a second tab, is not a new visit).
 * Nothing is shown and nothing is said when it cannot be kept: that visit is simply not counted.
 */
export function useVisitRecorder() {
  const { user } = useAuth()
  const { loading, checkIn } = useStore()
  const record = useRef(checkIn)
  record.current = checkIn
  const id = user?.id
  useEffect(() => {
    if (!id || loading) return
    const mark = `taskflow.visit.${id}`
    let sending = false
    let stamped = 0
    const last = () => Number(localStorage.getItem(mark)) || 0
    const stamp = (t: number) => { stamped = t; try { localStorage.setItem(mark, String(t)) } catch { /* storage blocked: every opening counts as a visit */ } }
    const visit = () => {
      const now = Date.now()
      const before = last()
      if (before && now - before < VISIT_GAP_MS) { stamp(now); return }
      if (sending) return
      sending = true
      record.current(dayKey(new Date(now)))
        .then(() => { stamp(now); window.dispatchEvent(new Event(CHECKED_IN)) })
        .catch(() => undefined) // not kept: the next opening tries again
        .finally(() => { sending = false })
    }
    const alive = () => { const now = Date.now(); if (now - stamped >= ALIVE_MS && last() && now - last() < VISIT_GAP_MS) stamp(now) }
    const seen = () => { if (document.visibilityState === 'visible') visit() }
    visit()
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('pointerdown', alive, { passive: true })
    window.addEventListener('keydown', alive, { passive: true })
    return () => {
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener('pointerdown', alive)
      window.removeEventListener('keydown', alive)
    }
  }, [id, loading])
}

/** The visits kept for each day of the last `days` days, read again whenever one is added. Empty until they come, and where they cannot be read. */
export function useVisits(days: number): Record<string, number> {
  const { user } = useAuth()
  const { loading, loadCheckIns } = useStore()
  const read = useRef(loadCheckIns)
  read.current = loadCheckIns
  const [visits, setVisits] = useState<Record<string, number>>({})
  const id = user?.id
  useEffect(() => {
    if (!id || loading) return // the service is there once the data has come
    let live = true
    const since = dayKey(addDays(startOfDay(new Date()), -(days - 1)))
    const load = () => { void (async () => { try { const v = await read.current(since); if (live) setVisits(v) } catch { /* not readable now: the map stays as it is */ } })() }
    load()
    window.addEventListener(CHECKED_IN, load)
    return () => { live = false; window.removeEventListener(CHECKED_IN, load) }
  }, [id, days, loading])
  return visits
}
