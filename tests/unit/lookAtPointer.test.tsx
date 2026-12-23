import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOTICE_PX, useLookAtPointer } from '../../src/lib/lookAtPointer'

/** A face on a box 100 across, whose middle is at (150, 150) in the window (jsdom lays nothing out). */
function Face() {
  const ref = useRef<HTMLDivElement>(null)
  const look = useLookAtPointer(ref)
  return <div ref={ref} data-testid="face">{look ? `${look.x},${look.y}` : 'none'}</div>
}
const show = () => {
  render(<Face />)
  const face = screen.getByTestId('face')
  vi.spyOn(face, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 100, width: 100, height: 100, right: 200, bottom: 200, x: 100, y: 100, toJSON() {} })
  return face
}
const move = (x: number, y: number, pointerType = 'mouse') => {
  const e = new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true })
  Object.defineProperty(e, 'pointerType', { value: pointerType })
  window.dispatchEvent(e)
}
const aFrame = () => new Promise((done) => requestAnimationFrame(() => done(undefined)))

const before = window.matchMedia
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.matchMedia = before
})

describe('a face looking at the mouse (the assistant’s button, and the 0 of the 404 picture)', () => {
  it('looks at nothing until a mouse moves', () => {
    expect(show()).toHaveTextContent('none')
  })

  it('turns all the way to the mouse from 60 px off, and less the nearer it is, and looks straight ahead when it is right on the middle', async () => {
    const face = show()
    move(150 + 100, 150) // to the right
    await waitFor(() => expect(face).toHaveTextContent('1,0'))
    move(150 - 30, 150) // 30 px to the left: half a turn
    await waitFor(() => expect(face).toHaveTextContent('-0.5,0'))
    move(150, 150 + 60) // below, 60 px: all the way (down is positive)
    await waitFor(() => expect(face).toHaveTextContent('0,1'))
    move(150, 150 - 200) // above
    await waitFor(() => expect(face).toHaveTextContent('0,-1'))
    move(150 + 60, 150 + 80) // 100 px off, across and down: the direction is kept, and the turn is the full one
    await waitFor(() => expect(face).toHaveTextContent('0.6,0.8'))
    move(150, 150)
    await waitFor(() => expect(face).toHaveTextContent('0,0'))
  })

  it('notices the mouse from four inches beyond the edge of what it is on, and not a pixel further', async () => {
    expect(NOTICE_PX).toBe(4 * 96)
    const face = show()
    move(150 + 50 + NOTICE_PX, 150) // the box is 100 across, so its edge is 50 from the middle
    await waitFor(() => expect(face).toHaveTextContent('1,0'))
    move(150 + 50 + NOTICE_PX + 1, 150)
    await waitFor(() => expect(face).toHaveTextContent('none'))
  })

  it('looks at nothing again when the mouse leaves the window', async () => {
    const face = show()
    move(250, 150)
    await waitFor(() => expect(face).toHaveTextContent('1,0'))
    document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))
    await waitFor(() => expect(face).toHaveTextContent('none'))
  })

  it('follows a mouse only: not a finger, and not a pen', async () => {
    const face = show()
    move(250, 150)
    await waitFor(() => expect(face).toHaveTextContent('1,0'))
    move(50, 150, 'touch')
    move(50, 150, 'pen')
    await aFrame()
    await aFrame()
    expect(face).toHaveTextContent('1,0') // not turned to the left
  })

  it('does not follow when the person has asked for less motion', async () => {
    window.matchMedia = ((q: string) => ({ media: q, matches: q.includes('prefers-reduced-motion: reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    const face = show()
    move(250, 150)
    await aFrame()
    await aFrame()
    expect(face).toHaveTextContent('none')
  })

  it('works where the browser has no way to ask about motion, and stops listening when it goes away', () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia
    show()
    const off = vi.spyOn(window, 'removeEventListener')
    const offRoot = vi.spyOn(document.documentElement, 'removeEventListener')
    cleanup()
    expect(off.mock.calls.map(([type]) => type)).toContain('pointermove')
    expect(offRoot.mock.calls.map(([type]) => type)).toContain('mouseleave')
  })
})
