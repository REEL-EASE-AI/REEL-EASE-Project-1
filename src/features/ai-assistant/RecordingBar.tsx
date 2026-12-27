import { useEffect, useRef } from 'react'
import { X } from '../../components/ui/PixelIcons'
import { ArrowUp } from '../../components/ui/DotArrows'
import { GRADIENT_PERIOD_MS, ringAt } from './ringColours'

const PITCH = 5 // px between bars
const BAR_W = 2
const SAMPLE_MS = 45 // how often a new bar is added on the right

/**
 * Shown in place of the message box while the user is dictating: a bar styled like the message box with a
 * cancel button, a live waveform of the microphone, a stop button (what was said is written in the message box to be read first) and
 * a send button (what was said is written down and sent at once). The waveform is the real input level, so a flat dotted
 * line means the microphone is hearing nothing (or could not be opened), never a fake animation.
 */
export function RecordingBar({ onCancel, onStop, onSend, canSend = true }: {
  onCancel: () => void
  onStop: () => void
  onSend: () => void
  /** Off while the assistant is still answering the last message, as the message box's own Send is. */
  canSend?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current
    const ctx2d = el?.getContext('2d')
    if (!el || !ctx2d) return
    const ctx = ctx2d

    let w = 0
    let h = 0
    let levels: number[] = []
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.ceil(w / PITCH) + 2
      levels = [...Array(Math.max(0, n - levels.length)).fill(0), ...levels].slice(-n)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    // Microphone level. If it cannot be opened the bar simply stays flat.
    let stream: MediaStream | null = null
    let audio: AudioContext | null = null
    let analyser: AnalyserNode | null = null
    let buf: Float32Array<ArrayBuffer> | null = null
    let stopped = false
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then(async (s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop())
        stream = s
        audio = new AudioContext()
        await audio.resume().catch(() => undefined)
        analyser = audio.createAnalyser()
        analyser.fftSize = 2048
        audio.createMediaStreamSource(s).connect(analyser)
        buf = new Float32Array(analyser.fftSize)
      })
      .catch(() => undefined)

    const level = () => {
      if (!analyser || !buf) return 0
      analyser.getFloatTimeDomainData(buf)
      let sum = 0
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
      const rms = Math.sqrt(sum / buf.length)
      return Math.pow(Math.min(1, Math.max(0, (rms - 0.006) / 0.11)), 0.6)
    }

    // Colours come from the app's theme variables, so the wave matches in light and dark. In dark mode the wave
    // takes the bright gradient of the ring around the assistant button instead (still when motion is reduced).
    const root = document.documentElement
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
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
    let raf = 0
    const draw = (now: number) => {
      if (now - last >= SAMPLE_MS) {
        last = now
        levels.push(level())
        levels.shift()
        readTheme()
      }
      // Slide smoothly between samples so the wave scrolls instead of stepping.
      const shift = ((now - last) / SAMPLE_MS) * PITCH
      ctx.clearRect(0, 0, w, h)
      const maxH = h - 10
      const barW = dark ? 3 : BAR_W
      const drift = calm.matches ? 0 : (now % GRADIENT_PERIOD_MS) / GRADIENT_PERIOD_MS
      for (let i = 0; i < levels.length; i++) {
        const x = w - (levels.length - 1 - i) * PITCH - shift - barW
        if (x < -barW) continue
        const l = levels[i]
        const bh = Math.max(barW, l * maxH)
        const edge = Math.min(1, Math.max(0, x / (dark ? 28 : 48))) // fade out towards the left edge
        if (dark) {
          // Dark mode: fully bright bars in a gradient that drifts along the wave. No glow, no dimming.
          ctx.globalAlpha = (l < 0.04 ? 0.85 : 1) * edge
          const [r, g, b] = ringAt(x / w - drift)
          ctx.fillStyle = `rgb(${r} ${g} ${b})`
        } else {
          ctx.globalAlpha = (l < 0.04 ? 0.55 : 0.55 + 0.45 * l) * edge
          // Light mode: silence is a muted dot; speech turns into brand-blue bars.
          ctx.fillStyle = `rgb(${l < 0.04 ? quiet : accent})`
        }
        ctx.beginPath()
        ctx.roundRect(x, (h - bh) / 2, barW, bh, barW / 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)

    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      stream?.getTracks().forEach((t) => t.stop())
      void audio?.close().catch(() => undefined)
    }
  }, [])

  return (
    <div role="group" aria-label="Recording" className="flex h-12 animate-rise items-center gap-3 rounded-full border border-line bg-raised px-1.5 text-ink">
      <button type="button" onClick={onCancel} aria-label="Cancel recording" title="Cancel"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink2 transition-colors duration-150 ease-calm hover:text-ink">
        <X className="x-turn" size={17} strokeWidth={1.75} />
      </button>
      <canvas ref={canvas} aria-hidden="true" className="h-full min-w-0 flex-1" />
      <button type="button" onClick={onStop} aria-label="Stop recording and review what you said" title="Stop"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card transition-[transform,background-color] duration-150 ease-calm hover:bg-raised active:scale-95">
        <span className="h-3 w-3 rounded-[3px] bg-ink" aria-hidden="true" />
      </button>
      <button type="button" onClick={onSend} disabled={!canSend} aria-label="Stop recording and send what you said" title="Send"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-white transition-[transform,background-color] duration-150 ease-calm hover:bg-accent-hover active:scale-95 disabled:cursor-not-allowed disabled:bg-accent/35 disabled:active:scale-100">
        <ArrowUp size={17} strokeWidth={1.75} />
      </button>
      <span className="sr-only" role="status">Listening</span>
    </div>
  )
}
