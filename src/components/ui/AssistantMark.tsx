import type { CSSProperties, SVGProps } from 'react'

/**
 * The assistant's mark: a rounded square drawn in dots with a face inside.
 * Each '#' is one dot. It takes its colour from the text colour.
 *
 *   idle      two vertical bars (the static logo)
 *   watching  two round eyes that look towards `look`
 *   happy     two closed, smiling eyes (^ ^), as if being petted
 */
export type Mood = 'idle' | 'watching' | 'happy'

const FRAME = [
  '..#######..',
  '.#########.',
  '##.......##',
  '##.......##',
  '##.......##',
  '##.......##',
  '##.......##',
  '##.......##',
  '.#########.',
  '..#######..',
]
// Face dots as [column, row] cells on the same grid.
const BARS: Array<[number, number]> = [[3, 3], [3, 4], [3, 5], [3, 6], [7, 3], [7, 4], [7, 5], [7, 6]]
const HAPPY: Array<[number, number]> = [[3, 4], [2, 5], [4, 5], [7, 4], [6, 5], [8, 5]]

const PITCH = 100
const RADIUS = 44
const COLS = FRAME[0].length
const ROWS = FRAME.length

const dots = (cells: Array<[number, number]>) =>
  cells
    .map(([i, j]) => {
      const x = i * PITCH + PITCH / 2 - RADIUS
      const y = j * PITCH + PITCH / 2
      return `M${x} ${y}a${RADIUS} ${RADIUS} 0 1 0 ${2 * RADIUS} 0a${RADIUS} ${RADIUS} 0 1 0 ${-2 * RADIUS} 0`
    })
    .join('')

/**
 * The mark's own dots, for anything else that has to be drawn from them (the loading screen forms the mark out of its dots): the grid it sits on,
 * how big a dot is next to the space between two, and every dot of the idle mark as [column, row], row by row from the top.
 */
export const MARK_COLS = FRAME[0].length
export const MARK_ROWS = FRAME.length
export const MARK_DOT_RATIO = RADIUS / PITCH
/** The dots of the rounded square, and the dots of the two eyes inside it (the idle face), each as [column, row]. */
export const MARK_FRAME_DOTS: ReadonlyArray<readonly [number, number]> = FRAME.flatMap((row, j) => [...row].flatMap((c, i): Array<[number, number]> => (c === '#' ? [[i, j]] : [])))
export const MARK_EYE_DOTS: ReadonlyArray<readonly [number, number]> = BARS
export const MARK_DOTS: ReadonlyArray<readonly [number, number]> = [...MARK_FRAME_DOTS, ...MARK_EYE_DOTS].sort((p, q) => p[1] - q[1] || p[0] - q[0])
/** An SVG path of round dots, one for each [column, row] cell, on the mark's own grid (a cell is `MARK_PITCH` across, a dot `2 * MARK_DOT_RADIUS`). */
export const markDotsPath = (cells: ReadonlyArray<readonly [number, number]>): string => dots(cells as Array<[number, number]>)
export const MARK_PITCH = PITCH

const FRAME_PATH = dots(FRAME.flatMap((row, j) => [...row].flatMap((c, i): Array<[number, number]> => (c === '#' ? [[i, j]] : []))))
const BARS_PATH = dots(BARS)
const HAPPY_PATH = dots(HAPPY)

/** How far (in grid units) the round eyes can travel without touching the frame. */
const LOOK_X = 60
const LOOK_Y = 90
const EYE_R = 88

const fade = (on: boolean): CSSProperties => ({ opacity: on ? 1 : 0, transition: 'opacity 140ms ease-out' })

/**
 * The face inside the mark's frame, on the mark's own grid: the two bars, the happy ^ ^, or the two round eyes that look towards `look` (each from -1 to 1).
 * The one that matches `mood` fades in and the others fade out. `idleClassName` is for the bars alone, for whoever wants them to do something while the face is idle (the 0 of the 404 blinks them).
 */
export function MarkFace({ mood, look = { x: 0, y: 0 }, idleClassName }: { mood: Mood; look?: { x: number; y: number }; idleClassName?: string }) {
  const eye: CSSProperties = {
    transformBox: 'fill-box',
    transformOrigin: 'center',
    transform: `scale(${mood === 'watching' ? 1 : 0.4})`,
    transition: 'transform 160ms ease-out',
  }
  return (
    <>
      <path data-face="idle" className={idleClassName} d={BARS_PATH} style={fade(mood === 'idle')} />
      <path data-face="happy" d={HAPPY_PATH} style={fade(mood === 'happy')} />
      <g data-face="watching" style={{ ...fade(mood === 'watching'), transform: `translate(${look.x * LOOK_X}px, ${look.y * LOOK_Y}px)`, transition: 'opacity 140ms ease-out, transform 110ms ease-out' }}>
        <circle cy={500} r={EYE_R} cx={350} style={eye} />
        <circle cy={500} r={EYE_R} cx={750} style={eye} />
      </g>
    </>
  )
}

export function AssistantMark({
  size = 40,
  mood = 'idle',
  look = { x: 0, y: 0 },
  ...rest
}: {
  size?: number
  mood?: Mood
  /** Direction to look in, each from -1 to 1. Only used while `mood` is watching. */
  look?: { x: number; y: number }
} & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>) {
  return (
    <svg viewBox={`0 0 ${COLS * PITCH} ${ROWS * PITCH}`} width={size} height={(size * ROWS) / COLS} fill="currentColor" aria-hidden="true" focusable="false" data-mood={mood} {...rest}>
      <path d={FRAME_PATH} />
      <MarkFace mood={mood} look={look} />
    </svg>
  )
}
