import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { BlogPage } from '../../src/features/blog/BlogPage'
import { BlogPostPage } from '../../src/features/blog/BlogPostPage'
import { POSTS, formatDay } from '../../src/features/blog/posts'

const assistant = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), isOpen: false }))
vi.mock('../../src/features/ai-assistant/AssistantProvider', () => ({ useAssistantUi: () => assistant }))

/** The blog pages, signed out, starting at `at`. The home page is a stand-in: this is about the blog. */
async function show(at = '/blog') {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider><DataProvider>
        <Routes>
          <Route path="/" element={<p>The home page</p>} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
        </Routes>
      </DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('banner')
}

afterEach(cleanup)

describe('the blog', () => {
  it('lists every article as a link to its own page, the newest first, under the same top bar and footer as the home page', async () => {
    await show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('The Taskflo blog. Ways to sort the day.')
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('font-brand', 'font-normal', 'tracking-normal') // in the brand font (Gerdox), as the home page's headline is
    const articles = within(screen.getByRole('region', { name: 'Articles' }))
    const links = articles.getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(POSTS.map((p) => p.title))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(POSTS.map((p) => `/blog/${p.slug}`))

    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Taskflo home' })).toHaveAttribute('href', '/')
    expect(header.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(header.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register')
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getByRole('link', { name: 'Blog' })).toHaveAttribute('aria-current', 'page') // you are here
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog')
    expect(document.title).toBe('Blog · Taskflo')
  })

  it('draws the first article as a picture that screen readers skip, and adds no link or heading of its own to the card', async () => {
    await show()
    const card = screen.getAllByRole('article')[0]!
    const picture = within(card).getByText('Plan added').closest('[aria-hidden="true"]')
    expect(picture).not.toBeNull()
    expect(picture).toContainElement(within(card).getByText('Schedule'))
    expect(within(card).getAllByRole('link')).toHaveLength(1) // the title, stretched over the card
    expect(within(card).getAllByRole('heading')).toHaveLength(1)
    expect(within(card).queryByText('Plan added', { ignore: '[aria-hidden="true"] *' })).not.toBeInTheDocument()
  })

  it('shows when each was written and how long it takes to read', async () => {
    await show()
    const articles = within(screen.getByRole('region', { name: 'Articles' }))
    for (const p of POSTS) {
      const day = articles.getByText(formatDay(p.date))
      expect(day.tagName).toBe('TIME')
      expect(day).toHaveAttribute('datetime', p.date)
      expect(day.parentElement).toHaveTextContent(`${p.minutes} min read`)
    }
    expect(formatDay('2026-12-19')).toBe('19 December 2026') // the day as written, whatever the visitor's time zone
  })

  it('sets the blog page title, the article title and the headings inside an article in the brand font (Gerdox), but the card titles in the list in the site font as they were', async () => {
    await show()
    const main = within(screen.getByRole('main'))
    const list = main.getAllByRole('heading')
    expect(list.length).toBe(1 + POSTS.length) // the title and one for each article
    const [title, ...cards] = list
    expect(title).toHaveClass('font-brand', 'font-normal', 'tracking-normal')
    for (const h of cards) {
      expect(h).not.toHaveClass('font-brand') // a card's title is the site font; it turns to Gerdox only when the article is open
      expect(h).toHaveClass('font-medium')
    }
    cleanup()
    await show('/blog/act-first-undo-after')
    const post = within(screen.getByRole('main'))
    const inside = post.getAllByRole('heading')
    expect(inside.length).toBeGreaterThan(3) // the title and the headings in the article
    for (const h of inside) expect(h).toHaveClass('font-brand', 'font-normal', 'tracking-normal')
    expect(post.getByRole('heading', { level: 1 })).toHaveTextContent('Why Taskflo AI (ORA) acts first, and lets you undo')
    // The footer's own headings (Product, Company) are not part of the blog and keep the site font.
    for (const h of within(screen.getByRole('contentinfo')).getAllByRole('heading')) expect(h).not.toHaveClass('font-brand')
  })

  it('opens an article from its card, and goes back to the blog from Back', async () => {
    const user = userEvent.setup()
    await show()
    const post = POSTS[1]!
    await user.click(screen.getByRole('link', { name: post.title }))
    expect(await screen.findByRole('heading', { level: 1, name: post.title })).toBeInTheDocument()
    expect(document.title).toBe(`${post.title} · Taskflo`)
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/blog')
    expect(screen.getByText(String(post.body[0]))).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0)
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Blog' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('link', { name: 'Back' }))
    expect(await screen.findByRole('heading', { level: 1, name: /The Taskflo blog/ })).toBeInTheDocument()
  })

  it('puts the tab title back to Taskflo when the blog is left', async () => {
    await show('/blog/one-list-or-many')
    expect(document.title).toContain('One list or many')
    cleanup()
    expect(document.title).toBe('Taskflo')
  })

  it('sends an address that names no article to the blog', async () => {
    await show('/blog/no-such-article')
    expect(await screen.findByRole('heading', { level: 1, name: /The Taskflo blog/ })).toBeInTheDocument()
  })

  it('has the Product menu here too, and its choices go to the places on the home page', async () => {
    const user = userEvent.setup()
    await show()
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    await user.click(nav.getByRole('button', { name: 'Product' }))
    expect(nav.getByRole('link', { name: 'Schedule' })).toHaveAttribute('href', '/#schedule')
    await user.click(nav.getByRole('link', { name: 'Schedule' }))
    expect(await screen.findByText('The home page')).toBeInTheDocument()
  })
})

