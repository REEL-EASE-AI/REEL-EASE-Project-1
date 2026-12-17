import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '../../lib/cn'

/** The knob turns 270 degrees, from the lower left round the top to the lower right, with a gap at the bottom. Degrees are clockwise from straight up. */
const START = -135
const SWEEP = 270
const END = START + SWEEP
const TICKS = 11
const C = 60 // the centre of the 120 x 120 drawing

const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return [C + r * Math.sin(a), C - r * Math.cos(a)] as const
}
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const deg = START + (i * SWEEP) / (TICKS - 1)
  const [x1, y1] = point(deg, 46)
  const [x2, y2] = point(deg, 57)
  return { x1, y1, x2, y2, at: i / (TICKS - 1) }
})

/**
 * A rotary knob in flat vector style, kept as simple as it can be: a plain disc, a ring of ticks round it that light up to the
 * current value, and a small green dot on the disc that shows where it is turned to. No gradients, shine or shadows. It works as a slider for everyone: turn it by dragging
 * (or tapping a spot), or from the keyboard with the arrow keys, Page Up and Down, Home and End. The value is reported to a
 * screen reader in words (`format`).
 */
export function Knob({ label, value, min, max, step, format, onChange, disabled }: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (next: number) => void
  disabled?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  /** While dragging: where the pointer was, and where the knob was turned to. The knob follows how far the pointer travels round it, so it stops at its ends instead of jumping across the gap. */
  const drag = useRef<{ raw: number; angle: number } | null>(null)

  const decimals = (String(step).split('.')[1] ?? '').length
  const snap = (v: number) => Math.min(max, Math.max(min, Number((Math.round((v - min) / step) * step + min).toFixed(decimals))))
  const set = (v: number) => { const next = snap(v); if (next !== value) onChange(next) }
  const fraction = (value - min) / (max - min)
  const angle = START + fraction * SWEEP
  const toValue = (deg: number) => min + ((deg - START) / SWEEP) * (max - min)

  /** Where the pointer is round the knob, or null when it is too near the middle to say. */
  const pointerAngle = (e: PointerEvent): number | null => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return null
    const dx = e.clientX - (r.left + r.width / 2)
    const dy = e.clientY - (r.top + r.height / 2)
    return Math.hypot(dx, dy) < 4 ? null : (Math.atan2(dx, -dy) * 180) / Math.PI
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return
    const raw = pointerAngle(e)
    if (raw === null) return
    const a = Math.min(END, Math.max(START, raw))
    drag.current = { raw, angle: a }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    e.currentTarget.focus()
    set(toValue(a))
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const raw = pointerAngle(e)
    if (raw === null) return
    let delta = raw - d.raw
    if (delta > 180) delta -= 360
    else if (delta < -180) delta += 360
    const a = Math.min(END, Math.max(START, d.angle + delta))
    drag.current = { raw, angle: a }
    set(toValue(a))
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const bigStep = (max - min) / 10
    const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? value + step
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? value - step
        : e.key === 'PageUp' ? value + bigStep
          : e.key === 'PageDown' ? value - bigStep
            : e.key === 'Home' ? min
              : e.key === 'End' ? max
                : null
    if (next === null) return
    e.preventDefault()
    set(next)
  }

  const [lx, ly] = point(angle, 22)
  return (
    <div ref={box} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      aria-valuetext={format(value)} aria-disabled={disabled || undefined}
      className={cn('h-[52px] w-[52px] shrink-0 touch-none select-none rounded-full', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-grab active:cursor-grabbing')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <svg viewBox="0 0 120 120" aria-hidden="true" className="h-full w-full">
        {TICK_LINES.map((t) => (
          <line key={t.at} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth="5" strokeLinecap="round"
            style={{ stroke: t.at <= fraction + 1e-9 ? 'rgb(var(--accent))' : 'rgb(var(--ink3) / 0.45)' }} />
        ))}
        <circle cx={C} cy={C} r="36" style={{ fill: 'rgb(var(--ink3) / 0.25)' }} />
        <circle cx={lx} cy={ly} r="5.5" style={{ fill: disabled ? 'rgb(var(--ink3))' : '#22c55e' }} />
      </svg>
    </div>
  )
}
