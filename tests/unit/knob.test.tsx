import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Knob } from '../../src/features/ora/Knob'

/** The round dial that sets speed, pitch and volume. It must work as a slider for everyone, not only with a mouse. */

const calls: number[] = []
function Volume({ start = 0.5, disabled = false }: { start?: number; disabled?: boolean }) {
  const [v, setV] = useState(start)
  return <Knob label="Voice volume" value={v} min={0} max={1} step={0.05} format={(x) => `${Math.round(x * 100)}%`} disabled={disabled}
    onChange={(n) => { calls.push(n); setV(n) }} />
}
const dial = () => screen.getByRole('slider', { name: 'Voice volume' })

/** jsdom has no pointer events, so this stands in for them: a mouse event that also carries a pointer id. */
class FakePointerEvent extends MouseEvent {
  pointerId: number
  constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) { super(type, init); this.pointerId = init.pointerId ?? 0 }
}

beforeEach(() => {
  Object.defineProperty(window, 'PointerEvent', { value: FakePointerEvent, configurable: true, writable: true })
  calls.length = 0
  // the knob measures itself to see where a pointer is round it: 100 x 100, at the top left of the page
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON() {} } as DOMRect)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); delete (window as unknown as { PointerEvent?: unknown }).PointerEvent })

describe('knob', () => {
  it('is a slider that says its value in words', () => {
    render(<Volume />)
    expect(dial()).toHaveAttribute('aria-valuemin', '0')
    expect(dial()).toHaveAttribute('aria-valuemax', '1')
    expect(dial()).toHaveAttribute('aria-valuenow', '0.5')
    expect(dial()).toHaveAttribute('aria-valuetext', '50%')
    expect(dial()).toHaveAttribute('tabindex', '0')
  })

  it('turns with the keyboard, in steps, and stops at its ends', async () => {
    const user = userEvent.setup()
    render(<Volume />)
    dial().focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(dial()).toHaveAttribute('aria-valuetext', '60%')
    await user.keyboard('{ArrowLeft}{ArrowDown}{ArrowDown}')
    expect(dial()).toHaveAttribute('aria-valuetext', '45%')
    await user.keyboard('{PageUp}')
    expect(dial()).toHaveAttribute('aria-valuetext', '55%') // a tenth of the range
    await user.keyboard('{End}')
    expect(dial()).toHaveAttribute('aria-valuetext', '100%')
    calls.length = 0
    await user.keyboard('{ArrowRight}{ArrowUp}{PageUp}')
    expect(calls).toEqual([]) // already at the end: nothing to report
    await user.keyboard('{Home}')
    expect(dial()).toHaveAttribute('aria-valuetext', '0%')
    await user.keyboard('{ArrowLeft}{PageDown}')
    expect(dial()).toHaveAttribute('aria-valuetext', '0%')
  })

  it('does not add rounding errors to its value', async () => {
    const user = userEvent.setup()
    render(<Volume start={0} />)
    dial().focus()
    for (let i = 0; i < 7; i++) await user.keyboard('{ArrowRight}')
    expect(calls[calls.length - 1]).toBe(0.35) // not 0.35000000000000003
  })

  it('jumps to where it is pressed: straight up is the middle, right and left are either side', () => {
    render(<Volume start={0} />)
    fireEvent.pointerDown(dial(), { clientX: 50, clientY: 0, button: 0, pointerId: 1 })
    expect(dial()).toHaveAttribute('aria-valuenow', '0.5')
    fireEvent.pointerUp(dial(), { pointerId: 1 })
    fireEvent.pointerDown(dial(), { clientX: 100, clientY: 50, button: 0, pointerId: 1 })
    expect(dial()).toHaveAttribute('aria-valuenow', '0.85')
    fireEvent.pointerUp(dial(), { pointerId: 1 })
    fireEvent.pointerDown(dial(), { clientX: 0, clientY: 50, button: 0, pointerId: 1 })
    expect(dial()).toHaveAttribute('aria-valuenow', '0.15')
  })

  it('follows a drag round the dial', () => {
    render(<Volume start={0} />)
    fireEvent.pointerDown(dial(), { clientX: 0, clientY: 50, button: 0, pointerId: 1 }) // left
    fireEvent.pointerMove(dial(), { clientX: 50, clientY: 0, pointerId: 1 }) // up
    expect(dial()).toHaveAttribute('aria-valuenow', '0.5')
    fireEvent.pointerMove(dial(), { clientX: 100, clientY: 50, pointerId: 1 }) // right
    expect(dial()).toHaveAttribute('aria-valuenow', '0.85')
    fireEvent.pointerUp(dial(), { pointerId: 1 })
    fireEvent.pointerMove(dial(), { clientX: 0, clientY: 50, pointerId: 1 }) // let go: moving no longer turns it
    expect(dial()).toHaveAttribute('aria-valuenow', '0.85')
  })

  it('does not jump from one end to the other when dragged across the gap at the bottom', () => {
    render(<Volume start={0} />)
    fireEvent.pointerDown(dial(), { clientX: 100, clientY: 50, button: 0, pointerId: 1 }) // right
    fireEvent.pointerMove(dial(), { clientX: 80, clientY: 100, pointerId: 1 }) // lower right: past the end
    expect(dial()).toHaveAttribute('aria-valuenow', '1')
    fireEvent.pointerMove(dial(), { clientX: 20, clientY: 100, pointerId: 1 }) // across the gap to the lower left
    expect(dial()).toHaveAttribute('aria-valuenow', '1') // it stops at the end, as a real knob does
    expect(calls).not.toContain(0)
    fireEvent.pointerMove(dial(), { clientX: 0, clientY: 50, pointerId: 1 }) // still turning the same way: it stays at the end
    expect(dial()).toHaveAttribute('aria-valuenow', '1')
    fireEvent.pointerMove(dial(), { clientX: 20, clientY: 100, pointerId: 1 }) // turned back the other way: it comes down from the end
    expect(Number(dial().getAttribute('aria-valuenow'))).toBeLessThan(1)
    expect(Number(dial().getAttribute('aria-valuenow'))).toBeGreaterThan(0.5)
  })

  it('ignores a press in the very middle, and the right mouse button', () => {
    render(<Volume start={0.5} />)
    fireEvent.pointerDown(dial(), { clientX: 51, clientY: 51, button: 0, pointerId: 1 })
    fireEvent.pointerDown(dial(), { clientX: 100, clientY: 50, button: 2, pointerId: 1 })
    expect(calls).toEqual([])
  })

  it('does nothing, and says so, when it is disabled', async () => {
    const user = userEvent.setup()
    render(<Volume disabled />)
    expect(dial()).toHaveAttribute('aria-disabled', 'true')
    expect(dial()).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(dial(), { key: 'ArrowRight' })
    fireEvent.pointerDown(dial(), { clientX: 100, clientY: 50, button: 0, pointerId: 1 })
    await user.click(dial())
    expect(calls).toEqual([])
    expect(dial()).toHaveAttribute('aria-valuenow', '0.5')
  })
})
