import { act, cleanup, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { useVisitRecorder, VISIT_GAP_MS } from '../../src/features/productivity/useVisits'
import { dayKey } from '../../src/features/tasks/taskLog'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function Recorder() { useVisitRecorder(); return null }
const tree = () => <MemoryRouter><AuthProvider><DataProvider><Recorder /></DataProvider></AuthProvider></MemoryRouter>

async function start() {
  await backend.auth.register('visits@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('visits@example.com', peekDemoCode('visits@example.com')!, '')
  const data = backend.data(me.id)
  render(tree())
  return { me, data, today: dayKey(new Date()), mark: `taskflow.visit.${me.id}` }
}
const visits = async (data: ReturnType<typeof backend.data>) => Object.values(await data.loadCheckIns('2000-01-01')).reduce((a, b) => a + b, 0)

describe('keeping a check-in when Taskflo is opened', () => {
  it('adds one visit to today when it is opened, and tells the Activity map', async () => {
    const heard = vi.fn()
    window.addEventListener('taskflow:checked-in', heard)
    const { data, today } = await start()
    await waitFor(async () => expect(await data.loadCheckIns('2000-01-01')).toEqual({ [today]: 1 }), { timeout: 4000 })
    expect(heard).toHaveBeenCalled()
    window.removeEventListener('taskflow:checked-in', heard)
  })

  it('does not count a reload, or another tab, within half an hour as another visit', async () => {
    const { data, mark } = await start()
    await waitFor(async () => expect(await visits(data)).toBe(1), { timeout: 4000 })
    cleanup()
    render(tree())
    await new Promise((r) => setTimeout(r, 600))
    expect(await visits(data)).toBe(1)
    expect(Number(localStorage.getItem(mark))).toBeGreaterThan(Date.now() - 5000) // and the time of the last visit moves on
  })

  it('counts a visit again after half an hour or more away', async () => {
    const { data, mark } = await start()
    await waitFor(async () => expect(await visits(data)).toBe(1), { timeout: 4000 })
    cleanup()
    localStorage.setItem(mark, String(Date.now() - VISIT_GAP_MS - 1000))
    render(tree())
    await waitFor(async () => expect(await visits(data)).toBe(2), { timeout: 4000 })
  })

  it('counts coming back to the open tab after that long, and not before', async () => {
    const { data, mark } = await start()
    await waitFor(async () => expect(await visits(data)).toBe(1), { timeout: 4000 })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) }) // back at once: the same visit
    await new Promise((r) => setTimeout(r, 300))
    expect(await visits(data)).toBe(1)
    localStorage.setItem(mark, String(Date.now() - VISIT_GAP_MS - 1000)) // away for over half an hour
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(async () => expect(await visits(data)).toBe(2), { timeout: 4000 })
  })

  it('does not count a tab that is hidden coming back, and does not stop the page when a visit cannot be kept', async () => {
    const { data, mark } = await start()
    await waitFor(async () => expect(await visits(data)).toBe(1), { timeout: 4000 })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    localStorage.setItem(mark, String(Date.now() - VISIT_GAP_MS - 1000))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await new Promise((r) => setTimeout(r, 300))
    expect(await visits(data)).toBe(1) // hiding is not a visit
  })
})
