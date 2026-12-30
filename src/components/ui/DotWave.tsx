import { useEffect, useRef } from 'react'

/** The space between the dots, in pixels (the home page's old still dots were 26 apart; these are 1.4 times further). */
export const SPACING = 36.4
/** The wave is drawn this many times a second (it is slow, so more would only cost battery). */
export const FPS = 30

/** The colour of the dots: the page's ink, dark on a light page and light on a dark one. */
export const INK = { dark: [236, 239, 246], light: [16, 20, 36] } as const

export interface DotLook {
  /** How far the dot has moved from its place in the grid, in pixels. */
  dx: number
  dy: number
  radius: number
  alpha: number
  rgb: [number, number, number]
}

/**
 * How one dot looks at one moment. A wave travels diagonally through the whole grid (the dots rise and fall along it, swell as it passes and fade back as it goes), and a slower
 * second wave, running the other way, shifts them about so that the movement never looks like a pattern repeating. The dots are in the page's own ink, very faint (60% more see-through than they were: 3% to 11% opaque) and fine, and brighten
 * a little on the crest.
 */
export function dotLook(col: number, row: number, seconds: number, dark: boolean): DotLook {
  const phase = col * 0.33 + row * 0.21 - seconds * 1.15
  const swell = Math.sin(phase)
  const drift = Math.sin(col * 0.12 - row * 0.18 + seconds * 0.45)
  const crest = 0.5 + 0.5 * swell
  const ink = dark ? INK.dark : INK.light
  return { dx: Math.cos(phase) * 1.2, dy: swell * 4.5 + drift * 2, radius: 0.9 + 0.55 * crest, alpha: 0.4 * (0.07 + 0.2 * crest), rgb: [ink[0], ink[1], ink[2]] }
}

/** How many columns and rows of dots cover a screen of this size (one more of each than fits, so the wave never shows an edge). */
export function gridFor(width: number, height: number): { cols: number; rows: number } {
  return { cols: Math.ceil(width / SPACING) + 1, rows: Math.ceil(height / SPACING) + 1 }
}

/**
 * The live dotted background of the public pages (not the signed-in app): a grid of faint dots with a wave travelling through it. It is one canvas, fixed behind
 * the page (-z-10; the page's own wrapper must be `isolate`, so that this is above its background and below its words), drawn about 30 times a second, and it stops by itself when
 * the tab is hidden. With "reduce motion" on it is drawn once and stays still. It is decoration: hidden from screen readers and it takes no touches.
 *
 * It is the same on every page, the home page's too, behind the whole page.
 */
export function DotWave() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext?.('2d')
    if (!el || !ctx) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    let width = 0
    let height = 0
    let frame = 0
    let last = 0
    const started = performance.now()

    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = el.clientWidth || window.innerWidth
      height = el.clientHeight || window.innerHeight
      el.width = Math.round(width * ratio)
      el.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const draw = (now: number) => {
      const seconds = calm ? 0 : (now - started) / 1000
      const dark = document.documentElement.classList.contains('dark')
      const { cols, rows } = gridFor(width, height)
      ctx.clearRect(0, 0, width, height)
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const d = dotLook(col, row, seconds, dark)
          ctx.fillStyle = `rgba(${d.rgb[0]}, ${d.rgb[1]}, ${d.rgb[2]}, ${d.alpha.toFixed(3)})`
          ctx.beginPath()
          ctx.arc(col * SPACING + SPACING / 2 + d.dx, row * SPACING + SPACING / 2 + d.dy, d.radius, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick)
      if (now - last < 1000 / FPS - 1) return
      last = now
      draw(now)
    }

    size()
    draw(performance.now())
    if (!calm) frame = window.requestAnimationFrame(tick)
    const watch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { size(); draw(performance.now()) }) : null
    watch?.observe(el)
    // The theme can change while the page is open: with the wave still, the dots are drawn again in the new colours.
    const theme = calm ? new MutationObserver(() => draw(performance.now())) : null
    theme?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => {
      window.cancelAnimationFrame(frame)
      watch?.disconnect()
      theme?.disconnect()
    }
  }, [])

  return (
    <canvas ref={canvas} aria-hidden="true" data-dotwave className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
  )
}
