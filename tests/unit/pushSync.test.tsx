import { act, cleanup, render, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { usePushSync } from '../../src/features/reminders/usePushSync'
import { backend } from '../../src/services'

const lib = vi.hoisted(() => ({ ensurePush: vi.fn(async (_key: string) => undefined), forgetPush: vi.fn(async () => undefined), supported: true }))
vi.mock('../../src/lib/push', () => ({ ensurePush: lib.ensurePush, forgetPush: lib.forgetPush, pushSupported: () => lib.supported }))

let settings = { browser_notifications: true }
vi.mock('../../src/app/DataProvider', () => ({ useStore: () => ({ settings }) }))

function Probe() { usePushSync(); return null }
const permission = (p: NotificationPermission) => vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: p }))

beforeEach(() => {
  settings = { browser_notifications: true }
  lib.ensurePush.mockClear().mockResolvedValue(undefined)
  lib.forgetPush.mockClear().mockResolvedValue(undefined)
  lib.supported = true
  permission('granted')
  vi.spyOn(backend.notify, 'pushKey').mockResolvedValue('server-key')
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('keeping this browser subscribed', () => {
  it('subscribes it, with the server\'s key, when notifications are on and the browser has allowed them', async () => {
    render(<Probe />)
    await waitFor(() => expect(lib.ensurePush).toHaveBeenCalledWith('server-key'))
    expect(lib.ensurePush).toHaveBeenCalledTimes(1)
  })

  it('does nothing when notifications are off, not yet allowed, or not possible in this browser', async () => {
    const idle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)) }); expect(lib.ensurePush).not.toHaveBeenCalled() }
    settings = { browser_notifications: false }
    render(<Probe />); await idle(); cleanup()
    settings = { browser_notifications: true }
    permission('default')
    render(<Probe />); await idle(); cleanup()
    permission('denied')
    render(<Probe />); await idle(); cleanup()
    permission('granted'); lib.supported = false
    render(<Probe />); await idle()
    expect(backend.notify.pushKey).not.toHaveBeenCalled() // and the server was not even asked
  })

  it('does nothing when the server has no key (demo mode, or a server not set up for it): they are shown while the page is open', async () => {
    vi.spyOn(backend.notify, 'pushKey').mockResolvedValue(null)
    render(<Probe />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(lib.ensurePush).not.toHaveBeenCalled()
  })

  it('is quiet when subscribing fails or the server cannot be asked: reminders still show while the page is open', async () => {
    // (a failure that escaped would be an unhandled rejection, which fails the whole run)
    lib.ensurePush.mockRejectedValue(new Error('push service error'))
    render(<Probe />)
    await waitFor(() => expect(lib.ensurePush).toHaveBeenCalled())
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    cleanup()
    vi.spyOn(backend.notify, 'pushKey').mockRejectedValue(new Error('offline'))
    render(<Probe />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  })

  it('does not subscribe after the page has gone, when the answer was slow', async () => {
    let answer: (k: string) => void = () => {}
    vi.spyOn(backend.notify, 'pushKey').mockReturnValue(new Promise((r) => { answer = r }))
    const view = render(<Probe />)
    view.unmount()
    answer('server-key')
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(lib.ensurePush).not.toHaveBeenCalled()
  })
})

describe('signing out', () => {
  it('lets go of this browser first, while still signed in, so the next person to use this computer is not sent the last one\'s reminders', async () => {
    const order: string[] = []
    lib.forgetPush.mockImplementation(async () => { order.push('forget') })
    vi.spyOn(backend.auth, 'logout').mockImplementation(async () => { order.push('logout') })
    let logout: () => Promise<void> = async () => {}
    function Out() { logout = useAuth().logout; return null }
    render(<AuthProvider><Out /></AuthProvider>)
    await act(async () => { await logout() })
    expect(order).toEqual(['forget', 'logout'])
  })
})
