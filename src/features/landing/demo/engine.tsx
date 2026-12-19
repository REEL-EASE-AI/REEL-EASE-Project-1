import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

// The engine behind the "How it works" pictures. A scene is a short script (move the pointer here, click, type this) that runs over a
// drawing of the app, again and again. It points at things by name, not by position: whatever is marked data-t="name" in the drawing.

/** How long the pointer takes to get to the next thing. The same figure is the CSS transition on the pointer. */
export const MOVE_MS = 700

/** What a script can do. Each step finishes before the next one starts. */
export interface Stage {
  wait: (ms: number) => Promise<void>
  /** The pointer to the middle of the thing marked data-t="name", or to a point `at` inside it (in the drawing's own pixels). */
  move: (name: string, at?: [number, number]) => Promise<void>
  click: () => Promise<void>
  /** Types the text one letter at a time into `set`. */
  type: (text: string, set: (text: string) => void, every?: number) => Promise<void>
  /** Counts a number up (or down) over `ms`. */
  tween: (from: number, to: number, ms: number, set: (n: number) => void) => Promise<void>
}

export interface Script {
  /** Puts the drawing back as it was at the start. */
  reset: () => void
  run: (stage: Stage) => Promise<void>
}

export interface PointerState { x: number; y: number; on: boolean }

/** Pause after the last step before the scene starts over. */
const HOLD_MS = 2400
/** Lets the drawing show what the last step changed before the pointer looks for the next thing. */
const SETTLE_MS = 30

/**
 * Runs `script` over and over while `play` is true, and stops for good (timers cleared) when it turns false or the scene goes away.
 * `canvas` is the drawing the names are looked up in; it may be scaled, and the pointer's position is in the drawing's own pixels.
 */
export function useDemo(canvas: RefObject<HTMLElement>, script: Script, play: boolean) {
  const [pointer, setPointer] = useState<PointerState>({ x: 0, y: 0, on: false })
  const [pulse, setPulse] = useState(0)
  const latest = useRef(script)
  latest.current = script

  useEffect(() => {
    if (!play) return
    let dead = false
    const timers = new Set<number>()
    const wait = (ms: number) => new Promise<void>((resolve) => {
      const id = window.setTimeout(() => { timers.delete(id); if (!dead) resolve() }, ms)
      timers.add(id)
    })
    const where = (name: string, at?: [number, number]) => {
      const root = canvas.current
      const el = root?.querySelector<HTMLElement>(`[data-t="${name}"]`)
      if (!root || !el) return null
      const r = root.getBoundingClientRect()
      const e = el.getBoundingClientRect()
      const k = root.offsetWidth ? r.width / root.offsetWidth : 1 // how much the drawing is scaled
      return at
        ? { x: (e.left - r.left) / k + at[0], y: (e.top - r.top) / k + at[1] }
        : { x: (e.left - r.left + e.width / 2) / k, y: (e.top - r.top + e.height / 2) / k }
    }
    const stage: Stage = {
      wait,
      move: async (name, at) => {
        await wait(SETTLE_MS)
        const p = where(name, at)
        if (p) setPointer({ ...p, on: true })
        await wait(MOVE_MS)
      },
      click: async () => { setPulse((n) => n + 1); await wait(220) },
      type: async (text, set, every = 75) => {
        for (let i = 1; i <= text.length; i++) { set(text.slice(0, i)); await wait(every) }
      },
      tween: async (from, to, ms, set) => {
        const steps = Math.max(1, Math.round(ms / 40))
        for (let i = 1; i <= steps; i++) { set(Math.round(from + ((to - from) * i) / steps)); await wait(40) }
      },
    }
    void (async () => {
      while (!dead) {
        latest.current.reset()
        const root = canvas.current
        setPointer({ x: root ? root.offsetWidth * 0.86 : 0, y: root ? root.offsetHeight * 0.88 : 0, on: false })
        await wait(700)
        await latest.current.run(stage)
        await wait(HOLD_MS)
      }
    })()
    return () => { dead = true; timers.forEach((id) => window.clearTimeout(id)) }
  }, [canvas, play])

  return { pointer, pulse }
}

/** True while the element is on screen, so a scene only plays while someone can see it. Where the browser cannot tell, always true. */
export function useInView(ref: RefObject<Element>) {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return seen
}

/** Whether the person asked their device for less motion. */
export function prefersStill() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The width of an element, kept up to date. 0 where it cannot be measured. */
export function useWidth(ref: RefObject<HTMLElement>) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e?.contentRect.width ?? 0)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return width
}

/** The mouse pointer in the pictures, with a ring that spreads where it clicks. */
export function Pointer({ x, y, on, pulse }: PointerState & { pulse: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-40 ease-[cubic-bezier(0.22,1,0.36,1)] [transition-property:transform,opacity]"
      style={{ transform: `translate(${x}px, ${y}px)`, opacity: on ? 1 : 0, transitionDuration: `${MOVE_MS}ms, 300ms` }}>
      {pulse > 0 && <span key={pulse} className="demo-pulse absolute -left-4 -top-4 h-8 w-8 rounded-full bg-accent/40" />}
      <svg width="22" height="22" viewBox="0 0 24 24" className="absolute -left-[5px] -top-[3px] drop-shadow-md">
        <path d="M5 3l14 8-6 2 3.5 6.5-3 1.5L10 14.5 5 19z" fill="rgb(var(--ink))" stroke="rgb(var(--card))" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  )
}
