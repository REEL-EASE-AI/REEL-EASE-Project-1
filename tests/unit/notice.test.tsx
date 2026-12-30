import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Notice } from '../../src/components/ui/Notice'
import { OraCard } from '../../src/features/settings/OraCard'

/** The classes that would draw a box round a message. */
const BOX = /(^|\s)(border(-\S+)?|bg-\S+|rounded(-\S+)?|p[xy]?-\d\S*|shadow(-\S+)?|ring(-\S+)?)(\s|$)/

describe('messages to the person (warnings and notes)', () => {
  it('is only coloured text: no border, background, padding or rounded corners round it', () => {
    for (const tone of ['error', 'info'] as const) {
      render(<Notice tone={tone}>Something to know</Notice>)
    }
    for (const el of [screen.getByRole('alert'), screen.getByRole('status')]) {
      expect(el.className).not.toMatch(BOX)
      expect(el.textContent).toBe('Something to know')
    }
  })

  it('shows a warning in the warning colour and a note in the quieter one', () => {
    render(<><Notice tone="error">Bad</Notice><Notice>Fine</Notice></>)
    expect(screen.getByRole('alert').className).toContain('text-danger')
    expect(screen.getByRole('status').className).not.toContain('text-danger')
  })
})

describe('the ORA settings link', () => {
  it('is a plain brand-blue button with white words, a size smaller, and no outlined box round it', () => {
    render(<MemoryRouter><OraCard /></MemoryRouter>)
    const link = screen.getByRole('link', { name: /settings/ })
    expect(link).toHaveClass('bg-accent', 'text-white', 'text-[13px]')
    expect(link.className).not.toMatch(/(^|\s)border(\s|$)|bg-card|border-line/) // no container of its own
    expect(link.className).not.toContain('text-[14px]')
  })

  it('slides its arrow along when the mouse is over the link, or it has the keyboard, and stays still for people who asked for less motion', () => {
    render(<MemoryRouter><OraCard /></MemoryRouter>)
    const link = screen.getByRole('link', { name: /settings/ })
    expect(link.className).toMatch(/(^|\s)group(\s|$)/)
    const arrow = link.querySelector('svg')!
    const cls = arrow.getAttribute('class') ?? ''
    expect(cls).toContain('group-hover:translate-x-1')
    expect(cls).toContain('group-focus-visible:translate-x-1')
    expect(cls).toContain('transition-transform')
    expect(cls).toContain('motion-reduce:transition-none')
  })
})

describe('the time blocks in the landing page pictures', () => {
  it('are light blue, not green', async () => {
    const { ScheduleArt } = await import('../../src/features/landing/productArt')
    const { LIGHT_BLUE_BLOCK } = await import('../../src/features/landing/styles')
    render(<ScheduleArt />)
    const block = screen.getByRole('button', { name: 'Pricing, 9:00' }).querySelector('span')!
    const probe = document.createElement('i')
    probe.style.background = LIGHT_BLUE_BLOCK
    expect(block.style.background).toBe(probe.style.background)
    expect(LIGHT_BLUE_BLOCK).toBe('#7aa7ff')
    // a light blue: the blue is the strongest of the three and the red is well short of it
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(LIGHT_BLUE_BLOCK.slice(i, i + 2), 16))
    expect(b).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(r)
  })
})
