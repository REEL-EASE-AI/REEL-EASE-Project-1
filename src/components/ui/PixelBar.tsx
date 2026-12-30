export const BAR_COLS = 66
export const BAR_ROWS = 2
const CELL = 5
const PITCH = 7

/** How many columns are lit for a percentage: none for an empty list, all of them only for a finished one, and never rounded to either end early. */
export function litColumns(percent: number, cols = BAR_COLS) {
  const p = Math.min(100, Math.max(0, percent))
  if (p <= 0) return 0
  if (p >= 100) return cols
  return Math.min(cols - 1, Math.max(1, Math.round((p / 100) * cols)))
}

/** One path for a run of columns: a small square for every cell of the two rows. */
function cells(from: number, to: number) {
  let d = ''
  for (let c = from; c < to; c++) for (let r = 0; r < BAR_ROWS; r++) d += `M${c * PITCH} ${r * PITCH}h${CELL}v${CELL}h-${CELL}z`
  return d
}

/**
 * How far along a list is, drawn as a strip of small squares in two rows: the ones that are done in full colour, the rest dimmed.
 * The colour is the card's text colour, so it reads on every card.
 */
export function PixelBar({ percent, color }: { percent: number; color: string }) {
  const lit = litColumns(percent)
  return (
    <svg aria-hidden="true" data-pixel-bar data-lit={lit} viewBox={`0 0 ${BAR_COLS * PITCH - (PITCH - CELL)} ${BAR_ROWS * PITCH - (PITCH - CELL)}`} shapeRendering="crispEdges" className="block w-full">
      {lit > 0 && <path data-lit-cells d={cells(0, lit)} fill={color} />}
      {lit < BAR_COLS && <path data-dim-cells d={cells(lit, BAR_COLS)} fill={color} fillOpacity={0.3} />}
    </svg>
  )
}
