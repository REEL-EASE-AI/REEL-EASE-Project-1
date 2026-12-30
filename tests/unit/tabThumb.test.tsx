import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LEAD_MS, TRAIL_MS, TabThumb } from '../../src/components/ui/TabThumb'

const thumb = (c: HTMLElement) => c.querySelector('[data-tab-thumb]') as HTMLElement

describe('the sliding container of the phone tab bar', () => {
  afterEach(() => cleanup())

  it('is one shape, hidden from screen readers and from touches, behind the icons', () => {
    const { container } = render(<TabThumb index={2} count={4} />)
    expect(container.querySelectorAll('[data-tab-thumb]')).toHaveLength(1)
    expect(thumb(container)).toHaveAttribute('aria-hidden', 'true')
    expect(thumb(container)).toHaveClass('pointer-events-none', 'absolute', 'z-0', 'rounded-full')
    expect(thumb(container)).toHaveAttribute('data-tab-thumb', '2')
  })

  it('is the brand blue in the light theme and white in the dark one, both at 10% (90% see-through)', () => {
    const { container } = render(<TabThumb index={0} count={4} />)
    expect(thumb(container)).toHaveClass('bg-[rgb(var(--accent)/0.1)]', 'dark:bg-[rgb(255_255_255/0.1)]')
  })

  it('moves with its front edge first and its back edge after, so it stretches on the way: right going right, left going left', () => {
    expect(LEAD_MS).toBeLessThan(TRAIL_MS)
    const { container, rerender } = render(<TabThumb index={0} count={4} />)
    rerender(<TabThumb index={3} count={4} />)
    expect(thumb(container)).toHaveAttribute('data-tab-thumb', '3')
    expect(thumb(container)).toHaveAttribute('data-way', 'right')
    expect(thumb(container).style.transition).toMatch(/^right 260ms.*left 440ms/)
    rerender(<TabThumb index={1} count={4} />)
    expect(thumb(container)).toHaveAttribute('data-way', 'left')
    expect(thumb(container).style.transition).toMatch(/^left 260ms.*right 440ms/)
  })

  it('stays where it was, faded out, on a page the bar has no icon for', () => {
    const { container, rerender } = render(<TabThumb index={2} count={4} />)
    expect(thumb(container)).toHaveAttribute('data-shown')
    expect(thumb(container).style.opacity).toBe('1')
    rerender(<TabThumb index={-1} count={4} />)
    expect(thumb(container)).toHaveAttribute('data-tab-thumb', '2')
    expect(thumb(container)).not.toHaveAttribute('data-shown')
    expect(thumb(container).style.opacity).toBe('0')
    rerender(<TabThumb index={2} count={4} />) // and comes back to the same place without a slide
    expect(thumb(container).style.opacity).toBe('1')
    expect(thumb(container)).toHaveAttribute('data-tab-thumb', '2')
  })

  it('starts on the first icon, faded out, when it opens on a page the bar has no icon for', () => {
    const { container } = render(<TabThumb index={-1} count={4} />)
    expect(thumb(container)).toHaveAttribute('data-tab-thumb', '0')
    expect(thumb(container).style.opacity).toBe('0')
  })

  it('does not animate for people who ask for less motion', () => {
    const { container } = render(<TabThumb index={0} count={4} />)
    expect(thumb(container)).toHaveClass('motion-reduce:!transition-none')
  })
})
