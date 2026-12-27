import { render } from '@testing-library/react'
import { createRef } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from '../../src/components/ui/DotArrows'

/** The arrows and chevrons are rows of round dots, and stand in for the ones from lucide-react. */

const dots = (svg: SVGElement) => [...svg.querySelectorAll('circle')].map((c) => ({ x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')), r: Number(c.getAttribute('r')) }))
const draw = (Icon: typeof ArrowRight, props: Record<string, unknown> = {}) => {
  const { container } = render(<Icon {...props} />)
  return container.querySelector('svg') as SVGSVGElement
}

describe('the dotted arrows', () => {
  it('are drawn with round dots only, filled with the text colour, with nothing stroked', () => {
    for (const Icon of [ArrowRight, ArrowLeft, ArrowUp, ArrowDown, ArrowUpRight, ChevronRight, ChevronLeft, ChevronUp, ChevronDown]) {
      const svg = draw(Icon)
      expect(svg.querySelectorAll('circle').length).toBeGreaterThan(4)
      expect(svg.querySelectorAll('path, line, polyline').length).toBe(0)
      expect(svg).toHaveAttribute('fill', 'currentColor')
      expect(svg).toHaveAttribute('stroke', 'none')
      expect(svg).toHaveClass('dot-icon')
    }
  })

  it('have an arrow made of a shaft of five dots with a head of two dots on each side, and a chevron of five dots', () => {
    expect(dots(draw(ArrowRight))).toHaveLength(9)
    expect(dots(draw(ChevronRight))).toHaveLength(5)
    expect(dots(draw(ArrowUpRight))).toHaveLength(9)
  })

  it('point the way they are named: the tip is the dot furthest that way, in the middle of the other side', () => {
    const tip = (svg: SVGSVGElement, axis: 'x' | 'y', sign: 1 | -1) => {
      const all = dots(svg)
      const far = Math.max(...all.map((d) => d[axis] * sign))
      return all.filter((d) => d[axis] * sign === far)
    }
    for (const [Icon, axis, sign] of [[ArrowRight, 'x', 1], [ArrowLeft, 'x', -1], [ArrowDown, 'y', 1], [ArrowUp, 'y', -1], [ChevronRight, 'x', 1], [ChevronLeft, 'x', -1], [ChevronDown, 'y', 1], [ChevronUp, 'y', -1]] as const) {
      const found = tip(draw(Icon), axis, sign)
      expect(found, `${Icon.displayName}`).toHaveLength(1) // one dot at the point
      expect(axis === 'x' ? found[0]!.y : found[0]!.x).toBeCloseTo(12, 5) // and it is in the middle
    }
  })

  it('keep every dot inside the picture, and the picture centred', () => {
    for (const Icon of [ArrowRight, ArrowLeft, ArrowUp, ArrowDown, ChevronRight, ChevronLeft, ChevronUp, ChevronDown]) {
      const all = dots(draw(Icon))
      for (const d of all) {
        expect(d.x - d.r).toBeGreaterThanOrEqual(0); expect(d.x + d.r).toBeLessThanOrEqual(24)
        expect(d.y - d.r).toBeGreaterThanOrEqual(0); expect(d.y + d.r).toBeLessThanOrEqual(24)
      }
      const mid = (axis: 'x' | 'y') => (Math.min(...all.map((d) => d[axis])) + Math.max(...all.map((d) => d[axis]))) / 2
      expect(mid('x')).toBeCloseTo(12, 5)
      expect(mid('y')).toBeCloseTo(12, 5)
    }
  })

  it('never let two dots touch', () => {
    for (const Icon of [ArrowRight, ArrowUpRight, ChevronDown]) {
      const all = dots(draw(Icon, { strokeWidth: 2 }))
      for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)
    }
  })

  it('take the props of the icons they stand in for: size, class, aria-hidden, a ref, and a heavier stroke for bigger dots', () => {
    const svg = draw(ArrowDown, { size: 14, className: 'text-ink3 rotate-180', 'aria-hidden': 'true', 'data-x': 'y' })
    expect(svg).toHaveAttribute('width', '14')
    expect(svg).toHaveAttribute('height', '14')
    expect(svg).toHaveClass('dot-icon', 'text-ink3', 'rotate-180')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('data-x', 'y')
    const ref = createRef<SVGSVGElement>()
    render(<ArrowUp ref={ref} />)
    expect(ref.current).toBeInstanceOf(SVGSVGElement)
    expect(draw(ArrowRight).getAttribute('width')).toBe('24') // lucide's own default
    const light = dots(draw(ChevronRight, { strokeWidth: 1.5 }))[0]!.r
    const heavy = dots(draw(ChevronRight, { strokeWidth: 2 }))[0]!.r
    expect(heavy).toBeGreaterThan(light)
  })
})
