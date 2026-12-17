import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeList } from '../../src/components/ui/ThemeList'
import { ThemeToggle } from '../../src/components/ui/ThemeToggle'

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
const choice = () => screen.getAllByRole('radio').map((r) => `${r.textContent}:${r.getAttribute('aria-checked')}`).join(' ')

describe('theme choice in settings', () => {
  it('lists System, Dark and Light under a Theme heading, with the one in use marked', async () => {
    const user = userEvent.setup()
    render(<ThemeList />)
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['System', 'Dark', 'Light'])
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(choice()).toBe('System:false Dark:false Light:true')
  })

  it('switches the whole app and remembers the choice', async () => {
    const user = userEvent.setup()
    render(<ThemeList />)
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(isDark()).toBe(true)
    expect(localStorage.getItem('taskflow.theme')).toBe('dark')
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(isDark()).toBe(false)
    expect(localStorage.getItem('taskflow.theme')).toBe('light')
  })

  it('System follows the computer, live, until something else is picked', async () => {
    const user = userEvent.setup()
    computerIsDark = true
    render(<ThemeList />)
    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(isDark()).toBe(true)
    expect(localStorage.getItem('taskflow.theme')).toBe('system')
    computerChanges(false)
    expect(isDark()).toBe(false)
    computerChanges(true)
    expect(isDark()).toBe(true)
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    computerChanges(false)
    computerChanges(true)
    expect(isDark()).toBe(false) // Light means light, whatever the computer does
  })

  it('moves between the three with the arrow keys and has a single tab stop', async () => {
    const user = userEvent.setup()
    render(<ThemeList />)
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    await user.keyboard('{ArrowDown}')
    expect(choice()).toBe('System:false Dark:false Light:true')
    await user.keyboard('{ArrowDown}')
    expect(choice()).toBe('System:true Dark:false Light:false') // wraps round
    await user.keyboard('{ArrowUp}')
    expect(choice()).toBe('System:false Dark:false Light:true')
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toHaveLength(1)
  })

  it('keeps the sidebar switch in step, including while System is chosen', async () => {
    const user = userEvent.setup()
    render(<><ThemeList /><ThemeToggle /></>)
    const sidebar = (name: string) => screen.getByRole('button', { name })
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(sidebar('Dark')).toHaveAttribute('aria-pressed', 'true')
    expect(sidebar('Light')).toHaveAttribute('aria-pressed', 'false')
    computerIsDark = false
    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(sidebar('Light')).toHaveAttribute('aria-pressed', 'true') // shows what is on screen
    computerChanges(true)
    expect(sidebar('Dark')).toHaveAttribute('aria-pressed', 'true')
    await user.click(sidebar('Light')) // pressing it picks Light outright
    expect(choice()).toBe('System:false Dark:false Light:true')
    expect(isDark()).toBe(false)
  })
})
