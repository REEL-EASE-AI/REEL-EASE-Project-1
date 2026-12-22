import { backend } from '../services'

/**
 * Notifications on a computer or phone with Taskflo closed (web push). The browser hands the page a private address and two keys (a
 * "subscription"); the server keeps them and sends reminders there when they fall due. The browser's own service shows them, through
 * the worker in public/sw.js.
 */

/** Whether this browser can be sent notifications while the page is closed. */
export const pushSupported = () =>
  typeof window !== 'undefined' && typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window

const keyBytes = (base64url: string): Uint8Array => {
  const raw = atob((base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false
  const x = new Uint8Array(a)
  return x.every((v, i) => v === b[i])
}

/**
 * Subscribes this browser to the server's notifications (keeping the subscription it already has, unless the server's key has changed
 * since) and tells the server. Saving the same subscription again changes nothing, so it is safe to call every time the app opens.
 * It never asks for permission: that is the caller's to do, with a click.
 */
export async function ensurePush(publicKey: string): Promise<void> {
  if (!pushSupported()) throw new Error('This browser cannot be sent notifications while Taskflo is closed')
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const key = keyBytes(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null } // made for another key: it would be refused
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })
  const json = sub.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('This browser gave no address for notifications')
  await backend.notify.savePush({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth })
}

/** Lets go of this browser's subscription, here and on the server: turned off, or the person signed out and the next one on this computer is not them. Never throws. */
export async function forgetPush(): Promise<void> {
  try {
    if (!pushSupported()) return
    const reg = await navigator.serviceWorker.getRegistration('/') // looks, and never registers one just to forget it
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await backend.notify.removePush(sub.endpoint).catch(() => undefined) // while still signed in: the server only lets people remove their own
    await sub.unsubscribe().catch(() => undefined)
  } catch {
    /* nothing to forget, or the browser would not say */
  }
}
