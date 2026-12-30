import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { PublicOnlyRoute } from '../../src/app/ProtectedRoute'
import { glyphOf, glyphPath } from '../../src/components/ui/PixelIcons'
import { LandingPage } from '../../src/features/landing/LandingPage'
import { LoginPage } from '../../src/features/auth/LoginPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/** The public landing page, signed out, or (with `signedIn`) for the demo person. */
async function show({ signedIn = false } = {}) {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  if (signedIn) await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(<MemoryRouter><AuthProvider><DataProvider><LandingPage /></DataProvider></AuthProvider></MemoryRouter>)
  await screen.findByRole('heading', { level: 1 })
}

afterEach(cleanup)

describe('landing page, footer layout', () => {
  it('puts the two link groups side by side on a phone (Product, Company) and in a row from the large width', async () => {
    await show()
    const foot = screen.getByRole('contentinfo')
    const grid = foot.querySelector('.grid') as HTMLElement // the outer grid comes first in the document
    expect(grid.className).toMatch(/\bgrid-cols-2\b/)
    expect(grid.className).toMatch(/\blg:grid-cols-\[2fr_1fr_1fr_1fr\]/)
    const place = (name: string) => within(foot).getByRole('navigation', { name }).className
    expect(place('Product')).toMatch(/\bcol-start-1\b.*\brow-start-2\b|\brow-start-2\b.*\bcol-start-1\b/)
    expect(place('Company')).toMatch(/\bcol-start-2\b/)
    expect(place('Company')).not.toMatch(/\brow-span-2\b/)
    for (const name of ['Product', 'Company']) expect(place(name)).toMatch(/\blg:col-auto\b/) // back in a row from the large width
    // no Account group, signed in or not: the way in is the bar at the top
    expect(within(foot).getAllByRole('navigation').map((n) => n.getAttribute('aria-label'))).toEqual(['Product', 'Company'])
    expect(within(foot).queryByText('Account')).not.toBeInTheDocument()
    expect(within(foot).queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
    expect(within(foot).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  })
})

describe('landing page, footer in the brand blue', () => {
  it('is a solid block of the brand blue under a ragged edge of squares, with white words, and the edge is decoration only', async () => {
    await show()
    const foot = screen.getByRole('contentinfo')
    expect(foot).not.toHaveClass('border-t') // the line that was along its top is gone: the edge is the top now
    const edge = foot.querySelector('svg[data-edge="footer"]') as SVGElement
    expect(edge).toHaveAttribute('aria-hidden', 'true')
    expect(edge).toHaveClass('w-full', 'fill-[#2c64f2]', '-mb-px') // as wide as the page, the footer's blue, one pixel over the block so no line shows between
    expect(edge.querySelectorAll('rect').length).toBeGreaterThan(40)
    const block = foot.querySelector('div.bg-\\[\\#2c64f2\\]') as HTMLElement
    expect(block).toBeTruthy()
    expect(block).toHaveClass('text-white')
    expect(edge.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // the edge sits on top of the block
    expect(block.contains(foot.querySelector('.grid'))).toBe(true)
    for (const name of ['Dashboard', 'About us', 'Security Policy']) expect(within(foot).getByRole('link', { name })).toHaveClass('text-white')
    // The logo is plain white on the blue, and still named for a screen reader.
    const logo = within(foot).getByRole('img', { name: 'Taskflo' })
    expect(logo.querySelector('img')).toHaveClass('brightness-0', 'invert')
  })

  it('has the arrow back to the top at the middle of the top of its blue block, hidden until the foot of the page is reached', async () => {
    await show()
    const foot = screen.getByRole('contentinfo')
    const block = foot.querySelector('div.bg-\\[\\#2c64f2\\]') as HTMLElement
    expect(block).toHaveClass('relative') // the arrow is placed against this block
    const arrow = block.querySelector('button[aria-label="Back to top"]') as HTMLElement
    expect(arrow).toBeTruthy()
    expect(block.firstElementChild).toBe(arrow)
    expect(arrow).toHaveClass('absolute', 'left-1/2', 'top-[10.91px]')
    expect(arrow).toHaveAttribute('aria-hidden', 'true') // nothing has been scrolled in the test: it is not showing
    expect(arrow).not.toHaveAttribute('data-shown')
  })
})

describe('landing page, introduction', () => {
  it('is justified, like the text on the About page', async () => {
    await show()
    const intro = screen.getByText(/Taskflo is a notebook for your lists, tasks and schedule\. Tell/)
    expect(intro.tagName).toBe('P')
    expect(intro.className).toMatch(/\btext-justify\b/)
  })

  it('is centred, headline, sentence and buttons, with the quote marks hung outside the words so that they take no room in the line', async () => {
    await show()
    const h1 = screen.getByRole('heading', { level: 1 })
    const hero = h1.closest('section')!
    expect(hero).toHaveClass('flex', 'flex-col', 'items-center', 'text-center')
    const intro = screen.getByText(/Taskflo is a notebook for your lists, tasks and schedule\. Tell/)
    expect(intro.className).toContain('[text-align-last:center]') // justified, and the last line is in the middle, like the lines above it
    const buttons = screen.getAllByRole('link', { name: 'Create your account' })[0]!.parentElement!
    expect(buttons).toHaveClass('justify-center')
    const [open, close] = [...h1.querySelectorAll('span[aria-hidden="true"]')] as HTMLElement[]
    expect(open).toHaveClass('inline-flex', 'w-0', 'justify-end') // as wide as nothing, and ending where the first word starts
    expect(close).toHaveClass('inline-block', 'w-0', 'whitespace-nowrap') // as wide as nothing, and starting where the last word ends
    expect(h1).not.toHaveClass('pl-[0.73em]') // no indent to make room for the quote any more: the words are in the middle
  })

  it('puts the menus in the middle of the bar from the large width, with the logo at one end and Log in and Create account at the other', async () => {
    await show()
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('navigation', { name: 'Main' })).toHaveClass('lg:absolute', 'lg:left-1/2', 'lg:-translate-x-1/2', 'lg:ml-0')
    expect(header.getByRole('navigation', { name: 'Account' })).toHaveClass('ml-auto')
    expect(header.getByRole('link', { name: 'Log in' })).toHaveClass('xs:inline')
    expect(header.getByRole('link', { name: 'Create account' })).toBeInTheDocument()
  })

  it('has the three cards under the buttons in a row of equal width, the assistant in the middle', async () => {
    await show()
    const cards = ['Lists that stay put', 'An assistant that just does it', 'Only yours'].map((name) => screen.getByRole('heading', { name }).closest('article')!)
    const row = cards[0]!.parentElement!
    expect(row).toHaveClass('lg:grid-cols-3')
    expect([...row.children]).toEqual(cards) // left, middle, right
  })

  it('has the first screen as a container of its own, from under the bar to the foot of the screen: the headline, the sentence and the buttons straight under it, over a faint grid of dots and between two pixel pictures; the cards start below it', async () => {
    await show()
    const h1 = screen.getByRole('heading', { level: 1 })
    const first = h1.closest('section')!
    expect(first).toHaveClass('sm:min-h-[calc(100dvh-3rem)]', 'flex', 'flex-col', 'items-center', 'justify-center') // 3rem is the bar; the content is in the middle of what is left
    expect(first).toHaveClass('min-h-[calc(100dvh_-_3rem_-_max(0px,(100dvh_-_329px)/7))]') // on a phone the screen is shorter by a little, so the space under the buttons is 1.3 times smaller
    expect(first).toHaveClass('relative', 'isolate', 'overflow-hidden') // the pictures sit behind the words and are cut at the edges of the screen
    expect(first).toHaveClass('pt-8', 'sm:pb-16', 'mb-16') // 64px under the buttons from a tablet up, and the cards start 64px below the foot of the screen
    expect(first).toHaveClass('pb-[calc(4rem_+_max(0px,(100dvh_-_418px)/4)_-_max(0px,(100dvh_-_329px)/7))]') // on a phone the words sit higher (the space above them is about 1.2 and then 1.1 times smaller) and the screen is shorter by what it gave up under them
    const intro = screen.getByText(/Taskflo is a notebook for your lists/)
    const buttons = screen.getAllByRole('link', { name: 'Create your account' })[0]!
    for (const inside of [h1, intro, buttons]) expect(first.contains(inside)).toBe(true)
    // Order: the headline, the sentence, the buttons (straight under the sentence, as in the reference), then the cards.
    const after = (x: Element, y: Element) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
    const firstCard = screen.getByRole('heading', { name: 'Lists that stay put' })
    expect(after(h1, intro)).toBe(true)
    expect(after(intro, buttons)).toBe(true)
    expect(intro.nextElementSibling!.contains(buttons)).toBe(true)
    expect(after(buttons, firstCard)).toBe(true)
    expect(first.contains(firstCard)).toBe(false)
    expect(first.nextElementSibling!.contains(firstCard)).toBe(true) // the next block is the row of cards
    expect(first.parentElement!.tagName).toBe('MAIN')
  })

  it('has no hands any more: no picture of them, no animation of them', async () => {
    await show()
    expect(document.querySelector('[data-hand]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).closest('section')!.querySelector('img')).toBeNull()
    const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
    const here = (import.meta as unknown as { dirname: string }).dirname
    expect(fs.existsSync(`${here}/../../src/assets/hands.webp`)).toBe(false)
    expect(fs.readFileSync(`${here}/../../src/styles/index.css`, 'utf8')).not.toMatch(/hand-left|hand-right|hands-glow/)
  })

  it('puts a faint live grid of dots (the wave, in the page’s own ink, the same as on every other page) behind the whole page, the first screen and every section under it, and a pixel picture in each bottom corner of the first screen, all hidden from a screen reader and behind the words', async () => {
    await show()
    const first = screen.getByRole('heading', { level: 1 }).closest('section')!
    const grids = document.querySelectorAll('canvas[data-dotwave]')
    expect(grids).toHaveLength(1)
    const grid = grids[0] as HTMLElement
    expect(grid).toHaveAttribute('aria-hidden', 'true')
    expect(grid).toHaveClass('fixed', 'inset-0', '-z-10', 'pointer-events-none') // the whole window, not the first screen only
    expect(grid).not.toHaveAttribute('data-contained')
    expect(first.contains(grid)).toBe(false)
    // It is the first thing in the page's own wrapper, which is isolated so that the dots sit above the page colour and below everything else.
    expect(grid.parentElement).toHaveClass('isolate', 'bg-page')
    expect(grid.parentElement!.contains(first)).toBe(true)
    const left = first.querySelector('svg[data-corner="left"]') as SVGElement
    const right = first.querySelector('svg[data-corner="right"]') as SVGElement
    for (const art of [left, right]) {
      expect(art).toHaveAttribute('aria-hidden', 'true')
      expect(art.getAttribute('class')).toMatch(/absolute bottom-0 -z-10/)
    }
    expect(left.getAttribute('class')).toMatch(/\bleft-0\b/)
    expect(right.getAttribute('class')).toMatch(/\bright-0\b/)
    for (const art of [left, right]) { // squares on both sides, in the same style
      expect(art.querySelector('rect')).toBeTruthy()
      expect(art.querySelector('circle')).toBeNull()
    }
  })

  it('has the headline 1.1 times bigger from the large width (48 to 52.8px), the slash and the quote marks with it, and the sizes below that as they were', async () => {
    await show()
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1).toHaveClass('text-[36px]', 'sm:text-[42px]', 'lg:text-[52.8px]')
    expect(48 * 1.1).toBeCloseTo(52.8, 5)
    expect(h1.className).not.toMatch(/lg:text-\[(48|63\.36)px\]/) // not the 48 it was, and the further 1.2 times was undone
  })

  it('names the Fold cover width (xs, 340px), because min-[340px]: makes nothing here', async () => {
    const fs = await import(/* @vite-ignore */ 'node:' + 'fs')
    const here = (import.meta as unknown as { dirname: string }).dirname
    const config = (fs.readFileSync(`${here}/../../tailwind.config.js`, 'utf8') as string)
    expect(config).toMatch(/xs: '340px'/)
  })

  it('is the same size on a phone as on the web: 14.67px (16px over 1.2 times 1.1) in a 25.67rem column, and short enough for a few lines (130 characters or fewer)', async () => {
    await show()
    const intro = screen.getByText(/Taskflo is a notebook for your lists, tasks and schedule\. Tell/)
    expect(intro).toHaveClass('text-[14.67px]', 'leading-[22px]', 'max-w-[25.67rem]') // one size at every width: the line height with it (24px over 1.2 times 1.1 is 22px)
    expect(intro.className).not.toMatch(/(^|\s)(sm:|md:|lg:|xl:|xs:)?text-\[16px\]|leading-6|lg:text-|lg:leading|lg:max-w/) // no bigger size on a phone or a tablet, and nothing left to change at the large width
    expect(28 / 1.2 * 1.1).toBeCloseTo(25.67, 2)
    expect(16 / 1.2 * 1.1).toBeCloseTo(14.67, 2)
    expect(24 / 1.2 * 1.1).toBe(22)
    expect((intro.textContent ?? '').replace(/\s+/g, ' ').trim().length).toBeLessThanOrEqual(130) // two short lines at 28rem
    expect(intro).not.toHaveTextContent('in plain words')
    expect(intro).not.toHaveTextContent(/undo|30 seconds/) // the way back is told further down, not under the headline
    expect(intro).toHaveTextContent(/it adds the tasks and time blocks/)
  })
})

describe('landing page, signed in', () => {
  it('offers the dashboard and the account in the corner, instead of Log in and Create account', async () => {
    await show({ signedIn: true })
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/app')
    expect(header.getByRole('button', { name: 'Your account' })).toBeInTheDocument()
    expect(header.queryByRole('link', { name: 'Your profile and settings' })).not.toBeInTheDocument() // the picture is not a link straight to the profile
    expect(header.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(header.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })

  it('opens the account menu when the picture is clicked, without the profile and ORA rows, instead of going to the profile', async () => {
    const user = userEvent.setup()
    await show({ signedIn: true })
    const header = within(screen.getByRole('banner'))
    await user.click(header.getByRole('button', { name: 'Your account' }))
    const menu = within(await screen.findByRole('menu', { name: 'Your account' }))
    expect(menu.queryByRole('menuitem', { name: 'My profile' })).not.toBeInTheDocument() // not offered on this page
    expect(menu.queryByRole('menuitem', { name: 'ORA' })).not.toBeInTheDocument()
    expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
    expect(menu.getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('logging out here keeps the person on the landing page, now in its signed-out form, and does not send them to the log-in page', async () => {
    const user = userEvent.setup()
    localStorage.clear()
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<p>The log-in page</p>} />
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { level: 1 })
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Your account' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    const header = within(screen.getByRole('banner'))
    expect(await header.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(header.getByRole('link', { name: 'Create account' })).toBeInTheDocument()
    expect(header.queryByRole('button', { name: 'Your account' })).not.toBeInTheDocument()
    expect(screen.queryByText('The log-in page')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Write/Say it.')
    expect(await backend.auth.getUser()).toBeNull()
  })

  it('has one way into the app up front, and no invitation to sign up', async () => {
    await show({ signedIn: true })
    expect(screen.getAllByRole('link', { name: 'Get Started' })).toHaveLength(1)
    const start = screen.getByRole('link', { name: 'Get Started' })
    expect(start).toHaveAttribute('href', '/app')
    const arrow = start.querySelector('svg.cta-arrow')! // a dotted arrow after the words, hidden from screen readers, which the style sheet moves on hover
    expect(arrow).not.toBeNull()
    expect(arrow).toHaveAttribute('aria-hidden', 'true')
    expect(arrow).toHaveClass('dot-icon')
    expect(start).toHaveClass('cta-arrow-link', 'gap-2')
    expect(screen.queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ask Taskflo AI (ORA)' })).getByRole('link', { name: 'Open your dashboard' })).toHaveAttribute('href', '/app')
    // the foot has no Account group: only Product and Company
    const foot = within(screen.getByRole('contentinfo'))
    expect(foot.getAllByRole('navigation').map((n) => n.getAttribute('aria-label'))).toEqual(['Product', 'Company'])
    expect(foot.queryByText('Account')).not.toBeInTheDocument()
    expect(foot.queryByRole('link', { name: 'Profile and settings' })).not.toBeInTheDocument()
    expect(foot.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })
})

describe('where signing in leads', () => {
  function flow(start: string, state?: { from: string }) {
    localStorage.clear()
    render(
      <MemoryRouter initialEntries={[{ pathname: start, state }]}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<p>The home page</p>} />
            <Route path="/app/tasks" element={<p>Inside the tasks page</p>} />
            <Route element={<PublicOnlyRoute />}><Route path="/login" element={<LoginPage />} /></Route>
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
  }
  const logIn = async () => {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), DEMO_EMAIL)
    await user.type(screen.getByLabelText('Password'), DEMO_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
  }

  it('is the home page, not the dashboard', async () => {
    flow('/login')
    await logIn()
    expect(await screen.findByText('The home page')).toBeInTheDocument()
  })

  it('is the page the person asked for, when they were sent to log in from it', async () => {
    flow('/login', { from: '/app/tasks' })
    await logIn()
    expect(await screen.findByText('Inside the tasks page')).toBeInTheDocument()
  })

  it('is the home page too for someone who is already signed in and opens the log-in page', async () => {
    await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider><DataProvider>
          <Routes>
            <Route path="/" element={<p>The home page</p>} />
            <Route element={<PublicOnlyRoute />}><Route path="/login" element={<LoginPage />} /></Route>
          </Routes>
        </DataProvider></AuthProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('The home page')).toBeInTheDocument()
  })
})

describe('landing page', () => {
  it('says what it is, and offers the two ways in', async () => {
    await show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Write/Say it. Let ORA sort the day.')
    expect(screen.getAllByRole('link', { name: 'Create your account' })[0]).toHaveAttribute('href', '/register')
    expect(screen.getAllByRole('link', { name: 'Log in' }).every((a) => a.getAttribute('href') === '/login')).toBe(true)
  })

  it('puts the headline in heavy quote marks that screen readers skip', async () => {
    await show()
    const h1 = screen.getByRole('heading', { level: 1 })
    const marks = Array.from(h1.querySelectorAll('span[aria-hidden="true"]'))
    expect(marks.map((m) => m.textContent)).toEqual(['“', '”'])
    expect(h1.textContent?.startsWith('“')).toBe(true)
    expect(h1.textContent?.endsWith('”')).toBe(true)
    expect(marks.every((m) => m.firstElementChild!.className.includes('font-extrabold') && m.firstElementChild!.className.includes('sm:text-[1.4em]'))).toBe(true)
    expect(screen.getByRole('heading', { level: 1, name: 'Write / Say it. Let ORA sort the day.' })).toBeInTheDocument()
  })

  it('has all its sections: what is in it, the Ask ORA tabs, and the cards about staying in control', async () => {
    await show()
    for (const name of ['What is in it', 'Ask Taskflo AI (ORA)', 'You stay in control']) expect(screen.getByRole('region', { name })).toBeInTheDocument()
    const row = within(screen.getByRole('region', { name: 'What is in it' }))
    for (const title of ['My Tasks', 'My Schedule', 'Reminders', 'Productivity']) expect(row.getByRole('heading', { name: title })).toBeInTheDocument()
    const control = within(screen.getByRole('region', { name: 'You stay in control' }))
    for (const title of ['Sign in your way', 'You can take it back']) {
      expect(control.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    expect(control.queryByRole('heading', { name: 'Say ORA' })).toBeNull() // the card about saying its name is gone
    expect(control.queryByText(/Call it by name once you turn that on/)).toBeNull()
    expect(control.getAllByRole('article')).toHaveLength(2) // two cards side by side, nothing under them
    expect(control.queryByRole('heading', { name: 'Your conversations' })).toBeNull() // those two cards described controls the assistant no longer has
    expect(control.queryByRole('heading', { name: 'Your data' })).toBeNull()
    expect(control.getAllByText('Done')).toHaveLength(3) // three changes, each already made
    expect(control.getByText(/Say “undo” within 30 seconds/)).toBeInTheDocument()
    expect(control.queryByText(/approve/i)).not.toBeInTheDocument()
    expect(control.queryByText(/Level \d/)).not.toBeInTheDocument()
    expect(control.queryByRole('link', { name: 'Terms of Service' })).not.toBeInTheDocument() // no link beside the heading: the Terms are in the footer
  })

  it('sets the headings of the sections, Contact included, in the brand font (Gerdox), all in two lines with the first quiet', async () => {
    await show()
    for (const name of [/^Ask Taskflo AI \(ORA\) to/, /^One dashboard for the day/, /^You stay in control/, /^A question, or an idea\?/]) {
      const h = screen.getByRole('heading', { name })
      expect(h.querySelectorAll('span.block')).toHaveLength(2)
      expect(h.firstElementChild).toHaveClass('text-ink2') // the first line quiet
      expect(h).toHaveClass('font-brand', 'font-normal', 'tracking-normal', 'text-[24px]', 'sm:text-[28px]')
      expect(h).not.toHaveClass('font-medium')
    }
  })

  it('puts How it works after the Ask ORA tabs and before the cards about staying in control', async () => {
    await show()
    const names = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(names.indexOf('Ask Taskflo AI (ORA)')).toBeLessThan(names.indexOf('How it works'))
    expect(names.indexOf('How it works')).toBeLessThan(names.indexOf('You stay in control'))
  })

  it('keeps the bar along the top where it is while the page scrolls', async () => {
    await show()
    expect(screen.getByRole('banner')).toHaveClass('sticky', 'top-0')
  })

  it('has a picture at the foot of the two cards about signing in and undoing, skipped by screen readers', async () => {
    await show()
    const control = within(screen.getByRole('region', { name: 'You stay in control' }))
    for (const title of ['Sign in your way', 'You can take it back']) {
      const card = control.getByRole('heading', { name: title }).closest('article')!
      expect(card.querySelector('div[aria-hidden="true"]'), title).not.toBeNull()
      expect(within(card).queryByRole('textbox')).not.toBeInTheDocument() // a drawing of the form, not a form
      expect(within(card).queryByRole('button')).not.toBeInTheDocument()
    }
  })

  describe('the four cards in What is in it, which can be played with', () => {
    const row = () => within(screen.getByRole('region', { name: 'What is in it' }))

    it('My Tasks: a click ticks a task off, and another puts it back', async () => {
      const user = userEvent.setup()
      await show()
      expect(row().getByRole('checkbox', { name: 'Buy a birthday card' })).toBeChecked()
      const call = row().getByRole('checkbox', { name: 'Call Sandra' })
      expect(call).not.toBeChecked()
      await user.click(call)
      expect(call).toBeChecked()
      await user.keyboard(' ') // the keyboard does the same
      expect(call).not.toBeChecked()
    })

    it('My Schedule: the block that is picked is the one pressed, and its day is the one lit', async () => {
      const user = userEvent.setup()
      await show()
      const dentist = row().getByRole('button', { name: 'Dentist, 13:00' })
      const bank = row().getByRole('button', { name: 'Bank, 15:00' })
      expect(dentist).toHaveAttribute('aria-pressed', 'true')
      expect(bank).toHaveAttribute('aria-pressed', 'false')
      const lit = () => [...row().getByRole('group', { name: 'Sample week' }).querySelectorAll('.grid-cols-4 > div')].map((d) => d.className.includes('bg-accent-soft'))
      expect(lit()).toEqual([false, true, false, false])
      await user.click(bank)
      expect(bank).toHaveAttribute('aria-pressed', 'true')
      expect(dentist).toHaveAttribute('aria-pressed', 'false')
      expect(lit()).toEqual([false, false, true, false])
    })

    it('Reminders: a click reads one, and another makes it unread again, without touching the other', async () => {
      const user = userEvent.setup()
      await show()
      await user.click(row().getByRole('button', { name: 'Call Sandra, reminder at 15:30, unread' }))
      expect(row().getByRole('button', { name: 'Call Sandra, reminder at 15:30, read' })).toBeInTheDocument()
      expect(row().getByRole('button', { name: 'Dentist, reminder at 13:00, unread' })).toBeInTheDocument()
      await user.click(row().getByRole('button', { name: 'Call Sandra, reminder at 15:30, read' }))
      expect(row().getByRole('button', { name: 'Call Sandra, reminder at 15:30, unread' })).toBeInTheDocument()
    })

    it('Productivity: is the lines of the Productivity page (added in purple, completed in blue, deleted in red, over fourteen days), not squares or bars', async () => {
      await show()
      const picture = row().getByRole('group', { name: 'Sample of tasks added, completed and deleted each day' })
      expect(picture.querySelectorAll('svg[viewBox="0 0 100 100"]')).toHaveLength(1) // one plot
      const strokes = [...picture.querySelectorAll('svg path')].map((p) => (p as SVGElement).style.stroke).filter(Boolean)
      expect(strokes).toEqual(['#b14bf4', 'rgb(var(--accent))', '#e5484d']) // three lines
      expect(picture.querySelectorAll('li[class*="aspect-square"]')).toHaveLength(0) // no squares
      expect(picture.querySelectorAll('span[style*="linear-gradient"]')).toHaveLength(0) // no bars
      const days = within(picture).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
      expect(days).toHaveLength(14)
      for (const d of days) expect(d.getAttribute('aria-label')).toMatch(/: \d+ added, \d+ completed, \d+ deleted$/)
      expect(days.at(-1)!.getAttribute('aria-label')).toMatch(/^Today: /) // it ends on today
    })

    it('Productivity: each day can be pointed at, tapped or reached by keyboard, and opens its date and its three numbers', async () => {
      await show()
      const picture = row().getByRole('group', { name: 'Sample of tasks added, completed and deleted each day' })
      const days = within(picture).getAllByRole('listitem').filter((li) => li.hasAttribute('tabindex'))
      for (const d of [days[0]!, days[7]!, days.at(-1)!]) {
        expect(d).toHaveAttribute('tabindex', '0')
        expect(d.className).toContain('group')
        const tip = [...d.querySelectorAll('span[aria-hidden="true"]')].find((s) => s.className.includes('bg-raised'))!
        expect(tip.className).toContain('group-hover:opacity-100')
        expect(tip.className).toContain('group-focus:opacity-100')
        expect(tip.querySelectorAll('.tnum')).toHaveLength(3) // added, completed, deleted
      }
    })
  })

  it('Only yours: the tick in the shield is six pixels of their own, in order, and with the outline they are the shield icon', async () => {
    await show()
    const card = screen.getByRole('heading', { name: 'Only yours' }).closest('article')!
    const svg = card.querySelector('div[aria-hidden="true"] svg.pixel-shield-check')!
    const ticks = [...svg.querySelectorAll<SVGRectElement>('rect.shield-tick')]
    expect(ticks).toHaveLength(6)
    expect(ticks.map((t) => t.style.getPropertyValue('--i'))).toEqual(['0', '1', '2', '3', '4', '5']) // they light up one after another
    const drawn = new Set(ticks.map((t) => `${t.getAttribute('x')},${t.getAttribute('y')}`))
    for (const m of svg.querySelector('path')!.getAttribute('d')!.matchAll(/M(\d+) (\d+)h(\d+)/g)) for (let i = 0; i < Number(m[3]); i++) drawn.add(`${Number(m[1]) + i},${m[2]}`)
    const icon = new Set<string>()
    for (const m of glyphPath(glyphOf('ShieldCheck')).matchAll(/M(\d+) (\d+)h(\d+)/g)) for (let i = 0; i < Number(m[3]); i++) icon.add(`${Number(m[1]) + i},${m[2]}`)
    expect([...drawn].sort()).toEqual([...icon].sort())
    const tile = svg.closest('span')!
    expect(tile).toHaveClass('rounded-full', 'h-14', 'w-14') // a circle: as wide as it is high
    expect(tile.className).not.toMatch(/w-\[72px\]|rounded-2xl/) // not an ellipse, not a rounded square
  })

  it('draws the plain ticks of the pictures when they appear, and not the ones in a circle', async () => {
    await show()
    const row = within(screen.getByRole('heading', { name: 'Lists that stay put' }).closest('article')!).getByText('Finish the pricing page copy').closest('li')!
    expect(row.querySelector('svg.pixel-check')).toHaveClass('tick-draw') // a ticked box
    const done = within(screen.getByRole('heading', { name: 'An assistant that just does it' }).closest('article')!).getByText('Done').closest('div.flex')!
    expect(done.querySelector('svg.pixel-check')).not.toHaveClass('tick-draw') // a tick in a circle
    expect(screen.getByRole('heading', { name: 'You can take it back' }).querySelector('svg')).toHaveClass('pixel-check-check', 'tick-draw')
  })

  it('has a picture under each of the three cards below the headline, skipped by screen readers', async () => {
    await show()
    for (const [title, shown] of [['Lists that stay put', 'Daily briefing'], ['An assistant that just does it', 'Add two tasks to Home and errands.'], ['Only yours', null]] as const) {
      const card = screen.getByRole('heading', { name: title }).closest('article')!
      const picture = card.querySelector('div[aria-hidden="true"]')
      expect(picture, title).not.toBeNull()
      expect(within(card).queryByRole('list')).not.toBeInTheDocument() // nothing in the picture is read out
      if (shown) expect(screen.getByText(shown).closest('[aria-hidden="true"]'), title).toBe(picture)
    }
  })

  it('shows what ORA would do for the tab that is picked, by mouse and by arrow keys', async () => {
    const user = userEvent.setup()
    await show()
    const ask = within(screen.getByRole('region', { name: 'Ask Taskflo AI (ORA)' }))
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Add tasks')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Add 2 tasks to “Home and errands”')
    await user.click(ask.getByRole('tab', { name: 'Set a reminder' }))
    expect(ask.getByRole('heading', { level: 2 })).toHaveTextContent('Ask Taskflo AI (ORA) to set a reminder')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Call Sandra · Friday, 15:00')
    expect(ask.getByRole('tabpanel')).toHaveTextContent('Ok Ada, that is done. Anything else?')
    expect(ask.queryByRole('button', { name: /approve|dismiss/i })).not.toBeInTheDocument()
    expect(ask.queryByText(/approve/i)).not.toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Plan the day')
    expect(ask.getByRole('tab', { selected: true })).toHaveFocus()
    await user.keyboard('{End}')
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Mark done')
    await user.keyboard('{ArrowRight}') // wraps round
    expect(ask.getByRole('tab', { selected: true })).toHaveTextContent('Add tasks')
    expect(ask.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1) // one stop in the tab order
  })

  it('has a footer that only links to pages that exist, and follows the theme: light first, dark when asked, and remembered', async () => {
    const user = userEvent.setup()
    await show()
    const foot = within(screen.getByRole('contentinfo'))
    const hrefs = foot.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/guide', '/about', '/team', '/blog', '/terms', '/privacy', '/security'])
    expect(document.documentElement).not.toHaveClass('dark') // nothing is forced dark
    await user.click(foot.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('taskflow.theme')).toBe('dark')
    await user.click(foot.getByRole('button', { name: 'Light' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  describe('the menus along the top', () => {
    it('is the Product menu, a Blog link, an About us link and an Our team link, and nothing else along the top (no Assistant or Your data menus): no Terms link, and nothing that does not exist, such as pricing or docs', async () => {
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Product'])
      expect(nav.queryByRole('button', { name: 'Assistant' })).not.toBeInTheDocument()
      expect(nav.queryByRole('button', { name: 'Your data' })).not.toBeInTheDocument()
      expect(nav.queryByRole('link', { name: 'Terms' })).not.toBeInTheDocument() // the Terms are in the footer
      expect(nav.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Blog', '/blog'], ['About us', '/about'], ['Our team', '/team']]) // pages of their own, not menus
      expect(nav.getByRole('link', { name: 'Blog' })).not.toHaveAttribute('aria-current') // this is the home page
      expect(nav.getByRole('link', { name: 'About us' })).not.toHaveAttribute('aria-current')
      expect(nav.queryByText(/pricing|docs|developers|solutions/i)).not.toBeInTheDocument()
    })

    it('opens by itself when the pointer is over its name, stays while the pointer is in the list, and closes when the pointer leaves', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      await user.hover(product)
      expect(product).toHaveAttribute('aria-expanded', 'true')
      const schedule = nav.getByRole('link', { name: 'Schedule' })
      await user.hover(schedule) // the pointer can go down into the list
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.unhover(schedule)
      await waitFor(() => expect(nav.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument())
      expect(product).toHaveAttribute('aria-expanded', 'false')
    })

    it('stay open after a click on a name, even when the pointer leaves, until that name is clicked again', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      await user.hover(product)
      await user.click(product) // it opened under the pointer: the click keeps it
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.unhover(product)
      await new Promise((r) => setTimeout(r, 400))
      expect(product).toHaveAttribute('aria-expanded', 'true')
      await user.click(product)
      expect(product).toHaveAttribute('aria-expanded', 'false')
    })

    it('opens on a click, and closes on Escape, on a click elsewhere, and when a choice is made', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      const product = nav.getByRole('button', { name: 'Product' })
      expect(product).toHaveAttribute('aria-expanded', 'false')
      await user.click(product)
      expect(product).toHaveAttribute('aria-expanded', 'true')
      expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Lists and tasks', 'Schedule', 'Reminders', 'Productivity', 'Blog', 'About us', 'Our team'])
      await user.keyboard('{Escape}')
      expect(product).toHaveAttribute('aria-expanded', 'false')
      expect(nav.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
      expect(product).toHaveFocus() // back where the person was
      await user.click(product)
      await user.click(screen.getByRole('heading', { level: 1 })) // anywhere else
      expect(nav.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
      await user.click(product)
      await user.click(nav.getByRole('link', { name: 'Reminders' }))
      expect(nav.queryByRole('link', { name: 'Reminders' })).not.toBeInTheDocument()
    })

    it('only go to places on this page that exist', async () => {
      const user = userEvent.setup()
      await show()
      const nav = within(screen.getByRole('navigation', { name: 'Main' }))
      let checked = 0
      for (const name of ['Product']) {
        await user.click(nav.getByRole('button', { name }))
        for (const a of nav.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('#'))) {
          const id = a.getAttribute('href')!.slice(1)
          expect(document.getElementById(id), 'nothing on the page has the id ' + id).not.toBeNull()
          checked++
        }
        await user.keyboard('{Escape}')
      }
      expect(checked).toBe(4)
    })
  })

  it('marks its blocks for the scroll animation, and hides none of them where that cannot run', async () => {
    await show()
    const marked = document.querySelectorAll('[data-reveal]')
    expect(marked.length).toBeGreaterThanOrEqual(15)
    expect(document.querySelectorAll('[data-reveal="out"]')).toHaveLength(0) // no IntersectionObserver here: everything stays shown
  })

  it('draws the three dots of every picture window red, yellow and green, not grey', async () => {
    await show()
    const windows = [...document.querySelectorAll('div[aria-hidden="true"]')].filter((w) => w.querySelectorAll(':scope > span.rounded-full').length === 3)
    expect(windows.length).toBeGreaterThanOrEqual(1)
    for (const w of windows) {
      const dots = [...w.querySelectorAll(':scope > span.rounded-full')]
      expect(dots.map((d) => d.className.match(/bg-\[#[0-9a-f]{6}\]/i)?.[0])).toEqual(['bg-[#ff5f57]', 'bg-[#febc2e]', 'bg-[#28c840]'])
      expect(dots.every((d) => !/bg-ink/.test(d.className))).toBe(true)
    }
  })

  describe('the Contact section before the footer', () => {
    afterEach(() => vi.unstubAllEnvs())

    it('is the last thing before the footer, with its button greyed out and saying so while no address is set', async () => {
      vi.stubEnv('VITE_SUPPORT_EMAIL', '')
      await show()
      const contact = screen.getByRole('region', { name: 'Contact' })
      expect(contact.parentElement!.nextElementSibling).toBe(screen.getByRole('contentinfo')) // main, then the footer
      expect(contact.nextElementSibling).toBeNull() // nothing between it and the end of main
      expect(within(contact).getByRole('heading', { level: 2 })).toHaveTextContent('A question, or an idea? Write to the team.')
      const button = within(contact).getByRole('button', { name: 'Email the team' })
      expect(button).toBeDisabled()
      expect(contact).toHaveTextContent('The contact address is not set up yet.')
      expect(within(contact).queryByRole('link')).not.toBeInTheDocument()
      expect(within(contact).queryByRole('textbox')).not.toBeInTheDocument() // no form that would send nothing
    })

    it('writes to the support address when one is set, and shows it', async () => {
      vi.stubEnv('VITE_SUPPORT_EMAIL', 'team@example.org')
      await show()
      const contact = screen.getByRole('region', { name: 'Contact' })
      expect(within(contact).getByRole('link', { name: 'Email the team' })).toHaveAttribute('href', "https://mail.google.com/mail/?view=cm&fs=1&to=team%40example.org&su=Taskflo%20support")
      expect(contact).toHaveTextContent('team@example.org')
      expect(within(contact).queryByRole('button')).not.toBeInTheDocument()
    })
  })

  it('does not claim things that are not there: no newsletter, no social links, no template or docs links', async () => {
    await show()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/subscribe|newsletter|templates|docs/i)).not.toBeInTheDocument()
    // The only address outside Taskflo is the one that writes to the team (Gmail's compose window, when a support address is set).
    const external = screen.getAllByRole('link').filter((a) => /^https?:/.test(a.getAttribute('href') ?? '') && !(a.getAttribute('href') ?? '').startsWith('https://mail.google.com/mail/?view=cm&fs=1&to='))
    expect(external).toEqual([])
  })
})
