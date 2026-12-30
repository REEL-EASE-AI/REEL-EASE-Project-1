import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EDGE_COLS, EDGE_ROWS, PixelEdge, edgeCells } from '../../src/features/landing/PixelEdge'

describe('the ragged edge along the top of the footer', () => {
  it('is the same for the same seed and different for another', () => {
    expect(edgeCells(11)).toEqual(edgeCells(11))
    expect(edgeCells(11)).not.toEqual(edgeCells(12))
  })

  it('keeps every square in the grid, once each', () => {
    const cells = edgeCells(11)
    const seen = new Set<string>()
    for (const { c, r } of cells) {
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(EDGE_COLS)
      expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(EDGE_ROWS)
      seen.add(`${c}-${r}`)
    }
    expect(seen.size).toBe(cells.length)
  })

  it('is nearly full against the block and thins out row by row going up, with squares still scattered in the top row', () => {
    for (const seed of [11, 3, 99]) {
      const cells = edgeCells(seed)
      const row = (r: number) => cells.filter((x) => x.r === r).length / EDGE_COLS
      expect(row(0)).toBeGreaterThan(0.85)
      expect(row(0)).toBeLessThan(1) // a few holes, so the join is not a straight line
      for (let r = 1; r < EDGE_ROWS; r++) expect(row(r)).toBeLessThan(row(r - 1) + 0.08) // never denser going up, bar the wander of a few columns
      expect(row(EDGE_ROWS - 1)).toBeLessThan(0.3)
      expect(row(EDGE_ROWS - 1)).toBeGreaterThan(0) // the last squares are still there
    }
  })

  it('draws one square for each cell, hidden from a screen reader', () => {
    const { container } = render(<PixelEdge />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('viewBox', `0 0 ${EDGE_COLS} ${EDGE_ROWS}`)
    expect(svg.querySelectorAll('rect').length).toBe(edgeCells(11).length)
    expect(svg.querySelector('rect[y="' + (EDGE_ROWS - 1) + '"]')).toBeTruthy() // the row against the block is the bottom row of the picture
  })
})
