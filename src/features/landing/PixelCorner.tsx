import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { ringAt } from '../ai-assistant/ringColours'

/** The grid each corner is drawn on: this many squares across and up. The picture scales with the screen, so it is always these. */
export const COLS = 26
export const ROWS = 18

/** The five tones, from the lightest (nearest the corner) to the deepest (at the ragged edge). The light ones are white-ish on the dark theme and light blue on the light one, so they show on both. */
const TONES = [
  'fill-[#bcd0ff] dark:fill-white',
  'fill-[#a1bcff] dark:fill-[#d6e2ff]',
  'fill-[#7ea4ff] dark:fill-[#a9c2ff]',
  'fill-[#598bfc]',
  'fill-[#3f6ee0] dark:fill-[#4d7cf0]',
] as const

/** The glitter that follows the pointer is for a desktop: a wide window with a mouse (or pad) that can hover. A phone or a tablet does not get it, and nothing for it is drawn there. */
export const GLOW_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'
/** How far the glitter reaches round the pointer, in squares. */
export const GLOW_RADIUS = 6

/** Where a pointer is on a picture, in squares from its top left corner, given where the picture is on the screen. */
export function glowCentre(box: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): { x: number; y: number } {
  return { x: ((clientX - box.left) / box.width) * COLS, y: ((clientY - box.top) / box.height) * ROWS }
}

/**
 * How a square is lit by a pointer at `at` (both in squares): null when it is out of reach, otherwise ONE flat colour for the whole square and how strongly it shows. The colour is
 * taken from the assistant ring's own colours by how far the square is from the pointer (yellow at the pointer, then pink, purple, blue, and cyan at the edge), moved a little by the
 * square's own `jitter` so that neighbours differ and the square is a glint of its own, not a part of a smooth blob. The strength falls toward the edge.
 */
export function glitterAt(x: number, y: number, at: { x: number; y: number }, jitter = 0): { colour: string; opacity: number } | null {
  const d = Math.hypot(x - at.x, y - at.y)
  if (d >= GLOW_RADIUS) return null
  const near = d / GLOW_RADIUS
  const [r, g, b] = ringAt(Math.max(0, Math.min(0.85, near * 0.8 + jitter)))
  return { colour: `rgb(${r}, ${g}, ${b})`, opacity: (1 - near) ** 0.4 }
}

export type Cell = { /** Squares across from the edge of the screen (0 is against it). */ c: number; /** Squares up from the bottom (0 is the bottom row). */ r: number; /** Index into the tones: 0 lightest, 4 deepest. */ tone: number }

/** A small seeded random number generator (mulberry32): the same seed always gives the same run of numbers, so the picture is the same on every visit. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The squares of one corner. A diagonal runs from the bottom of the screen's edge to a point `reach` of the way along the bottom and `rise` of the way up the edge; the picture
 * fills the corner on the near side of it, with a ragged edge (each square's place is moved by a random amount before it is compared to the line), a few holes, and tones that
 * go from light at the corner to deep at the edge.
 */
export function cornerCells(seed: number, reach = 1, rise = 1): Cell[] {
  const rand = seeded(seed)
  const cells: Cell[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = c / (COLS * reach) + r / (ROWS * rise) // 0 in the corner, 1 on the line
      const edge = rand()
      const hole = rand()
      const pick = rand()
      if (t + (edge - 0.5) * 0.42 >= 1) continue
      if (t > 0.15 && hole < 0.08) continue
      const u = Math.min(1, Math.max(0, t))
      const tone = u < 0.25 ? (pick < 0.5 ? 0 : 1) : u < 0.5 ? (pick < 0.35 ? 1 : pick < 0.7 ? 2 : 3) : u < 0.8 ? (pick < 0.2 ? 2 : 3) : pick < 0.3 ? 4 : 3
      cells.push({ c, r, tone })
    }
  }
  return cells
}

/** How many squares the foot of a corner runs on past the picture, towards the middle of the screen (far enough for the widest screens: each side only draws up to the middle line). */
export const TAIL = 72
/** The strip along the foot is this many rows high at its lowest and this many at its highest. */
export const TAIL_LOW = 2
export const TAIL_HIGH = 5
/** The foot has this many times fewer squares than it would have at those heights (thinned 1.1 times, and then 1.2 times more): each column is this much lower on average (a column's height is rounded up or down by chance, so that the average is exact). */
export const TAIL_THIN = 1.1 * 1.2

/**
 * The foot of one corner, carried on along the bottom of the screen towards the middle, so that the pixels cover the whole width of the foot of the first screen and not only the two
 * corners. It is a ragged strip, `TAIL_LOW` to `TAIL_HIGH` squares high (it rises and falls a row at a time as it goes), a few holes in it, the lighter tones at the bottom and the deeper at
 * the ragged top, on the same grid as the corner (so it starts a few squares inside the picture, and where a square is already the corner's, the corner's stays).
 */
