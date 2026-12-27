import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'
import { cn } from '../../lib/cn'

/**
 * The app's arrows and chevrons, drawn as rows of round dots. They take the same props as the icons from lucide-react (size,
 * strokeWidth for how heavy the dots are, className, aria-hidden), so one stands in for the other.
 */

/** A dot's place, in steps from the middle of the picture, with x to the right and y downwards. */
type Dot = readonly [number, number]

const turn = {
  right: ([x, y]: Dot): Dot => [x, y],
  down: ([x, y]: Dot): Dot => [-y, x],
  left: ([x, y]: Dot): Dot => [-x, -y],
  up: ([x, y]: Dot): Dot => [y, -x],
}
type Way = keyof typeof turn

/** An arrow pointing right: a shaft of five dots, and the head made of two dots on each side of the tip. */
const ARROW: readonly Dot[] = [[-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [1, -1], [0, -2], [1, 1], [0, 2]]
/** A chevron pointing right: five dots in a bend. */
const CHEVRON: readonly Dot[] = [[-1, -2], [0, -1], [1, 0], [0, 1], [-1, 2]]
/** An arrow pointing up and to the right, for a link that goes somewhere else. */
const CORNER: readonly Dot[] = [[-2, 2], [-1, 1], [0, 0], [1, -1], [2, -2], [1, -2], [0, -2], [2, -1], [2, 0]]

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** `step` is the space between dots and `dot` the radius of one at the usual weight, both in a picture 24 wide. */
function make(name: string, dots: readonly Dot[], step: number, dot: number, way: Way): LucideIcon {
  const placed = dots.map(turn[way])
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function DotIcon(
    { size = 24, strokeWidth = 1.5, color = 'currentColor', className, absoluteStrokeWidth: _absolute, children: _children, ...rest }, ref,
  ) {
    const r = clamp((dot * Number(strokeWidth)) / 1.5, dot * 0.8, dot * 1.25) // the heavier the stroke asked for, the bigger the dots
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none"
        className={cn('dot-icon', className)} {...rest}>
        {placed.map(([x, y]) => <circle key={`${x}:${y}`} cx={12 + x * step} cy={12 + y * step} r={r} />)}
      </svg>
    )
  })
  Icon.displayName = name
  return Icon as LucideIcon
}

export const ArrowRight = make('ArrowRight', ARROW, 4.4, 1.5, 'right')
export const ArrowDown = make('ArrowDown', ARROW, 4.4, 1.5, 'down')
export const ArrowLeft = make('ArrowLeft', ARROW, 4.4, 1.5, 'left')
export const ArrowUp = make('ArrowUp', ARROW, 4.4, 1.5, 'up')
export const ArrowUpRight = make('ArrowUpRight', CORNER, 4.4, 1.5, 'right')

export const ChevronRight = make('ChevronRight', CHEVRON, 3.6, 1.75, 'right')
export const ChevronDown = make('ChevronDown', CHEVRON, 3.6, 1.75, 'down')
export const ChevronLeft = make('ChevronLeft', CHEVRON, 3.6, 1.75, 'left')
export const ChevronUp = make('ChevronUp', CHEVRON, 3.6, 1.75, 'up')
