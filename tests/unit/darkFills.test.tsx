import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { DashboardPage } from '../../src/features/dashboard/DashboardPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

let css = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
})
afterEach(() => cleanup())

describe('the dashboard in the dark theme', () => {
  it('has the page colour #0f1219 in the dark theme', () => {
    expect(css).toMatch(/\.dark \{[^}]*--page: 15 18 25;/) // 15, 18, 25 is #0f1219
  })

  it('fills the calendar block and the Your Tasks panel with that page colour, and leaves the task cards on their own', async () => {
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter><AuthProvider><DataProvider><DashboardPage /></DataProvider></AuthProvider></MemoryRouter>)
    const panel = await screen.findByLabelText('Day panel')
    expect(panel).toHaveClass('dark:bg-page')
    expect(panel).toHaveClass('bg-card') // light theme unchanged
    const calendar = document.querySelector('section[aria-label="Calendar"]')!.parentElement!
    expect(calendar).toHaveClass('dark:bg-page')
    expect(calendar).toHaveClass('bg-card')
  })
})

describe('the dashboard calendar on a desktop', () => {
  it('takes the rest of the column down to the bottom of the screen, day columns and all, instead of stopping short', async () => {
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(<MemoryRouter><AuthProvider><DataProvider><DashboardPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByLabelText('Day panel')
    const section = document.querySelector('section[aria-label="Calendar"]') as HTMLElement
    const wrapper = section.parentElement as HTMLElement
    const column = wrapper.parentElement as HTMLElement
    expect(column).toHaveClass('lg:flex', 'lg:flex-col', 'lg:overflow-y-auto') // the column stacks the lists and the calendar, and still scrolls when they are taller than the screen
    expect(column.firstElementChild).toHaveClass('lg:shrink-0') // the lists keep their height
    for (const part of [wrapper, section, section.querySelector('.overflow-x-auto')!]) expect(part).toHaveClass('lg:flex-1', 'lg:flex-col') // each grows, down to the grid
    const grid = section.querySelector('button[aria-label^="Add an event on"]')!.parentElement as HTMLElement
    expect(grid).toHaveClass('lg:flex-1') // the grid with the day lines grows with them
    expect(grid.style.minHeight).toMatch(/^\d+px$/) // and is never shorter than its events need
    expect(grid.style.height).toBe('')
  })
})
