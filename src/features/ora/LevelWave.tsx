import { useEffect, useRef } from 'react'
import { GRADIENT_PERIOD_MS, ringAt } from '../ai-assistant/ringColours'

const PITCH = 5 // px between bars
const BAR_W = 2 // light mode; dark mode draws them 1px wider so the gradient reads
const SAMPLE_MS = 45 // how often a new bar is added on the right
const DOT_BELOW = 0.04 // a level this low is drawn as a dot, not a bar

interface Sample { l: number; v: boolean }
const SILENT: Sample = { l: 0, v: false }

/**
 * A live waveform of how loud the microphone is: thin rounded bars that scroll to the left, the newest on the right, with a
 * dot where it hears nothing (the same look as the bar the chat shows while dictating). In light mode the bars are the
 * app's blue and the dots grey. In dark mode they take the colours of the gradient outline round the assistant button,
 * drifting along the wave. Bars where the voice detector says "a voice" are full strength; other sound is paler, so the
 * picture says what the outline would do. The level is the real input (given by the caller), so a row of dots means
 * silence, never a made-up animation. It stops moving when `active` is false and keeps the last picture.
 */
export function LevelWave({ label, level, voice, active }: { label: string; level: number; voice: boolean; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef({ level, voice, active })
  live.current = { level, voice, active }
  const wake = useRef<() => void>(() => undefined)

  useEffect(() => {
    const el = canvas.current
    const ctx2d = el?.getContext('2d')
    if (!el || !ctx2d) return
    const ctx = ctx2d

    let w = 0
    let h = 0
    let samples: Sample[] = []
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.ceil(w / PITCH) + 2
      samples = [...Array<Sample>(Math.max(0, n - samples.length)).fill(SILENT), ...samples].slice(-n)
    }
    resize()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { resize(); if (!raf) frame(performance.now()) })
    ro?.observe(el)

    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    // Colours come from the app's theme variables, so the wave follows light and dark mode (and a change of theme).
    const root = document.documentElement
    let accent = '44 100 242'
    let quiet = '128 136 156'
    let dark = root.classList.contains('dark')
    const readTheme = () => {
      const css = getComputedStyle(root)
      accent = css.getPropertyValue('--accent').trim() || accent
      quiet = css.getPropertyValue('--ink3').trim() || quiet
      dark = root.classList.contains('dark')
    }
    readTheme()
    let last = performance.now()
    let shift = 0
    let raf = 0
    let wasActive = false

    const frame = (now: number) => {
      raf = 0
      const running = live.current.active
      let sampled = !running // a stopped wave looks at the theme again each time it is painted
      if (running) {
        if (now - last >= SAMPLE_MS) {
          last = now
          sampled = true
          samples.push({ l: Math.min(1, Math.max(0, live.current.level)), v: live.current.voice })
          samples.shift()
        }
        shift = Math.min(1, (now - last) / SAMPLE_MS) * PITCH // slide between samples so the wave scrolls instead of stepping
      }
      if (sampled) readTheme()
      ctx.clearRect(0, 0, w, h)
      const maxH = h - 10
      const barW = dark ? BAR_W + 1 : BAR_W
      const drift = calm?.matches ? 0 : (now % GRADIENT_PERIOD_MS) / GRADIENT_PERIOD_MS
      for (let i = 0; i < samples.length; i++) {
        const x = w - (samples.length - 1 - i) * PITCH - shift - barW
        if (x < -barW) continue
        const s = samples[i]!
        const dot = s.l < DOT_BELOW
        const bh = Math.max(barW, s.l * maxH)
        const edge = Math.min(1, Math.max(0, x / (dark ? 28 : 48))) // fade out towards the left edge
        if (dark) {
          // Dark mode: bright bars in the outline's gradient, which drifts along the wave.
          const [r, g, b] = ringAt(x / Math.max(1, w) - drift)
          ctx.globalAlpha = (dot ? 0.85 : s.v ? 1 : 0.5) * edge
          ctx.fillStyle = `rgb(${r} ${g} ${b})`
        } else {
          // Light mode: silence is a muted dot, a voice is brand-blue bars, other sound the same but paler.
          ctx.globalAlpha = (dot ? 0.55 : (0.55 + 0.45 * s.l) * (s.v ? 1 : 0.55)) * edge
          ctx.fillStyle = `rgb(${dot ? quiet : accent})`
        }
        ctx.beginPath()
        ctx.roundRect(x, (h - bh) / 2, barW, bh, barW / 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      if (running) raf = requestAnimationFrame(frame)
    }

    // Called when `active` changes (and once at the start): starting afresh clears the old picture, stopping keeps it.
    wake.current = () => {
      if (live.current.active && !wasActive) { samples = samples.map(() => SILENT); last = performance.now(); shift = 0 }
      wasActive = live.current.active
      if (!raf) raf = requestAnimationFrame(frame)
    }

    return () => {
      wake.current = () => undefined
      if (raf) cancelAnimationFrame(raf)
      ro?.disconnect()
    }
  }, [])

  useEffect(() => { wake.current() }, [active])

  const pct = Math.round(Math.min(1, Math.max(0, level)) * 100)
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-12 overflow-hidden bg-transparent">
      <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
    </div>
  )
}
