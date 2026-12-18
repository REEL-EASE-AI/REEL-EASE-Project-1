import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { ScrollToTop } from '../../src/app/ScrollToTop'

/** A page reached from one that was scrolled used to open part-way down (log in, then the home page). Every page opens at its top. */

const scrollTo = vi.fn()
// The animation frames are run by hand, so a scroll that happens after the page opened can be played at the right moment.
let frames: FrameRequestCallback[] = []
const nextFrame = () => { const run = frames; frames = []; run.forEach((cb) => cb(0)) }
const scrolledTo = (y: number) => Object.defineProperty(window, 'scrollY', { configurable: true, value: y })
beforeEach(() => {
  scrollTo.mockClear()
  frames = []
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb))
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); scrolledTo(0) })

function Back() { const go = useNavigate(); return <button onClick={() => go(-1)}>Back</button> }

function show() {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <ScrollToTop />
      <Routes>
        <Route path="/login" element={<Link to="/">Log in</Link>} />
        <Route path="/" element={<><p>Home</p><Back /><Link to="/#tasks">Jump</Link></>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('every page opens at its top', () => {
  it('goes to the top of the next page when the window had been scrolled down', async () => {
    const user = userEvent.setup()
    show()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 })
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('does nothing when the window is already at the top', async () => {
    const user = userEvent.setup()
    show()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('leaves going back to the browser, and a jump to a place on the same page alone', async () => {
    const user = userEvent.setup()
    show()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 500 })
    await user.click(screen.getByRole('link', { name: 'Jump' })) // /#tasks: the same page
    expect(scrollTo).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Back' })) // back: the browser puts the page where it was
    expect(scrollTo).not.toHaveBeenCalled()
    nextFrame()
    expect(scrollTo).not.toHaveBeenCalled() // and nothing is held at the top either
  })

  it('puts the page back at the top if something scrolls it just after it opened', async () => {
    const user = userEvent.setup()
    show()
    scrolledTo(0)
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    expect(scrollTo).not.toHaveBeenCalled()
    scrolledTo(232) // the browser, or the layout, moved the page down a moment later
    nextFrame()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('lets go as soon as the person scrolls, clicks or types, and after about half a second', async () => {
    const user = userEvent.setup()
    show()
    scrolledTo(0)
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    window.dispatchEvent(new Event('wheel')) // the person takes over
    scrolledTo(400)
    nextFrame()
    expect(scrollTo).not.toHaveBeenCalled()
    // and on its own it stops after a short while too
    cleanup()
    scrollTo.mockClear()
    show()
    scrolledTo(0)
    await user.click(screen.getByRole('link', { name: 'Log in' }))
    await screen.findByText('Home')
    for (let i = 0; i < 40; i++) nextFrame()
    scrolledTo(400)
    nextFrame()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
