import { ensurePush, forgetPush, pushSupported } from '../../src/lib/push'
import { backend } from '../../src/services'

/** Subscribing this browser to the server's notifications, with a pretend service worker and push manager. */
const KEY = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' // 65 bytes, as a real one is
const OTHER = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'
const bytes = (b64url: string) => Uint8Array.from(atob((b64url + '=').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

type Sub = { endpoint: string; options: { applicationServerKey: ArrayBuffer }; toJSON: () => unknown; unsubscribe: ReturnType<typeof vi.fn> }
let current: Sub | null
let keysInJson = true
const made: Sub[] = []
const makeSub = (key: Uint8Array): Sub => {
  const s: Sub = {
    endpoint: 'https://push.example/endpoint-' + made.length,
    options: { applicationServerKey: key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer },
    toJSON: () => (keysInJson ? { endpoint: s.endpoint, keys: { p256dh: 'P256DH', auth: 'AUTH' } } : { endpoint: s.endpoint }),
    unsubscribe: vi.fn(async () => { if (current === s) current = null; return true }),
  }
  made.push(s)
  return s
}
const pushManager = {
  getSubscription: vi.fn(async () => current),
  subscribe: vi.fn(async (o: { applicationServerKey: Uint8Array }) => { current = makeSub(o.applicationServerKey); return current }),
}
const registration = { pushManager }
const serviceWorker = {
  register: vi.fn(async () => registration),
  ready: Promise.resolve(registration),
  getRegistration: vi.fn(async () => registration),
}
const requestPermission = vi.fn()

beforeEach(() => {
  current = null
  keysInJson = true
  made.length = 0
  pushManager.getSubscription.mockClear(); pushManager.subscribe.mockClear()
  serviceWorker.register.mockClear(); serviceWorker.getRegistration.mockClear()
  requestPermission.mockReset()
  Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true })
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'granted', requestPermission }))
  vi.spyOn(backend.notify, 'savePush').mockResolvedValue(undefined)
  vi.spyOn(backend.notify, 'removePush').mockResolvedValue(undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
})

describe('can this browser be sent notifications with the page closed?', () => {
  it('is yes only with a service worker, the push manager and notifications', () => {
    expect(pushSupported()).toBe(true)
    vi.stubGlobal('PushManager', undefined)
    delete (window as unknown as { PushManager?: unknown }).PushManager
    expect(pushSupported()).toBe(false)
  })
  it('is no without notifications', () => {
    vi.stubGlobal('Notification', undefined)
    expect(pushSupported()).toBe(false)
  })
})

describe('subscribing', () => {
  it('registers the worker, subscribes with the server\'s key and notifications that are always shown, and tells the server about this browser', async () => {
    await ensurePush(KEY)
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js')
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1)
    const options = pushManager.subscribe.mock.calls[0]![0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array }
    expect(options.userVisibleOnly).toBe(true)
    expect(Array.from(options.applicationServerKey)).toEqual(Array.from(bytes(KEY)))
    expect(options.applicationServerKey).toHaveLength(65)
    expect(options.applicationServerKey[0]).toBe(4) // an uncompressed point, as a key for this must be
    expect(backend.notify.savePush).toHaveBeenCalledWith({ endpoint: made[0]!.endpoint, p256dh: 'P256DH', auth: 'AUTH' })
  })

  it('never asks the person for permission: that is for a click to do', async () => {
    await ensurePush(KEY)
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('keeps the subscription it has when the key is the same, and tells the server again so the two stay in step', async () => {
    await ensurePush(KEY)
    await ensurePush(KEY)
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1)
    expect(backend.notify.savePush).toHaveBeenCalledTimes(2)
    expect(made[0]!.unsubscribe).not.toHaveBeenCalled()
  })

  it('replaces a subscription that was made for another key, which the server would be refused for', async () => {
    await ensurePush(OTHER)
    await ensurePush(KEY)
    expect(made).toHaveLength(2)
    expect(made[0]!.unsubscribe).toHaveBeenCalled()
    expect(backend.notify.savePush).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: made[1]!.endpoint }))
  })

  it('says so, and tells the server nothing, when the browser cannot do it or gives no address and keys', async () => {
    keysInJson = false
    await expect(ensurePush(KEY)).rejects.toThrow('gave no address')
    expect(backend.notify.savePush).not.toHaveBeenCalled()
    vi.stubGlobal('PushManager', undefined)
    delete (window as unknown as { PushManager?: unknown }).PushManager
    await expect(ensurePush(KEY)).rejects.toThrow('cannot be sent notifications')
  })

  it('passes on the browser\'s refusal (a push service that cannot be reached)', async () => {
    pushManager.subscribe.mockRejectedValueOnce(new DOMException('Registration failed - push service error', 'AbortError'))
    await expect(ensurePush(KEY)).rejects.toThrow('push service error')
    expect(backend.notify.savePush).not.toHaveBeenCalled()
  })
})

describe('letting go', () => {
  it('removes this browser from the server while still signed in, then from the browser', async () => {
    await ensurePush(KEY)
    const order: string[] = []
    ;(backend.notify.removePush as ReturnType<typeof vi.fn>).mockImplementation(async () => { order.push('server') })
    made[0]!.unsubscribe.mockImplementation(async () => { order.push('browser'); return true })
    await forgetPush()
    expect(backend.notify.removePush).toHaveBeenCalledWith(made[0]!.endpoint)
    expect(order).toEqual(['server', 'browser'])
  })

  it('does nothing, and does not register a worker just to let go, when there is no subscription', async () => {
    await forgetPush()
    expect(backend.notify.removePush).not.toHaveBeenCalled()
    expect(serviceWorker.register).not.toHaveBeenCalled()
  })

  it('never fails, even when the server or the browser will not answer, so signing out is never held up by it', async () => {
    await ensurePush(KEY)
    ;(backend.notify.removePush as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'))
    made[0]!.unsubscribe.mockRejectedValue(new Error('no'))
    await expect(forgetPush()).resolves.toBeUndefined()
    pushManager.getSubscription.mockRejectedValueOnce(new Error('worker gone'))
    await expect(forgetPush()).resolves.toBeUndefined()
    vi.stubGlobal('PushManager', undefined)
    delete (window as unknown as { PushManager?: unknown }).PushManager
    await expect(forgetPush()).resolves.toBeUndefined()
  })
})
