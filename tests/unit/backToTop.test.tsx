import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BackToTop } from '../../src/features/landing/BackToTop'

/** A footer whose top is where the test says, and a window of 800px that has been scrolled as far as the test says. */
function setup(footTop: number, scrolled: number) {
  const foot = document.createElement('footer')
  document.body.appendChild(foot)
  const ref = createRef<HTMLElement>() as { current: HTMLElement | null }
  ref.current = foot
  let top = footTop
  foot.getBoundingClientRect = () => ({ top, bottom: top + 400, left: 0, right: 1000, width: 1000, height: 400, x: 0, y: top, toJSON: () => ({}) })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrolled })
  const view = render(<BackToTop foot={ref} />)
  const move = (nextTop: number, nextScrolled: number) => {
    top = nextTop
    Object.defineProperty(window, 'scrollY', { configurable: true, value: nextScrolled })
    act(() => { window.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(40) }) // the page looks once a frame, not at every scroll event
  }
  return { ...view, move }
}
/** The button itself, shown or not (a hidden one has no name for the role queries, which is the point of hiding it). */
const arrow = () => document.querySelector('button[aria-label="Back to top"]') as HTMLButtonElement

describe('the arrow back to the top of a public page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  })
  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    vi.useRealTimers()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
  })

  it('is not there while the foot of the page is still below the screen, and then neither to the eye nor to a screen reader or a keyboard', () => {
    setup(2400, 600)
    expect(arrow()).not.toHaveAttribute('data-shown')
    expect(arrow()).toHaveAttribute('aria-hidden', 'true')
    expect(arrow()).toHaveAttribute('tabindex', '-1')
    expect(arrow()).toHaveClass('opacity-0', 'pointer-events-none') // and it cannot be pressed
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
  })

  it('comes up when the foot of the page comes onto the screen', () => {
    const { move } = setup(2400, 600)
    move(900, 1500) // still below the screen
    expect(arrow()).not.toHaveAttribute('data-shown')
    move(700, 1700) // its top edge is on the screen
    expect(arrow()).toHaveAttribute('data-shown')
    expect(arrow()).not.toHaveAttribute('aria-hidden')
    expect(arrow()).toHaveAttribute('tabindex', '0')
    expect(arrow()).toHaveClass('opacity-100')
    expect(screen.getByRole('button', { name: 'Back to top' })).toBeInTheDocument()
  })

  it('goes away again when the foot leaves the screen', () => {
    const { move } = setup(300, 2000)
    expect(arrow()).toHaveAttribute('data-shown')
    move(1400, 900)
    expect(arrow()).not.toHaveAttribute('data-shown')
    expect(arrow()).toHaveAttribute('aria-hidden', 'true')
  })

  it('is not there on a page that has not been scrolled, even when its foot is already on the screen: there is no top to go back to', () => {
    const { move } = setup(300, 0)
    expect(arrow()).not.toHaveAttribute('data-shown')
    move(300, 2)
    expect(arrow()).not.toHaveAttribute('data-shown')
    move(300, 120)
    expect(arrow()).toHaveAttribute('data-shown')
  })

  it('takes the visitor to the top of the page, smoothly, when it is pressed', () => {
    setup(300, 2000)
    fireEvent.click(screen.getByRole('button', { name: 'Back to top' }))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('does it at once, with no gliding, for people who asked for less motion', () => {
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
    try {
      setup(300, 2000)
      fireEvent.click(screen.getByRole('button', { name: 'Back to top' }))
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
    } finally {
      window.matchMedia = original
    }
  })

  it('is small, at the middle of the top of the footer\'s block (its parent is the positioned one), with the app’s dotted arrow and no words', () => {
    setup(300, 2000)
    const button = screen.getByRole('button', { name: 'Back to top' })
    expect(button).toHaveClass('absolute', 'left-1/2', 'top-[10.91px]', '-ml-[18px]', 'h-9', 'w-9', 'rounded-full') // 12px from the top of the block taken up by 1.1 times (12 over 1.1) // 36px wide, pulled back by half of it: its middle is the middle of the block
    expect(button.className).not.toMatch(/\bfixed\b|bottom-5|right-5/) // not in a corner of the screen
    expect(button.textContent).toBe('')
    expect(button.querySelector('svg.dot-icon')).not.toBeNull()
  })

  it('stops listening when it is taken away', () => {
    const { unmount, move } = setup(300, 2000)
    unmount()
    expect(() => move(2000, 100)).not.toThrow()
    expect(document.querySelector('button[aria-label="Back to top"]')).toBeNull()
  })
})