describe('the pictures inside the articles', () => {
  it('has one for every article, after its first paragraph, hidden from screen readers and with nothing in it to click', async () => {
    for (const post of POSTS) {
      await show(`/blog/${post.slug}`)
      const article = screen.getByRole('article')
      const picture = article.querySelector('div[aria-hidden="true"]')
      expect(picture, post.slug).not.toBeNull()
      expect(picture!.querySelectorAll('a, button, input, [tabindex]'), post.slug).toHaveLength(0)
      expect(picture!.parentElement!.previousElementSibling!.tagName, post.slug).toBe('P') // right after the first paragraph
      expect(picture!.parentElement!.previousElementSibling!.textContent, post.slug).toBe(post.body[0])
      expect(article.querySelectorAll('div[aria-hidden="true"]'), post.slug).toHaveLength(1) // one picture, not more
      cleanup()
    }
  })

  it('draws what the article is about: the reminder made by voice, the undo, the lists, the calendar and the week', async () => {
    const seen: Record<string, string[]> = {
      'say-it-dont-type-it': ['Remind me to call Sandra on Friday at 3.', 'Set a reminder'],
      'act-first-undo-after': ['undo', 'Undone'],
      'one-list-or-many': ['Home and errands', 'Visit the bank'],
      'a-reminder-you-will-not-ignore': ['Call Sandra', 'Reminder · 15:30'],
      'time-blocks-and-appointments': ['Mon', 'Dentist'],
      'read-your-week-from-what-you-finished': ['Thursday', 'M'],
    }
    for (const [slug, words] of Object.entries(seen)) {
      await show(`/blog/${slug}`)
      const picture = screen.getByRole('article').querySelector('div[aria-hidden="true"]')!
      for (const w of words) expect(picture.textContent, slug).toContain(w)
      cleanup()
    }
  })
})

describe('what the articles say', () => {
  const text = (p: (typeof POSTS)[number]) => [p.title, p.excerpt, ...p.body.flatMap((b) => (typeof b === 'string' ? [b] : 'h' in b ? [b.h] : b.list))].join('\n')

  it('each has its own address, some words, and a place in the list newest first', () => {
    expect(new Set(POSTS.map((p) => p.slug)).size).toBe(POSTS.length)
    for (const p of POSTS) {
      expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(p.body.filter((b) => typeof b === 'string').length).toBeGreaterThanOrEqual(3)
      expect(p.minutes).toBeGreaterThan(0)
    }
    const days = POSTS.map((p) => p.date)
    expect(days).toEqual([...days].sort().reverse())
  })

  it('call the assistant Taskflo AI (ORA), and ORA alone only as the name you say to it', () => {
    for (const p of POSTS) {
      expect(text(p), p.slug).not.toMatch(/taskflow/i)
      const bare = text(p).replace(/Taskflo AI \(ORA\)/g, '').replace(/“ORA”/g, '')
      expect(bare, `${p.slug} uses ORA on its own`).not.toMatch(/\bORA\b/)
    }
  })

  it('keep to what the app does: the undo window is 30 seconds, and nothing promises a feature that is not there', () => {
    const all = POSTS.map(text).join('\n')
    expect(all).toMatch(/30 seconds/)
    expect(all).not.toMatch(/\b(60|10|5) seconds\b/)
    expect(all).not.toMatch(/\b(pricing|premium|free plan|subscription)\b/i)
  })
})
