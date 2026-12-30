import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { AppShell } from '../../src/components/layout/AppShell'
import { SiteHeader } from '../../src/features/landing/SiteChrome'
import { BROWSER_BAR, applyTheme } from '../../src/hooks/useTheme'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import indexHtml from '../../index.html?raw'

vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }) }))

// Read from disk: the test runner hands back an empty string for a stylesheet imported as text (see glow.test.ts).
let css = ''
let config = ''
beforeAll(async () => {
  const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
  const here = (import.meta as unknown as { dirname: string }).dirname
  css = (fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8') as string).replace(/\r\n/g, '\n')
  config = (fs.readFileSync(`${here}/../../tailwind.config.js`, 'utf8') as string).replace(/\r\n/g, '\n')
})

/** A screen this wide counts as a desktop; anything else is a phone or tablet. */
function screenIs(desktop: boolean) {
  window.matchMedia = ((query: string) => ({ media: query, matches: desktop && query.includes('min-width: 1024px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
}

describe('the page tells the phone how to fit', () => {
  it('lets the keyboard shrink the page instead of covering the bottom of it, and keeps the normal scale', () => {
    const viewport = /<meta name="viewport" content="([^"]+)"/.exec(indexHtml)![1]!
    expect(viewport).toContain('width=device-width')
    expect(viewport).toContain('initial-scale=1.0')
    expect(viewport).toContain('interactive-widget=resizes-content')
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/) // people can still pinch to zoom in
  })
  it('has a colour for the browser’s own bar, which follows the theme', () => {
    expect(indexHtml).toContain('<meta name="theme-color" content="#f7f8fb" />')
    expect(BROWSER_BAR).toEqual({ light: '#f7f8fb', dark: '#0f1219' })
    document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="#f7f8fb">')
    const bar = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content')
    applyTheme('dark')
    expect(bar()).toBe('#0f1219')
    applyTheme('light')
    expect(bar()).toBe('#f7f8fb')
    document.querySelector('meta[name="theme-color"]')!.remove()
    expect(() => applyTheme('dark')).not.toThrow() // a page without the tag is fine
    applyTheme('light')
  })
})

describe('the styles for touch screens and short screens', () => {
  it('sets fields up to 16px on a touch screen, so the iPhone does not zoom the page in when one is tapped, and leaves larger ones alone', () => {
    const rule = /@media \(pointer: coarse\) \{\s*([^}]*\})/.exec(css)![1]!
    expect(rule).toContain('font-size: 16px')
    expect(rule).toContain(`input:not([type='checkbox']`)
    expect(rule).toContain('select')
    expect(rule).toContain('textarea')
    for (const small of ['text-[13px]', 'text-[14px]', 'text-[15px]']) expect(rule).toContain(`[class*='${small}']`)
    expect(rule).toContain(`:not([class*='text-['])`) // a field with no size of its own takes the page's 14px
    expect(rule).not.toContain('!important')
  })
  it('does not make people wait for a second tap that would zoom, and ends a long placeholder in …', () => {
    expect(css).toMatch(/html \{[^}]*touch-action: manipulation/)
    expect(css).toMatch(/input, textarea \{ text-overflow: ellipsis; \}/)
  })
  it('measures a full-height page by the screen as it is now, not the one with the browser’s bars away', () => {
    expect(css).toMatch(/\.min-h-app \{ min-height: 100vh; min-height: 100dvh; \}/)
  })
  it('names a phone on its side (short) and a screen with room for a window (roomy)', () => {
    expect(config).toContain(`short: { raw: '(max-height: 500px) and (orientation: landscape)' }`)
    expect(config).toContain(`roomy: { raw: '(min-width: 640px) and (min-height: 501px)' }`)
  })
})

describe('the dashboard on a desktop', () => {
  async function open(path: string) {
    localStorage.clear()
    screenIs(true)
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route index element={<p>home page</p>} /><Route path="*" element={<p>a page</p>} /></Route></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    await screen.findAllByRole('button', { name: 'Your account' }) // the small header is built too (a stylesheet hides it on a desktop), so there are two
  }
  /** The desktop's own top bar: the first header on the page. */
  const topBar = () => document.querySelector('header')!
  afterEach(() => cleanup())

  it('has the same night picture as the phone behind it in the dark theme, with the page see-through over it', async () => {
    await open('/app')
    const wall = screen.getByTestId('wallpaper')
    expect(wall).toHaveClass('fixed', 'inset-0', '-z-10', 'hidden', 'dark:block', 'opacity-30', 'pointer-events-none')
    expect(wall).not.toHaveClass('dark:lg:hidden') // on a desktop it stays
    expect(document.querySelector('main')).toHaveClass('dark:bg-transparent')
    expect(document.querySelector('main')).not.toHaveClass('dark:lg:bg-page')
    expect(wall.nextElementSibling).toHaveClass('dark:bg-transparent')
    expect(wall.nextElementSibling).not.toHaveClass('dark:lg:bg-card')
  })

  it('gives every other page of a desktop the dashboard’s background in the dark theme: the same night picture, with the page see-through over it', async () => {
    for (const path of ['/app/tasks', '/app/schedule', '/app/progress', '/app/settings']) {
      cleanup()
      await open(path)
      const wall = screen.getByTestId('wallpaper')
      expect(wall, path).toHaveClass('fixed', 'inset-0', '-z-10', 'hidden', 'dark:block', 'opacity-30')
      expect(wall, path).not.toHaveClass('dark:lg:hidden') // it stays on a desktop, as on the dashboard
      expect(document.querySelector('main'), path).toHaveClass('dark:bg-transparent')
      expect(document.querySelector('main'), path).not.toHaveClass('dark:lg:bg-page')
      expect(wall.nextElementSibling, path).toHaveClass('dark:bg-transparent')
      expect(wall.nextElementSibling, path).not.toHaveClass('dark:lg:bg-card')
    }
  })

  it('has pure glass for its pull-out sidebar, with no fill of its own whether it is shut or open, with the pixel icons in it', async () => {
    const user = userEvent.setup()
    await open('/app')
    const rail = document.querySelector('aside')!
    expect(rail).toHaveClass('absolute', 'inset-y-0', 'left-0', 'z-30', 'w-14')
    expect(rail).not.toHaveClass('bg-card', 'border-r') // the glass is the surface now
    const glass = rail.firstElementChild as HTMLElement
    expect(glass).toHaveClass('glass', 'glass-side', 'flex', 'h-full', 'flex-col', 'overflow-hidden')
    expect(glass).not.toHaveClass('bg-card/70')
    for (const link of within(rail).getAllByRole('link')) { expect(link.querySelector('svg.pixel-icon')).not.toBeNull(); expect(link).toHaveClass('rail-row') } // pixel icons, in rows the dark theme paints
    expect(css).toMatch(/\.dark \.rail-row, \.dark \.rail-row svg \{ color: #fff; \}/) // white words and white icons in the dark theme
    expect(css).toMatch(/\.dark \.rail-row\[aria-current='page'\],\s*\.dark \.rail-row:hover \{ background-color: rgb\(200 222 255 \/ 0\.2\); color: #fff; \}/) // one light white-blue bar, 80% see-through, for the page and for the pointer
    await user.hover(rail)
    expect(rail).toHaveClass('w-[268px]', 'shadow-float')
    expect(glass.className).not.toMatch(/\bbg-|dark:bg-/) // nothing darkens it while it is open over the page
    await user.unhover(rail)
    expect(glass.className).not.toMatch(/\bbg-|dark:bg-/)
  })

  it('has the phone header’s flat liquid glass for its top bar, with the menus still opening from it', async () => {
    await open('/app')
    const header = topBar()
    expect(header).toHaveClass('relative', 'z-30') // over the page, so the menus that open from it are not under it
    expect(header).not.toHaveClass('bg-card')
    const glass = header.firstElementChild as HTMLElement
    expect(glass).toHaveClass('glass-flat', 'flex', 'h-14', 'items-center', 'justify-between')
    expect(glass).not.toHaveClass('border-b') // the glass has its own line along its lower edge
    expect(within(glass).getByRole('link', { name: 'Taskflo home' })).toBeInTheDocument()
    for (const name of ['Help', 'Your account']) expect(within(glass).getByRole('button', { name })).toBeInTheDocument()
    expect(within(glass).getByRole('button', { name: /^Notifications/ })).toBeInTheDocument()
  })
})

describe('the app’s header on a phone', () => {
  beforeEach(async () => {
    localStorage.clear()
    screenIs(false)
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/app/tasks']}>
        <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route path="tasks" element={<p>a page</p>} /></Route></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
  })
  afterEach(() => cleanup())

  it('has the logo and the profile picture, and no log-out icon', async () => {
    expect(await screen.findByRole('button', { name: 'Your account' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('a page')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Taskflo' })).toBeInTheDocument()
  })
  it('opens the same account card as a desktop from the picture: profile, ORA, theme, time zone and log out', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Your account' }))
    const menu = screen.getByRole('menu', { name: 'Your account' })
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['My profile', 'ORA', 'Return to web', expect.stringMatching(/^TimezoneAuto \(/), 'Log out'])
    expect(within(menu).getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'My profile' })).toHaveAttribute('href', '/app/settings')
    // the time zone list opens under its row inside the card on a phone: beside the card there is no room
    await user.click(within(menu).getByRole('menuitem', { name: /^Timezone/ }))
    expect(within(menu).getByRole('listbox', { name: 'Timezone' }).parentElement).toHaveClass('mx-1', 'sm:absolute')
    expect(within(menu).getByRole('listbox', { name: 'Timezone' }).parentElement).not.toHaveClass('absolute')
    await user.keyboard('{Escape}') // closes the list first
    await user.keyboard('{Escape}') // then the card
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Your account' })).not.toBeInTheDocument())
  })
  it('has the night picture behind the pages on a phone in the dark theme, with the page itself see-through over it', async () => {
    await screen.findByRole('button', { name: 'Your account' })
    const wall = screen.getByTestId('wallpaper')
    expect(wall).toHaveAttribute('aria-hidden', 'true')
    expect(wall).toHaveClass('fixed', 'inset-0', '-z-10', 'hidden', 'dark:block') // only in the dark theme, at every size
    expect(wall).not.toHaveClass('dark:lg:hidden')
    expect(wall.style.backgroundImage).toMatch(/^url\(.*night.*\)$/)
    expect(wall).toHaveClass('pointer-events-none')
    expect(wall).toHaveClass('opacity-30') // 70% see-through: the picture only tints the page
    expect(document.querySelector('main')).toHaveClass('dark:bg-transparent') // so it shows through, on a desktop too
    expect(document.querySelector('main')).not.toHaveClass('dark:lg:bg-page')
    expect(wall.nextElementSibling).toHaveClass('dark:bg-transparent')
    expect(wall.nextElementSibling).not.toHaveClass('dark:lg:bg-card')
  })
  it('is made of the same glass as the tab bar, held flat to the top of the page and its full width, not floating', async () => {
    await screen.findByRole('button', { name: 'Your account' })
    const header = screen.getByRole('button', { name: 'Your account' }).closest('header')!
    expect(header).toHaveClass('sticky', 'top-0') // it stays at the top while the page scrolls under it
    const glass = header.firstElementChild as HTMLElement
    expect(glass).toHaveClass('glass', 'glass-flat')
    expect(glass).not.toHaveClass('rounded-full', 'pointer-events-auto')
    expect(header.className).not.toMatch(/\b(mx-|px-|bottom-|rounded)/) // no margin round it, and it is not lifted off the edge
    expect(within(glass).getByRole('button', { name: 'Your account' })).toBeInTheDocument()
  })
  it('gives the bars less height on a phone held on its side, and keeps the tab bar to four tabs', async () => {
    await screen.findByRole('button', { name: 'Your account' })
    const header = screen.getByRole('button', { name: 'Your account' }).closest('header')!
    expect(header).toHaveClass('short:static')
    expect(header.firstElementChild).toHaveClass('short:h-12')
    const tabs = screen.getAllByRole('navigation', { name: 'Main' }).at(-1)!
    const links = tabs.querySelectorAll('a')
    expect(links).toHaveLength(4)
    for (const a of Array.from(links)) expect(a).toHaveClass('short:h-8') // lower still on its side: 32px of icon row and 4px of padding each side make the 40px the bar was
    expect(document.querySelector('main')).toHaveClass('short:pb-20')
  })
})

describe('the floating search on a phone', () => {
  async function openAt(path: string) {
    localStorage.clear()
    screenIs(false)
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route index element={<p>the dashboard</p>} /><Route path="tasks" element={<p>a page</p>} /></Route></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('button', { name: 'Your account' })
  }
  afterEach(() => cleanup())

  it('is on the dashboard, under the small header and not inside it, so it scrolls up with the page while the header stays', async () => {
    await openAt('/app')
    const search = await screen.findByRole('textbox', { name: 'Search tasks and lists' })
    const header = screen.getByRole('button', { name: 'Your account' }).closest('header')!
    expect(header).toHaveClass('sticky', 'top-0') // the header is the part that stays put
    expect(header).not.toContainElement(search)
    expect(header).not.toContainElement(screen.getByRole('button', { name: 'Help' }))
    expect(search.closest('[class*="sticky"]')).toBeNull() // and nothing around the search sticks
    expect(header.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('sits in a page that is not a scroll box on a phone, so the small header really stays at the top while the page scrolls', async () => {
    await openAt('/app')
    const header = screen.getByRole('button', { name: 'Your account' }).closest('header')!
    for (let el = header.parentElement; el && el !== document.body; el = el.parentElement) {
      expect(el.className).not.toMatch(/(^|\s)overflow-(hidden|auto|scroll)(\s|$)/) // an ancestor like that would stop it sticking (only from lg up is the shell a fixed-height box)
    }
  })

  it('is only on the dashboard: the other pages have no search or Help row on a phone', async () => {
    await openAt('/app/tasks')
    await waitFor(() => expect(screen.getByText('a page')).toBeInTheDocument())
    expect(screen.queryByRole('textbox', { name: 'Search tasks and lists' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Help' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Notifications/ })).toBeInTheDocument() // the bell stays in the header on every page
  })
})

describe('the tab bar on a phone while a page is scrolled', () => {
  async function openAt(path: string) {
    localStorage.clear()
    screenIs(false)
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider><DataProvider><Routes><Route path="/app" element={<AppShell />}><Route index element={<p>the dashboard</p>} /><Route path="tasks" element={<p>a page</p>} /></Route></Routes></DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('button', { name: 'Your account' })
  }
  const tabs = () => screen.getAllByRole('navigation', { name: 'Main' }).at(-1)!
  const scrollTo = (y: number) => { Object.defineProperty(window, 'scrollY', { configurable: true, value: y }); act(() => { window.dispatchEvent(new Event('scroll')) }) }
  afterEach(() => { cleanup(); Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 }) })

  it('slides down out of the way while the page is being scrolled, and comes back when it has stopped', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    expect(tabs()).not.toHaveClass('translate-y-full')
    expect(tabs()).toHaveClass('transition-transform') // it slides, it does not jump
    scrollTo(120)
    expect(tabs()).toHaveClass('translate-y-full')
    scrollTo(260) // still scrolling: it stays away
    expect(tabs()).toHaveClass('translate-y-full')
    await waitFor(() => expect(tabs()).not.toHaveClass('translate-y-full'), { timeout: 2000 }) // stopped: back where it was
  })

  it('floats as a pane of glass above the foot of the screen, and the space round it does not catch touches', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    const pane = tabs().firstElementChild as HTMLElement
    expect(tabs()).toHaveClass('pointer-events-none') // the gap round the pane belongs to the page behind it
    expect(pane).toHaveClass('glass', 'pointer-events-auto', 'rounded-full') // a pill
    expect(pane).not.toHaveClass('glass-panel') // the same glass as the sidebar in both themes: no firmer dark tint, no less glass
    expect(pane).toHaveClass('mx-auto', 'w-[calc(100%/1.584)]') // 1.2, then 1.1, then 1.2 times narrower than the screen (1.584), in the middle: the icons are that much closer
    expect(pane.className).not.toMatch(/dark:rounded/) // and its curves do not change with the theme
    expect([...pane.querySelectorAll('a')].map((a) => a.getAttribute('aria-label'))).toEqual(['Home', 'Tasks', 'Schedule', 'Progress']) // the names are for screen readers only
    expect([...pane.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['', '', '', '']) // no words under the icons
    for (const a of pane.querySelectorAll('a')) expect(a).toHaveClass('h-[36.7px]') // 36.7px of icon row and 5px of padding above and below it make the 46.7px the bar was (1.2 times lower than the 56px before that)
    expect(pane).toHaveClass('p-[var(--gap)]', '[--gap:5px]') // the same gap all the way round, which the sliding container keeps to
  })

  it('has one round container, behind the icon of the page you are on, white in the dark theme and the brand blue in the light one, both 90% see-through', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    const pane = tabs().firstElementChild as HTMLElement
    const things = pane.querySelectorAll('[data-tab-thumb]')
    expect(things).toHaveLength(1) // one for the whole bar, not one for each icon
    const thumb = things[0] as HTMLElement
    expect(thumb).toHaveAttribute('data-tab-thumb', '0') // on Home
    expect(thumb).toHaveClass('rounded-full', 'bg-[rgb(var(--accent)/0.1)]') // the brand blue at 10%: 90% see-through
    expect(thumb).toHaveClass('dark:bg-[rgb(255_255_255/0.1)]') // white at 10%: 90% see-through
    expect(thumb).toHaveClass('z-0') // behind the icons
    for (const a of pane.querySelectorAll('a')) expect(a).toHaveClass('relative', 'z-10') // which are above it
    expect(pane.firstElementChild).toBe(thumb)
  })

  it('slides the container to the icon that is chosen, and keeps it where it was on a page the bar does not have', async () => {
    const user = userEvent.setup()
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    const pane = tabs().firstElementChild as HTMLElement
    const thumb = () => pane.querySelector('[data-tab-thumb]') as HTMLElement
    expect(thumb()).toHaveAttribute('data-tab-thumb', '0')
    await user.click(within(pane).getByRole('link', { name: 'Tasks' }))
    await waitFor(() => expect(thumb()).toHaveAttribute('data-tab-thumb', '1'))
    expect(thumb()).toHaveAttribute('data-way', 'right')
    expect(thumb()).toHaveAttribute('data-shown')
    await user.click(within(pane).getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(thumb()).toHaveAttribute('data-tab-thumb', '0'))
    expect(thumb()).toHaveAttribute('data-way', 'left')
  })

  it('has white icons in the dark theme, except the page you are on, which keeps the accent colour', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    const links = [...(tabs().firstElementChild as HTMLElement).querySelectorAll('a')]
    const icon = (name: string) => links.find((a) => a.getAttribute('aria-label') === name)!.querySelector('svg')!
    expect(links.find((a) => a.getAttribute('aria-label') === 'Home')).toHaveClass('text-accent')
    expect(icon('Home')).not.toHaveClass('dark:text-white')
    for (const name of ['Tasks', 'Schedule', 'Progress']) expect(icon(name)).toHaveClass('dark:text-white')
  })

  it('stays away for as long as the scrolling goes on', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    for (let y = 100; y <= 1000; y += 100) {
      scrollTo(y)
      await new Promise((r) => setTimeout(r, 60)) // less than the time it waits for the scrolling to stop
      expect(tabs()).toHaveClass('translate-y-full')
    }
  })

  it('does not move for a shift of a pixel or two (the page bouncing at its end)', async () => {
    await openAt('/app')
    await waitFor(() => expect(screen.getByText('the dashboard')).toBeInTheDocument())
    scrollTo(1)
    expect(tabs()).not.toHaveClass('translate-y-full')
  })

  it('does the same on every other page, not only the dashboard', async () => {
    await openAt('/app/tasks')
    await waitFor(() => expect(screen.getByText('a page')).toBeInTheDocument())
    expect(tabs()).not.toHaveClass('translate-y-full')
    scrollTo(300)
    expect(tabs()).toHaveClass('translate-y-full')
    await waitFor(() => expect(tabs()).not.toHaveClass('translate-y-full'), { timeout: 2000 }) // and returns when the scrolling has stopped
  })
})

describe('the header of the public pages on the narrowest screens', () => {
  afterEach(() => cleanup())
  it('keeps its words on one line, and drops the Log in link below 340px, where the page has its own Log in button', async () => {
    localStorage.clear()
    await backend.auth.logout().catch(() => {})
    screenIs(false)
    render(<MemoryRouter><AuthProvider><SiteHeader /></AuthProvider></MemoryRouter>)
    const login = await screen.findByRole('link', { name: 'Log in' })
    expect(login).toHaveClass('hidden', 'xs:inline')
    expect(screen.getByRole('link', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Account' })).toHaveClass('whitespace-nowrap', 'gap-2', 'min-[360px]:gap-4')
  })
  it('is the same flat glass as the phone top bar in the app: full width, held to the top, with no solid page colour or border of its own', async () => {
    screenIs(false)
    render(<MemoryRouter><AuthProvider><SiteHeader /></AuthProvider></MemoryRouter>)
    await screen.findByRole('link', { name: 'Create account' })
    const header = screen.getByRole('banner')
    expect(header).toHaveClass('sticky', 'top-0')
    expect(header).not.toHaveClass('bg-page/90', 'border-b', 'backdrop-blur-md')
    expect(header.firstElementChild).toHaveClass('glass', 'glass-flat') // the glass is the bar itself
    expect(header.firstElementChild).toContainElement(screen.getByRole('link', { name: 'Taskflo home' }))
  })
})
