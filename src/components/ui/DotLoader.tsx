import { useEffect, useRef, useState } from 'react'
import { RING_COLOURS } from '../../features/ai-assistant/ringColours'
import { BALL_DOTS, STILL_MARK_MS, dotsAt, type Dot } from './dotSphere'

/** Brightness steps the dots are drawn in: dots of one step are drawn together, so a frame is a handful of fills and not hundreds. */
const STEPS = 8
/** A load that is over this quickly shows nothing at all, so the picture never flashes. */
const SHOW_AFTER_MS = 150
/** The colours turn once round in this time, as the outline round the assistant button does while its chat is open. */
const SPIN_MS = 3200

const rgb = ([r, g, b]: readonly [number, number, number]) => `rgb(${r} ${g} ${b})`

/**
 * The loading picture (see dotSphere.ts), drawn on a canvas. In the dark theme the ball carries the live gradient of the outline round the
 * assistant button (yellow, pink, purple, blue, cyan), turning the same way, and the dots that become the assistant's mark turn white as they
 * gather; in the light theme everything is the brand blue. With reduced motion it is the mark, still.
 */
export function DotLoader({ size = 300, label = 'Loading' }: { size?: number; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), SHOW_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [])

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
    const paint = (ms: number, spin: number) => {
      dotsAt(ms, dots)
      ctx.clearRect(0, 0, size, size)
      ctx.globalCompositeOperation = 'source-over'
      if (!dark) {
        ctx.fillStyle = blue
        drawDots((d) => d.a)
        return
      }
      // The ball first, in any colour, and then the gradient laid only where it has dots, keeping how bright each one is. The dots that are
      // becoming the mark leave this layer as they go (their share of it is what they have not yet become)...
      ctx.fillStyle = '#fff'
      if (drawDots((d) => d.a * (1 - d.w))) {
        const gradient = typeof ctx.createConicGradient === 'function' ? ctx.createConicGradient(spin, half, half) : ctx.createLinearGradient(0, 0, size, size)
        RING_COLOURS.forEach((c, i) => gradient.addColorStop(i / (RING_COLOURS.length - 1), rgb(c)))
        ctx.globalCompositeOperation = 'source-in'
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, size, size)
        ctx.globalCompositeOperation = 'source-over'
      }
      // ...and come in as white, on top, by as much as they have become the mark.
      ctx.fillStyle = '#fff'
      drawDots((d) => d.a * d.w)
    }
    readTheme()
    if (still) { paint(STILL_MARK_MS, 0); return }
    const start = performance.now()
    let frames = 0
    let raf = 0
    const frame = (now: number) => {
      if (frames++ % 60 === 0) readTheme() // the theme may change while it is showing
      paint(now - start, ((now - start) / SPIN_MS) * Math.PI * 2)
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

/** The whole screen, while the page is loading again (a reload, or opening a page that needs the person's account). */
export function LoadingScreen() {
  return <div className="grid min-h-app place-items-center bg-backdrop"><DotLoader /></div>
}