export function tailCells(seed: number, taken: ReadonlySet<string>, thin = TAIL_THIN): Cell[] {
  const rand = seeded(seed)
  const cells: Cell[] = []
  let height = 3
  for (let c = COLS - 4; c < COLS + TAIL; c++) {
    const step = rand()
    height = Math.min(TAIL_HIGH, Math.max(TAIL_LOW, height + (step < 0.25 ? -1 : step > 0.75 ? 1 : 0)))
    const rows = Math.max(1, Math.floor(height / thin + rand())) // the bottom row is always there, so the foot runs on without a break
    for (let r = 0; r < TAIL_HIGH; r++) { // every column draws for all of the rows it could have, so a thinner foot is the same picture with squares taken off the top
      const hole = rand()
      const pick = rand()
      if (r >= rows) continue
      if (taken.has(`${c}-${r}`)) continue
      if (r > 0 && hole < 0.08) continue
      const tone = r === 0 ? (pick < 0.3 ? 1 : 2) : r === rows - 1 ? (pick < 0.45 ? 4 : 3) : pick < 0.4 ? 2 : 3
      cells.push({ c, r, tone })
    }
  }
  return cells
}

/** Every square of one side's picture: the corner, and its foot carried on along the bottom. */
export function pictureCells(left: boolean): Cell[] {
  const corner = left ? cornerCells(7) : cornerCells(23)
  const taken = new Set(corner.map(({ c, r }) => `${c}-${r}`))
  return [...corner, ...tailCells(left ? 311 : 523, taken)]
}

/**
 * A pixel picture of squares in one bottom corner of the first screen (the right one is the left one's style turned round, from another seed so that it is not a copy), thickest
 * in the corner and thinning out toward the middle of the screen, in the blues of the app. It is only decoration, hidden from screen readers, and sits behind the words (the first screen is its own stacking context).
 * On a desktop, while the pointer is anywhere on the first screen, the squares near it light up, each in a flat colour of its own from the brand's gradient, and twinkle on their own
 * clocks, like glitter; they go out again, one by one, as the pointer moves on. The glitter is a second copy of the squares laid over the first, so it is in the squares only, never in the
 * gaps. It is set on the squares directly as the pointer moves (no re-render), and the twinkle only runs while a square is lit (see .pixel-glitter).
 */
export function PixelCorner({ side }: { side: 'left' | 'right' }) {
  const left = side === 'left'
  const cells = useMemo(() => pictureCells(left), [left])
  const svg = useRef<SVGSVGElement>(null)
  const glow = useRef<SVGGElement>(null)
  // For every square, its own twinkle (how long it takes, and where in it the square starts) and its own nudge of colour; the same on every visit.
  const own = useMemo(() => {
    const rand = seeded(left ? 101 : 202)
    return cells.map(() => ({ jitter: (rand() - 0.5) * 0.2, seconds: 0.8 + rand() * 1.3, delay: -rand() * 2.5 }))
  }, [cells, left])
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(GLOW_QUERY)
    const sync = () => setDesktop(query.matches)
    sync()
    query.addEventListener?.('change', sync)
    return () => query.removeEventListener?.('change', sync)
  }, [])
  useEffect(() => {
    const host = svg.current?.closest('section') ?? svg.current?.parentElement
    if (!desktop || !host) return
    let frame = 0
    const set = (at: { x: number; y: number } | null) => {
      const g = glow.current
      if (!g) return
      let lit = 0
      cells.forEach(({ c, r }, i) => {
        const square = g.children[i] as SVGRectElement | undefined
        if (!square) return
        const on = at && glitterAt((left ? c : COLS - 1 - c) + 0.5, ROWS - 1 - r + 0.5, at, own[i]!.jitter)
        if (on) { lit++; square.style.fill = on.colour; square.style.fillOpacity = on.opacity.toFixed(2) }
        else square.style.fillOpacity = '0'
      })
      g.dataset.on = lit > 0 ? '1' : '0'
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const { clientX, clientY } = e
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { if (svg.current) set(glowCentre(svg.current.getBoundingClientRect(), clientX, clientY)) })
    }
    const leave = () => { cancelAnimationFrame(frame); set(null) }
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave); leave() }
  }, [desktop, cells, own, left])
  return (
    // Each side has the half of the screen next to its own edge, and nothing it draws goes past the middle line: the foot of the picture runs on along the bottom to there, outside the picture's own box.
    <div aria-hidden="true" data-half={side} className={cn('pointer-events-none absolute inset-y-0 w-1/2 overflow-hidden', left ? 'left-0' : 'right-0')}>
    <svg ref={svg} aria-hidden="true" data-corner={side} viewBox={`0 0 ${COLS} ${ROWS}`} shapeRendering="crispEdges"
      className={cn('pointer-events-none absolute bottom-0 -z-10 h-auto select-none overflow-visible', left ? 'left-0' : 'right-0', 'w-[50vw] sm:w-[min(46vw,560px)] lg:w-[min(41.8vw,509px)]')}>
      {cells.map(({ c, r, tone }) => <rect key={`${c}-${r}`} x={left ? c : COLS - 1 - c} y={ROWS - 1 - r} width={1} height={1} className={TONES[tone]} />)}
      {desktop && (
        <g ref={glow} data-glow data-on="0">
          {cells.map(({ c, r }, i) => (
            <rect key={`${c}-${r}`} x={left ? c : COLS - 1 - c} y={ROWS - 1 - r} width={1} height={1} className="pixel-glitter"
              style={{ fill: '#fff', fillOpacity: 0, animationDuration: `${own[i]!.seconds.toFixed(2)}s`, animationDelay: `${own[i]!.delay.toFixed(2)}s` }} />
          ))}
        </g>
      )}
    </svg>
    </div>
  )
}
