import { useId, useLayoutEffect } from 'react'

/**
 * The one loading screen of the app. Whatever is still being got ready (the app's own files, the person's account, the dashboard's data) puts a
 * hold here while it works and lifts it when done; the loading screen (LoadingOverlay, in its own root, so nothing in the app can replace or
 * restart it) is up from the first hold to the last. Nothing else draws a loading picture, so the person never sees two.
 */
const GRACE_MS = 80 // a hold lifted and another taken within this long is one loading, not two

const holds = new Set<string>()
let showing = false
let atOnce = false
let timer = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Starts a hold. With `immediately` the picture shows at once (a refresh); without, a load that is over in a moment shows nothing. */
export function hold(id: string, immediately = false) {
  holds.add(id)
  window.clearTimeout(timer)
  let changed = false
  if (!showing) { showing = true; changed = true }
  if (immediately && !atOnce) { atOnce = true; changed = true }
  if (changed) emit()
}

export function release(id: string) {
  holds.delete(id)
  if (holds.size > 0) return
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (holds.size > 0 || !showing) return
    showing = false
    atOnce = false
    emit()
  }, GRACE_MS)
}

export const subscribeLoading = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb) }
export const isLoading = () => showing
export const loadingAtOnce = () => atOnce

/** Holds the loading screen up for as long as `on` is true. */
export function useLoadingHold(on: boolean) {
  const id = useId()
  useLayoutEffect(() => {
    if (!on) return
    hold(id)
    return () => release(id)
  }, [id, on])
}
