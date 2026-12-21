import { MARK_COLS, MARK_DOTS, MARK_DOT_RATIO, MARK_ROWS } from './AssistantMark'

/**
 * The loading picture: a ball of dots that keeps changing shape and turning, as if it were thinking. Every few seconds it gathers
 * into the assistant's own mark, made from the same round dots as the mark, and then lets go and is a ball again.
 *
 * This file only works out where every dot is, how big and bright it is, and how much of the mark it has become at a given moment; the colour and
 * the drawing are somewhere else. Coordinates run from -1 to 1 across the picture, with y pointing down. `r` is a radius in the same units,
 * `a` is 0 to 1, and `w` is 0 for a dot that is part of the ball and 1 for a dot that has become part of the mark.
 */
export interface Dot { x: number; y: number; r: number; a: number; w: number }

export const BALL_DOTS = 1100
/** How long each part of the round lasts, in milliseconds: the ball alone, the dots gathering into the mark, the mark, the dots letting go. */
export const PHASES = { ball: 4200, gather: 1300, hold: 1500, release: 1300 } as const
export const CYCLE_MS = PHASES.ball + PHASES.gather + PHASES.hold + PHASES.release
/** A moment in which the mark is complete and still, for anyone who asked for less motion. */
export const STILL_MARK_MS = PHASES.ball + PHASES.gather + PHASES.hold / 2

const BALL_RADIUS = 0.68
const MARK_WIDTH = 1.1
const CELL = MARK_WIDTH / MARK_COLS
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

// Dots spread evenly over the ball, from the top of it to the bottom.
const DIRS = Array.from({ length: BALL_DOTS }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / BALL_DOTS
  const ring = Math.sqrt(Math.max(0, 1 - y * y))
  return { x: Math.cos(i * GOLDEN) * ring, y, z: Math.sin(i * GOLDEN) * ring }
})

/** Where each dot of the mark is, and which dot of the ball becomes it: spread evenly through the ball, so the top of the mark comes from the top of the ball. */
const MARK = MARK_DOTS.map(([col, row], k) => ({
  ball: Math.floor(((k + 0.5) * BALL_DOTS) / MARK_DOTS.length),
  x: (col + 0.5 - MARK_COLS / 2) * CELL,
  y: (row + 0.5 - MARK_ROWS / 2) * CELL,
}))
const TO_MARK = new Map(MARK.map((m, k) => [m.ball, k]))
export const MARK_DOT_COUNT = MARK.length
export const MARK_DOT_RADIUS = CELL * MARK_DOT_RATIO

/** A steady made-up number from 0 to 1 for each dot, so a dot always leaves in its own direction. */
const hash = (i: number, salt: number) => { const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return v - Math.floor(v) }
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** How far into the mark the dots are: 0 is the ball, 1 is the mark. */
export function gathered(ms: number): number {
  const c = ((ms % CYCLE_MS) + CYCLE_MS) % CYCLE_MS
  if (c < PHASES.ball) return 0
  if (c < PHASES.ball + PHASES.gather) return ease((c - PHASES.ball) / PHASES.gather)
  if (c < PHASES.ball + PHASES.gather + PHASES.hold) return 1
  return 1 - ease((c - PHASES.ball - PHASES.gather - PHASES.hold) / PHASES.release)
}

/** Every dot at this moment. Pass the array it gave before to use it again and save work: it is the same length every time. */
export function dotsAt(ms: number, out: Dot[] = []): Dot[] {
  const t = ms / 1000
  const p = gathered(ms)
  const yaw = 0.42 * t
  const pitch = 0.28 + 0.14 * Math.sin(0.35 * t)
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
  const swirl = Math.sin(p * Math.PI)
  for (let i = 0; i < BALL_DOTS; i++) {
    const d = DIRS[i]!
    // The shape: dents and swellings that move over the ball, so it never settles into a sphere.
    const bump = 0.1 * Math.sin(2.3 * d.x + 1.1 * t) + 0.08 * Math.sin(2.9 * d.y - 0.8 * t + 1.3) + 0.07 * Math.sin(2.6 * d.z + 0.6 * t + 2.1) + 0.025 * Math.sin(7 * d.y - 2.4 * t)
    const rr = BALL_RADIUS * (1 + bump)
    const x1 = d.x * cy + d.z * sy
    const z1 = -d.x * sy + d.z * cy
    const y2 = d.y * cp - z1 * sp
    const z2 = d.y * sp + z1 * cp // towards the viewer: 1
    const near = (z2 + 1) / 2
    const x = x1 * rr
    const y = -y2 * rr
    const r = 0.0125 * (0.55 + 0.75 * near) // the dots nearer the viewer are bigger and brighter than the ones behind
    const a = 0.16 + 0.84 * Math.pow(near, 1.2)
    const dot = out[i] ?? (out[i] = { x: 0, y: 0, r: 0, a: 0, w: 0 })
    const k = TO_MARK.get(i)
    if (k === undefined) {
      // A dot that is not part of the mark draws in towards the middle and fades as the mark forms.
      dot.x = x * (1 - 0.85 * p)
      dot.y = y * (1 - 0.85 * p)
      dot.r = r * (1 - 0.6 * p)
      dot.a = a * Math.pow(1 - p, 1.5)
      dot.w = 0
    } else {
      // A dot of the mark flies out a little to the side on its way, so the dots seem to scatter and then find their places.
      const m = MARK[k]!
      const reach = 0.22 * swirl * (0.4 + 0.6 * hash(i, 2))
      const way = hash(i, 1) * Math.PI * 2
      dot.x = lerp(x, m.x, p) + Math.cos(way) * reach
      dot.y = lerp(y, m.y, p) + Math.sin(way) * reach
      dot.r = lerp(r, MARK_DOT_RADIUS, p)
      dot.a = lerp(a, 1, p)
      dot.w = p
    }
  }
  return out
}
