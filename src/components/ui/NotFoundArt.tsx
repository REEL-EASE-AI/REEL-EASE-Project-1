import { useRef } from 'react'
import { useLookAtPointer } from '../../lib/lookAtPointer'
import { MARK_COLS, MARK_FRAME_DOTS, MARK_PITCH, MARK_ROWS, MarkFace, markDotsPath } from './AssistantMark'

/**
 * The 4 of 404, drawn on the same grid, and with the same round dots, as the assistant's mark. Each '#' is one dot.
 * Two dots thick all the way, like the sides of the mark: a stem on the right, a bar across, and a slanting stroke from the top of the stem down to the left.
 */
export const FOUR = [
  '.....###..',
  '....####..',
  '...##.##..',
  '..##..##..',
  '.##...##..',
  '##....##..',
  '##########',
  '##########',
  '......##..',
  '......##..',
]

const cells = (rows: readonly string[], shift: number): Array<[number, number]> => rows.flatMap((row, j) => [...row].flatMap((c, i): Array<[number, number]> => (c === '#' ? [[i + shift, j]] : [])))

/** How big each 4 is next to the 0: 0.6 of its size, that is 40% smaller. The one number to change to make the 4s bigger or smaller. */
export const SMALL_FOUR = 0.6

const FOUR_COLS = FOUR[0]!.length
const ROWS = Math.max(FOUR.length, MARK_ROWS)
const GAP = 2 // empty columns between two of the figures
const FOUR_W = FOUR_COLS * SMALL_FOUR // columns a 4 takes up once it is made smaller
const FOUR_DOWN = ((ROWS - FOUR.length * SMALL_FOUR) / 2) * MARK_PITCH // how far down a 4 is put, to be level with the middle of the 0
const ZERO_AT = FOUR_W + GAP
const LAST_AT = ZERO_AT + MARK_COLS + GAP
const COLS = LAST_AT + FOUR_W

export const FOUR_DOT_COUNT = cells(FOUR, 0).length
const FOUR_PATH = markDotsPath(cells(FOUR, 0))
const ZERO_FRAME = markDotsPath(MARK_FRAME_DOTS)
const at = (col: number) => `translate(${+(col * MARK_PITCH).toFixed(2)} ${+FOUR_DOWN.toFixed(2)}) scale(${SMALL_FOUR})`

/**
 * 404, in dots. The 4s are smaller than the 0 (SMALL_FOUR) and level with its middle. The 0 is the assistant's mark: its two bars blink (see .mark-eyes in index.css; still when the person has asked for less motion),
 * and when a mouse comes within four inches the bars turn into round eyes that follow it, the same as on the assistant's button (useLookAtPointer, MarkFace).
 * The 0 is not petted, though: the happy face and the nuzzle are for the button only.
 * White in the dark theme and the brand blue in the light theme.
 */
export function NotFoundArt({ className = '' }: { className?: string }) {
  const frame = useRef<SVGPathElement>(null)
  const look = useLookAtPointer(frame)
  return (
    <svg role="img" aria-label="404" viewBox={`0 0 ${+(COLS * MARK_PITCH).toFixed(2)} ${ROWS * MARK_PITCH}`} fill="currentColor" focusable="false"
      className={`block h-auto w-[min(100%,26.2rem)] text-accent dark:text-white ${className}`}>
      <path data-glyph="4" transform={at(0)} d={FOUR_PATH} />
      <g transform={`translate(${+(ZERO_AT * MARK_PITCH).toFixed(2)} 0)`}>
        <path ref={frame} data-glyph="0" d={ZERO_FRAME} />
        <MarkFace mood={look ? 'watching' : 'idle'} look={look ?? undefined} idleClassName="mark-eyes" />
      </g>
      <path data-glyph="4" transform={at(LAST_AT)} d={FOUR_PATH} />
    </svg>
  )
}
