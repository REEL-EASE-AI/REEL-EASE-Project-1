import { useMemo } from 'react'
import { seeded } from './PixelCorner'

/** The edge is this many squares across and up. It is as wide as the page, so the squares get bigger with the screen. */
export const EDGE_COLS = 56
export const EDGE_ROWS = 6

export type EdgeCell = { /** Squares across from the left. */ c: number; /** Squares up from the solid block (0 is the row against it). */ r: number }

/**
 * The squares of the ragged top edge of the footer. The row against the solid block is nearly full, and each row up has fewer squares, so the solid blue breaks up into scattered
 * squares and dies out into the page. A slow wander of each column's chance makes it rise in clumps and dip in places, as in the picture it follows, instead of an even fade.
 */
export function edgeCells(seed: number, cols = EDGE_COLS, rows = EDGE_ROWS): EdgeCell[] {
  const rand = seeded(seed)
  const bias: number[] = []
  let b = 0
  for (let c = 0; c < cols; c++) { b = Math.max(-0.2, Math.min(0.2, b * 0.8 + (rand() - 0.5) * 0.3)); bias.push(b) }
  const cells: EdgeCell[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const chance = Math.min(0.97, ((rows - r) / rows) ** 1.7 + bias[c]! * (r === 0 ? 0.3 : 1))
      if (rand() < chance) cells.push({ c, r })
    }
  }
  return cells
}

/**
 * The top of the footer: squares in the footer's blue (`fill`), as wide as the page and sitting on the solid block, thinning out upward. It is only decoration, hidden from screen
 * readers. Its foot overlaps the block by a pixel so that no thin line of the page shows between them.
 */
export function PixelEdge({ seed = 11, className }: { seed?: number; className?: string }) {
  const cells = useMemo(() => edgeCells(seed), [seed])
  return (
    <svg aria-hidden="true" data-edge="footer" viewBox={`0 0 ${EDGE_COLS} ${EDGE_ROWS}`} shapeRendering="crispEdges" className={className ?? 'pointer-events-none -mb-px block h-auto w-full select-none fill-[#2c64f2]'}>
      {cells.map(({ c, r }) => <rect key={`${c}-${r}`} x={c} y={EDGE_ROWS - 1 - r} width={1} height={1} />)}
    </svg>
  )
}
