import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { BAR_COLS, BAR_ROWS, PixelBar, litColumns } from '../../src/components/ui/PixelBar'
import { ProjectCards } from '../../src/features/dashboard/ProjectCards'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

afterEach(() => cleanup())

const cellsIn = (d: string | null) => (d?.match(/M/g) ?? []).length

describe('the pixel bar', () => {
  it('has two rows of small squares, not three, and no long bars', () => {
    expect(BAR_ROWS).toBe(2)
    const { container } = render(<PixelBar percent={40} color="#fff" />)
    const svg = container.querySelector('svg[data-pixel-bar]')!
    expect(svg).toHaveAttribute('aria-hidden', 'true') // the percentage is written beside it
    const lit = svg.querySelector('[data-lit-cells]')!.getAttribute('d')
    const dim = svg.querySelector('[data-dim-cells]')!.getAttribute('d')
    expect(cellsIn(lit) + cellsIn(dim)).toBe(BAR_COLS * BAR_ROWS) // every cell is drawn once
    expect(svg.querySelector('rect')).toBeNull() // squares, no rounded segments
  })

  it('lights whole columns for the percentage, the others dimmed', () => {
    const { container } = render(<PixelBar percent={50} color="#14161f" />)
    const lit = container.querySelector('[data-lit-cells]')!
    const dim = container.querySelector('[data-dim-cells]')!
    expect(cellsIn(lit.getAttribute('d'))).toBe((BAR_COLS / 2) * BAR_ROWS)
    expect(lit).toHaveAttribute('fill', '#14161f')
    expect(lit).not.toHaveAttribute('fill-opacity')
    expect(dim).toHaveAttribute('fill', '#14161f')
    expect(Number(dim.getAttribute('fill-opacity'))).toBeLessThan(0.5)
  })

  it('shows nothing lit for an empty list and everything lit only for a finished one', () => {
    expect(litColumns(0)).toBe(0)
    expect(litColumns(-5)).toBe(0)
    expect(litColumns(100)).toBe(BAR_COLS)
    expect(litColumns(250)).toBe(BAR_COLS)
    expect(litColumns(1)).toBe(1) // a little done is still seen
    expect(litColumns(99)).toBe(BAR_COLS - 1) // not finished is not shown as finished
    const empty = render(<PixelBar percent={0} color="#fff" />).container
    expect(empty.querySelector('[data-lit-cells]')).toBeNull()
    cleanup()
    const full = render(<PixelBar percent={100} color="#fff" />).container
    expect(full.querySelector('[data-dim-cells]')).toBeNull()
  })

  it('is what a list card shows for how far along it is', async () => {
    localStorage.clear()
    await backend.auth.register('bar@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('bar@example.com', peekDemoCode('bar@example.com')!, '')
    const data = backend.data(me.id)
    const list = await data.createList('Garden')
    const a = await data.createTask({ list_id: list.id, text: 'One' })
    await data.createTask({ list_id: list.id, text: 'Two' })
    await data.updateTask(a.id, { is_completed: true })
    render(<MemoryRouter><AuthProvider><DataProvider><ProjectCards /></DataProvider></AuthProvider></MemoryRouter>)
    const card = await screen.findByRole('link', { name: 'Garden, 50% done' }, { timeout: 4000 })
    const bar = card.querySelector('svg[data-pixel-bar]')!
    expect(bar).toHaveAttribute('data-lit', String(BAR_COLS / 2))
    expect(card.querySelectorAll('span.h-1').length).toBe(0) // the five thin segments are gone
  })
})
