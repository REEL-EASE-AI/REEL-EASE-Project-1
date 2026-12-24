import { expect, test, type Page } from '@playwright/test'

// Runs against demo mode (no Supabase env), on every screen in playwright.config.ts: nothing may be wider than the screen, and nothing may be
// cut off. (Pages of the app need the demo account; against a real project only the public pages are checked.)

const PUBLIC = ['/', '/terms', '/about', '/blog', '/blog/plan-your-day-in-five-minutes', '/login', '/register', '/no-such-page']
const APP = ['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/app/settings', '/app/settings/ora/conversation', '/app/no-such-page']

/** Everything that sticks out past the side of the screen and is not inside something that scrolls or clips it on purpose. */
async function wider(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true
      return false
    }
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position === 'fixed' && cs.opacity === '0')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/).slice(0, 3).join('.')} (${Math.round(r.left)} to ${Math.round(r.right)} of ${vw})`)
    }
    return { over: document.documentElement.scrollWidth - vw, out: out.slice(0, 5) }
  })
}

test('the public pages fit the screen', async ({ page }) => {
  for (const route of PUBLIC) {
    await page.goto(route)
    await page.waitForTimeout(500)
    const r = await wider(page)
    expect(r.out, `${route} has something wider than the screen`).toEqual([])
    expect(r.over, `${route} scrolls sideways`).toBeLessThanOrEqual(1)
  }
})

test('the header of the public pages keeps its buttons whole, even on the narrowest screen', async ({ page, viewport }) => {
  await page.goto('/')
  const create = page.getByRole('banner').getByRole('link', { name: 'Create account' })
  await expect(create).toBeVisible()
  const box = (await create.boundingBox())!
  expect(box.height, 'the words of the button have not wrapped onto two lines').toBeLessThan(44)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width)
  const logo = (await page.getByRole('banner').getByRole('img', { name: 'Taskflo' }).boundingBox())!
  expect(logo.x + logo.width, 'the logo does not run under the buttons').toBeLessThanOrEqual(box.x)
})

test('the pages of the app fit the screen, and a phone has no log-out icon in its header', async ({ page, viewport }) => {
  await page.goto('/login')
  const demo = page.getByRole('button', { name: 'Use the demo account' })
  test.skip(!(await demo.isVisible().catch(() => false)), 'the demo account is only in demo mode')
  await demo.click()
  await page.waitForURL(/\/$/)
  for (const route of APP) {
    await page.goto(route)
    await page.waitForTimeout(1200)
    const r = await wider(page)
    expect(r.out, `${route} has something wider than the screen`).toEqual([])
    expect(r.over, `${route} scrolls sideways`).toBeLessThanOrEqual(1)
  }
  if (viewport!.width < 1024) {
    await page.goto('/app')
    await page.getByRole('button', { name: 'Your account' }).click()
    await expect(page.getByRole('menuitem', { name: 'My profile' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0)
  }
})

test('a dialog and the chat fit the screen', async ({ page, viewport }) => {
  await page.goto('/login')
  const demo = page.getByRole('button', { name: 'Use the demo account' })
  test.skip(!(await demo.isVisible().catch(() => false)), 'the demo account is only in demo mode')
  await demo.click()
  await page.waitForURL(/\/$/)
  await page.goto('/app/tasks')
  // On a phone the three dots open a menu; on a desktop the choices are icons right in the row.
  const options = page.getByRole('button', { name: 'List options' }).or(page.getByRole('group', { name: 'List options' }))
  await expect(options).toBeVisible()
  if (await page.getByRole('button', { name: 'List options' }).count()) {
    await page.getByRole('button', { name: 'List options' }).click()
    await page.getByRole('menuitem', { name: 'Add task' }).click()
  } else {
    await page.getByRole('group', { name: 'List options' }).getByRole('button', { name: 'Add task' }).click()
  }
  const dialog = page.getByRole('dialog').first()
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(700) // it slides in; measured once it has stopped
  const d = (await dialog.boundingBox())!
  expect(d.x).toBeGreaterThanOrEqual(-1)
  expect(d.x + d.width).toBeLessThanOrEqual(viewport!.width + 1)
  expect(d.y + d.height).toBeLessThanOrEqual(viewport!.height + 1)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Open ORA chat' }).click()
  const chat = page.getByRole('dialog', { name: 'ORA chat' })
  await expect(chat).toBeVisible()
  await page.waitForTimeout(700)
  const c = (await chat.boundingBox())!
  expect(c.x).toBeGreaterThanOrEqual(-1)
  expect(c.x + c.width).toBeLessThanOrEqual(viewport!.width + 1)
  expect(c.y + c.height).toBeLessThanOrEqual(viewport!.height + 1)
  if (viewport!.width < 640 || viewport!.height <= 500) {
    expect(Math.round(c.width), 'on a small screen, or a phone on its side, the chat fills it').toBe(viewport!.width)
    expect(Math.round(c.height)).toBe(viewport!.height)
  }
})
