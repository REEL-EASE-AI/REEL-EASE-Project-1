import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { ProtectedRoute } from '../../src/app/ProtectedRoute'
import { AppShell } from '../../src/components/layout/AppShell'
import { LoadingOverlay } from '../../src/components/ui/DotLoader'
import { hold, isLoading, loadingAtOnce, release, subscribeLoading, useLoadingHold } from '../../src/lib/loading'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

// The dashboard's assistant button has a context of its own that is not what this file is about.
vi.mock('../../src/features/ai-assistant/AssistantProvider', async (original) => ({ ...(await original<object>()), useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

const settle = () => { if (vi.isFakeTimers()) act(() => { vi.advanceTimersByTime(300) }) }
const loaders = () => screen.queryAllByRole('status', { name: 'Loading' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) // the picture itself is tested in dotLoader.test.tsx
})
afterEach(() => {
  cleanup()
  settle()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the one loading screen: when it is up', () => {
  it('is up from the first hold to the last, and goes a moment after the last is lifted', () => {
    expect(isLoading()).toBe(false)
    hold('a'); hold('b')
    expect(isLoading()).toBe(true)
    release('a')
    settle()
    expect(isLoading()).toBe(true) // b still holds it
    release('b')
    expect(isLoading()).toBe(true) // not yet: a hold may be taken in this very moment
    settle()
    expect(isLoading()).toBe(false)
  })

  it('stays one loading, with no gap, when one hold is lifted and the next is taken straight after', () => {
    const seen: boolean[] = []
    const off = subscribeLoading(() => seen.push(isLoading()))
    hold('page'); release('page'); hold('data'); settle()
    release('data'); settle()
    off()
    expect(seen).toEqual([true, false]) // up once, down once, and never down in between
  })

  it('shows at once only when a hold asks for it, and forgets that when it goes down', () => {
    hold('a'); expect(loadingAtOnce()).toBe(false)
    hold('b', true); expect(loadingAtOnce()).toBe(true)
    release('a'); release('b'); settle()
    expect(loadingAtOnce()).toBe(false)
  })
})

describe('the loading screen on the page', () => {
  it('is nothing at all while nothing is being loaded', () => {
    render(<LoadingOverlay />)
    expect(loaders()).toHaveLength(0)
  })

  it('is one picture over the page, announced as loading, invisible for the first moments so a quick load shows nothing', () => {
    render(<LoadingOverlay />)
    act(() => hold('a'))
    expect(loaders()).toHaveLength(1)
    const cover = loaders()[0]!.closest('.fixed')!
    expect(cover).toHaveClass('inset-0', 'opacity-0', 'pointer-events-none')
    act(() => { vi.advanceTimersByTime(200) })
    expect(cover).toHaveClass('opacity-100')
    expect(cover).not.toHaveClass('pointer-events-none')
    act(() => release('a')); settle()
    expect(loaders()).toHaveLength(0)
  })

  it('shows at once on a refresh', () => {
    render(<LoadingOverlay />)
    act(() => hold('boot', true))
    expect(loaders()[0]!.closest('.fixed')).toHaveClass('opacity-100')
    act(() => release('boot')); settle()
  })

  it('is the same picture all the way through, not a new one for each thing that is loaded: it is not taken down and started over when one hold hands over to the next', () => {
    const view = render(<LoadingOverlay />)
    act(() => hold('boot', true))
    const first = view.container.querySelector('canvas')!
    act(() => hold('account'))
    act(() => release('boot'))
    act(() => { vi.advanceTimersByTime(50) })
    act(() => hold('data'))
    act(() => release('account'))
    settle()
    expect(isLoading()).toBe(true)
    expect(loaders()).toHaveLength(1)
    expect(view.container.querySelector('canvas')).toBe(first)
    expect(first.isConnected).toBe(true)
    act(() => release('data')); settle()
    expect(view.container.querySelector('canvas')).toBeNull()
  })
})

describe('holding it while a component works', () => {
  function Work({ children }: { children?: never }) {
    const [on, setOn] = useState(true)
    useLoadingHold(on)
    useEffect(() => { (window as unknown as { finish: () => void }).finish = () => setOn(false) }, [])
    return <p>{children ?? 'page'}</p>
  }

  it('holds the screen while it says it is working, lifts it when it is done, and lifts it when it goes', () => {
    render(<><LoadingOverlay /><Work /></>)
    expect(isLoading()).toBe(true)
    expect(loaders()).toHaveLength(1)
    act(() => (window as unknown as { finish: () => void }).finish()); settle()
    expect(isLoading()).toBe(false)
    cleanup()
    render(<Work />)
    expect(isLoading()).toBe(true)
    cleanup(); settle()
    expect(isLoading()).toBe(false)
  })
})

describe('the pages that need the person’s account', () => {
  async function withAuth(loading: boolean) {
    vi.doMock('../../src/app/AuthProvider', () => ({ useAuth: () => ({ user: null, loading, holding: false }) }))
    vi.resetModules() // so the guards pick up the pretend account, and the loading screen they share with the overlay below is the same one
    const guards = await import('../../src/app/ProtectedRoute')
    const { LoadingOverlay: Overlay } = await import('../../src/components/ui/DotLoader')
    return { ...guards, Overlay }
  }
  afterEach(() => { vi.doUnmock('../../src/app/AuthProvider'); vi.resetModules() })

  it('hold the one loading screen while they find out who this is, and show nothing of their own', async () => {
    const { ProtectedRoute: Protected, PublicOnlyRoute: PublicOnly, Overlay } = await withAuth(true)
    for (const Guard of [Protected, PublicOnly]) {
      const view = render(<MemoryRouter><Overlay /><Routes><Route element={<Guard />}><Route path="/" element={<p>private</p>} /></Route></Routes></MemoryRouter>)
      expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(1)
      expect(screen.queryByText('private')).not.toBeInTheDocument()
      view.unmount(); settle()
    }
  })

  it('let go of it once they know', async () => {
    const { PublicOnlyRoute: PublicOnly, Overlay } = await withAuth(false)
    render(<MemoryRouter><Overlay /><Routes><Route element={<PublicOnly />}><Route path="/" element={<p>the log-in page</p>} /></Route></Routes></MemoryRouter>)
    settle()
    expect(screen.getByText('the log-in page')).toBeInTheDocument()
    expect(screen.queryAllByRole('status', { name: 'Loading' })).toHaveLength(0)
  })
})

describe('the dashboard', () => {
  it('has exactly one loading screen from the first moment to the last, and its own pages only after', async () => {
    vi.useRealTimers() // the demo backend and the providers wait on real time
    localStorage.clear()
    window.matchMedia = ((q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    const real = backend.data.bind(backend)
    let open!: () => void
    const opened = new Promise<void>((done) => { open = done })
    vi.spyOn(backend, 'data').mockImplementation((id: string) => Object.assign(Object.create(real(id)), { load: () => opened.then(() => real(id).load()) }))
    render(
      <MemoryRouter initialEntries={['/app/tasks']}>
        <AuthProvider>
          <LoadingOverlay />
          <DataProvider><Routes><Route element={<ProtectedRoute />}><Route path="/app" element={<AppShell />}><Route path="tasks" element={<p>the tasks</p>} /></Route></Route></Routes></DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    )
    // From the account being looked up, through the data being fetched: one picture, and no second one in the page.
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 20))
      expect(screen.queryAllByRole('status', { name: 'Loading' })).toHaveLength(1)
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
    }
    expect(screen.queryByText('the tasks')).not.toBeInTheDocument()
    open()
    expect(await screen.findByText('the tasks')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryAllByRole('status', { name: 'Loading' })).toHaveLength(0), { timeout: 2000 })
  })
})
