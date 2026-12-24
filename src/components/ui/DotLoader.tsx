import { CloudOff } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { connectionPhase, subscribeConnection } from '../../lib/connection'
import { isLoading, loadingAtOnce, subscribeLoading } from '../../lib/loading'
import { BALL_DOTS, STILL_MARK_MS, dotsAt, type Dot } from './dotSphere'

/** Brightness steps the dots are drawn in: dots of one step are drawn together, so a frame is a handful of fills and not hundreds. */
const STEPS = 8
/** A load that is over this quickly shows nothing at all, so the picture never flashes. */
export const SHOW_AFTER_MS = 150
/**
 * The loading picture (see dotSphere.ts), drawn on a canvas: the ball of dots that gathers into the assistant's mark. The dots are filled white
 * in the dark theme and the brand blue in the light theme, ball and mark alike. With reduced motion it is the mark, still.
 */
export function DotLoader({ size = 300, label = 'Loading', atOnce = false }: { size?: number; label?: string; atOnce?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [shown, setShown] = useState(atOnce)

  useEffect(() => {
    if (atOnce) return
    const id = window.setTimeout(() => setShown(true), SHOW_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [atOnce])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = window.devicePixelRatio || 1
    el.width = Math.round(size * dpr)
    el.height = Math.round(size * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const half = size / 2
    const still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
    const dots: Dot[] = []
    let dark = false
    let blue = '#2c64f2'
    const readTheme = () => {
      dark = document.documentElement.classList.contains('dark')
      const accent = getComputedStyle(el).getPropertyValue('--accent').trim() // "44 100 242": the brand blue of the light theme
      if (accent) blue = `rgb(${accent})`
    }
    /** Draws the dots with the colour already set, each at the brightness `strength` gives it, and says whether it drew any. */
    const drawDots = (strength: (d: Dot) => number): boolean => {
      let any = false
      for (let step = 1; step <= STEPS; step++) {
        ctx.globalAlpha = step / STEPS
        ctx.beginPath()
        for (let i = 0; i < BALL_DOTS; i++) {
          const d = dots[i]!
          const s = strength(d)
          if (s < 0.03 || Math.max(1, Math.round(s * STEPS)) !== step) continue
          const r = d.r * half
          ctx.moveTo(half + d.x * half + r, half + d.y * half)
          ctx.arc(half + d.x * half, half + d.y * half, r, 0, Math.PI * 2)
          any = true
        }
        ctx.fill()
      }
      ctx.globalAlpha = 1
      return any
    }
    const paint = (ms: number) => {
      dotsAt(ms, dots)
      ctx.clearRect(0, 0, size, size)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = dark ? '#fff' : blue // white in the dark theme, the brand blue in the light one: the ball and the mark alike
      drawDots((d) => d.a)
    }
    readTheme()
    if (still) { paint(STILL_MARK_MS); return }
    const start = performance.now()
    let frames = 0
    let raf = 0
    const frame = (now: number) => {
      if (frames++ % 60 === 0) readTheme() // the theme may change while it is showing
      paint(now - start)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [size])

  return (
    <div role="status" aria-label={label} className={`text-ink transition-opacity duration-300 ease-calm ${shown ? 'opacity-100' : 'opacity-0'}`} style={{ width: `min(${size}px, 80vw)`, aspectRatio: '1' }}>
      <canvas ref={canvas} aria-hidden="true" style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}

/**
 * The picture on the whole-screen version. It first had 300; that was made 1.2 times smaller (250), and then 40% smaller again (150).
 * The one number to change to make it bigger or smaller.
 */
export const SCREEN_SIZE = 150

/** The whole screen, while the page is loading again (a reload, or opening a page that needs the person's account). `atOnce` skips the short wait before it shows. */
export function LoadingScreen({ label, atOnce, note }: { label?: string; atOnce?: boolean; note?: ReactNode }) {
  return (
    <div className="grid min-h-app place-items-center bg-backdrop">
      {/* The note hangs under the picture without taking any room, so the picture stays where it is when the note comes and goes. */}
      <div className="relative">
        <DotLoader size={SCREEN_SIZE} label={label} atOnce={atOnce} />
        {note}
      </div>
    </div>
  )
}

/** Under the loading picture when the device has no connection at all (Wi-Fi off, cable out, aeroplane mode): the screen stays, and says why. */
function OfflineNote() {
  const offline = useSyncExternalStore(subscribeConnection, connectionPhase) === 'offline'
  if (!offline) return null
  return (
    <p role="status" className="absolute left-1/2 top-full mt-5 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap text-[15px] font-medium text-ink2">
      <CloudOff size={20} strokeWidth={1.75} aria-hidden="true" />You're offline
    </p>
  )
}

/**
 * The loading screen of the whole app: the one picture, over everything, for as long as anything holds it (see lib/loading.ts). It lives in its
 * own root, so the app underneath can change as much as it likes without it being replaced or started over. A load that ends in a moment
 * shows nothing, and a refresh shows it at once.
 */
export function LoadingOverlay() {
  return useSyncExternalStore(subscribeLoading, isLoading) ? <Cover /> : null
}

function Cover() {
  const atOnce = useSyncExternalStore(subscribeLoading, loadingAtOnce)
  const [visible, setVisible] = useState(atOnce)
  useEffect(() => {
    if (atOnce) { setVisible(true); return }
    const id = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [atOnce])
  return (
    <div className={cn('fixed inset-0 z-[100] overflow-hidden transition-opacity duration-300 ease-calm', visible ? 'opacity-100' : 'pointer-events-none opacity-0')}>
      <LoadingScreen atOnce note={<OfflineNote />} />
    </div>
  )
}
