import { createRef } from 'react'
import { cleanup, render } from '@testing-library/react'
import * as Pixel from '../../src/components/ui/PixelIcons'
import { GLYPH_NAMES, GRID, glyphOf, glyphPath, pixelIcon } from '../../src/components/ui/PixelIcons'

/** The icons are rows of pixels: drawn on a grid, at most 11 by 11, in the colour of the text round them. */
afterEach(() => cleanup())

describe('the pixel icons', () => {
  it('has a glyph for each of the icons, and each icon is exported by its name', () => {
    expect(GLYPH_NAMES.length).toBeGreaterThanOrEqual(48)
    for (const name of GLYPH_NAMES) expect(typeof (Pixel as Record<string, unknown>)[name], name).toBe('object')
  })

  it('every glyph is made of # and . only, with rows as wide as each other, and at most 11 by 11', () => {
    for (const name of GLYPH_NAMES) {
      const rows = glyphOf(name)
      const width = rows[0]!.length
      expect(rows.length, `${name} height`).toBeLessThanOrEqual(GRID - 2)
      expect(width, `${name} width`).toBeLessThanOrEqual(GRID - 2)
      for (const row of rows) { expect(row, name).toMatch(/^[#.]+$/); expect(row.length, `${name} row`).toBe(width) }
      expect(rows.join('').includes('#'), `${name} has pixels`).toBe(true)
    }
  })

  it('draws each run of pixels in a row as one rectangle, centred in the picture', () => {
    expect(glyphPath(['#'])).toBe('M6 6h1v1h-1z')
    expect(glyphPath(['##.#', '....'])).toBe('M4 5h2v1h-2zM7 5h1v1h-1z')
  })

  it('renders as a hard-edged picture in the colour of the text, with its name as a class', () => {
    const { container } = render(<Pixel.CheckCheck size={20} className="text-accent" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '20')
    expect(svg).toHaveAttribute('height', '20')
    expect(svg).toHaveAttribute('viewBox', `0 0 ${GRID} ${GRID}`)
    expect(svg).toHaveAttribute('fill', 'currentColor')
    expect(svg).toHaveAttribute('shape-rendering', 'crispEdges')
    expect(svg).toHaveClass('pixel-icon', 'pixel-check-check', 'text-accent')
  })

  it('takes a ref, a colour and the attributes of an svg like the icons it stands in for, and ignores a line weight', () => {
    const ref = createRef<SVGSVGElement>()
    const { container } = render(<Pixel.Plus ref={ref} color="#fff" strokeWidth={4} aria-hidden="true" data-x="1" />)
    const svg = container.querySelector('svg')!
    expect(ref.current).toBe(svg)
    expect(svg).toHaveAttribute('fill', '#fff')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('data-x', '1')
    expect(svg).not.toHaveAttribute('stroke-width')
    expect(svg).toHaveAttribute('width', '24')
  })

  it('tells an icon from the one it is made from by its drawing: the "off" icons have a line across', () => {
    expect(glyphPath(glyphOf('EyeOff'))).not.toBe(glyphPath(glyphOf('Eye')))
    expect(glyphPath(glyphOf('MicOff'))).not.toBe(glyphPath(glyphOf('Mic')))
    expect(glyphPath(glyphOf('CloudOff'))).not.toBe(glyphPath(glyphOf('Eye')))
  })

  it('names a made icon, so it can be found in the tools of the browser', () => {
    expect(pixelIcon('Anything', ['#']).displayName).toBe('Anything')
  })
})
