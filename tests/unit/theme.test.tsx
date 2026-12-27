import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '../../src/components/ui/ThemeToggle'
import { useTheme } from '../../src/hooks/useTheme'

// A computer whose light or dark setting the test can flip, telling anything that is listening.
let computerIsDark = false
const watchers = new Set<() => void>()
const computerChanges = (dark: boolean) => act(() => { computerIsDark = dark; watchers.forEach((w) => w()) })

beforeEach(() => {
  computerIsDark = false
  document.documentElement.classList.remove('dark')
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() { return computerIsDark },
    addEventListener: (_: string, cb: () => void) => watchers.add(cb),
    removeEventListener: (_: string, cb: () => void) => watchers.delete(cb),
  })) as unknown as typeof window.matchMedia
})
afterEach(() => cleanup())

const isDark = () => document.documentElement.classList.contains('dark')

describe('the Dark and Light switch in the sidebar', () => {
  it('offers Dark and Light, with what is on screen marked', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Light' }))
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the picked one on a brand-blue pill in the dark theme (and on the card in the light one)', () => {
    render(<ThemeToggle />)
    const on = screen.getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'true')!
    expect(on).toHaveClass('bg-card', 'dark:bg-accent', 'dark:text-white')
    const off = screen.getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'false')!
    expect(off).not.toHaveClass('dark:bg-accent')
  })

  it('switches the whole app and remembers the choice', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: 'Dark' }))
    expect(isDark()).toBe(true)
    expect(localStorage.getItem('taskflow.theme')).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Light' }))
    expect(isDark()).toBe(false)
    expect(localStorage.getItem('taskflow.theme')).toBe('light')
  })
})

describe('the theme itself', () => {
  it('can follow the computer, live, until something else is picked', () => {
    computerIsDark = true
    const { result } = renderHook(() => useTheme())
    act(() => result.current.setTheme('system'))
    expect(isDark()).toBe(true)
    expect(localStorage.getItem('taskflow.theme')).toBe('system')
    computerChanges(false)
    expect(isDark()).toBe(false)
    computerChanges(true)
    expect(isDark()).toBe(true)
    act(() => result.current.setTheme('light'))
    computerChanges(false)
    computerChanges(true)
    expect(isDark()).toBe(false) // Light means light, whatever the computer does
  })

  it('keeps the sidebar switch showing what is on screen, including while the computer decides', async () => {
    const user = userEvent.setup()
    const { result } = renderHook(() => useTheme())
    render(<ThemeToggle />)
    computerIsDark = false
    act(() => result.current.setTheme('system'))
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
    computerChanges(true)
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Light' })) // pressing it picks Light outright
    expect(isDark()).toBe(false)
    expect(result.current.theme).toBe('light')
  })
})
