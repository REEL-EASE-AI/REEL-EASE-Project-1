import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider, RETRY } from '../../src/app/DataProvider'
import { AppShell } from '../../src/components/layout/AppShell'
import { backend, ServiceError } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

vi.mock('../../src/features/ai-assistant/AssistantProvider', async (original) => ({ ...(await original<object>()), useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

/** A page whose data did not come is not left on the 404 picture for good: it asks again by itself, and opens as soon as the data is there. */
const saved = { load: [...RETRY.load], extrasAfter: RETRY.extrasAfter }
beforeEach(() => {
  RETRY.load.splice(0, RETRY.load.length, 40, 40, 40, 40)
  RETRY.extrasAfter = 40
  localStorage.clear()
  window.matchMedia = ((q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  RETRY.load.splice(0, RETRY.load.length, ...saved.load)
  RETRY.extrasAfter = saved.extrasAfter
})

async function open(load: (real: () => ReturnType<ReturnType<typeof backend.data>['load']>) => Promise<unknown>) {
  await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  const real = backend.data.bind(backend)
  const fn = vi.fn()
  vi.spyOn(backend, 'data').mockImplementation((id: string) => {
    const service = real(id)
    fn.mockImplementation(() => load(() => service.load()))
    return Object.assign(Object.create(service), { load: fn })
  })
  render(
    <MemoryRouter initialEntries={['/app/tasks']}>
      <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route path="tasks" element={<p>the tasks</p>} /></Route></Routes></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  return fn
}

describe('a page whose data did not come', () => {
  it('tries again by itself, and opens the page without anything being pressed, as soon as the data comes', async () => {
    let calls = 0
    const load = await open(async (real) => {
      calls++
      if (calls < 3) throw new ServiceError('Network problem. Check your connection and try again')
      return real()
    })
    expect(await screen.findByRole('img', { name: '404' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('the tasks')).toBeInTheDocument(), { timeout: 3000 })
    expect(screen.queryByRole('img', { name: '404' })).not.toBeInTheDocument()
    expect(load.mock.calls.length).toBeGreaterThanOrEqual(3)
  })

  it('keeps trying, and stays on the picture, while the data still does not come', async () => {
    const load = await open(async () => { throw new ServiceError('Network problem. Check your connection and try again') })
    expect(await screen.findByRole('img', { name: '404' })).toBeInTheDocument()
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThanOrEqual(4), { timeout: 3000 })
    expect(screen.getByRole('img', { name: '404' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('asks again, a little later, for the reminders and the activity that a page opened without, and puts them in', async () => {
    let calls = 0
    await open(async (real) => {
      calls++
      const snap = (await real()) as unknown as Record<string, unknown>
      return calls === 1 ? { ...snap, reminders: [], actions: [], partial: true } : snap
    })
    expect(await screen.findByText('the tasks')).toBeInTheDocument() // the page opens with what came
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2), { timeout: 3000 })
    expect(screen.getByText('the tasks')).toBeInTheDocument()
  })
})
