import { expect, test } from '@playwright/test'

// Runs against demo mode (no Supabase env). Point at a real project to test the live stack.
test('visitor is redirected, then registers, creates a list and a task, and keeps it after refresh', async ({ page }) => {
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login/)

  await page.goto('/register')
  await page.getByLabel('Email').fill(`e2e-${Date.now()}@example.com`)
  await page.getByLabel('Password').fill('correct-horse-1')

  // The Terms must be accepted before the account can be created.
  await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled()
  await page.getByRole('checkbox', { name: /Terms of Service/ }).click()
  await page.getByRole('button', { name: 'Create account' }).click()

  // Then the emailed code (demo mode prints it on screen). Nobody is in the app before it is right.
  const panel = page.getByRole('dialog', { name: 'Verify your account' })
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(/\/register$/)
  const code = (await panel.getByText(/Your code is/).textContent())?.match(/\d{6}/)?.[0]
  expect(code).toBeTruthy()
  await panel.getByLabel('6-digit code').fill(code!) // the sixth digit starts the check by itself
  // The panel checks the code, accepts it and finishes its animation. The page does not move on until Continue.
  await expect(page.getByRole('heading', { name: 'Verified successfully' })).toBeVisible({ timeout: 20000 })
  await expect(page).toHaveURL(/\/register$/)
  await page.getByRole('button', { name: 'Continue' }).click()
  // Signing up leads to the home page. From there Dashboard takes them into the app.
  await expect(page).toHaveURL(/\/$/)
  await page.getByRole('banner').getByRole('link', { name: 'Dashboard' }).click()
  await expect(page).toHaveURL(/\/app$/)

  await page.goto('/app/tasks')
  // The box at the top makes a list (and opens it); the three dots (a phone) or the plus (a desktop) beside the lists add a task under the list that is open.
  await page.getByLabel('New list').fill('Errands')
  await page.getByRole('button', { name: 'Add list' }).click()
  await expect(page.getByRole('link', { name: /Errands/ })).toHaveAttribute('aria-current', 'page')
  // On a phone the three dots open a menu; on a desktop the choices are icons right in the row.
  const options = page.getByRole('button', { name: 'List options' }).or(page.getByRole('group', { name: 'List options' }))
  await expect(options).toBeVisible()
  if (await page.getByRole('button', { name: 'List options' }).count()) {
    await page.getByRole('button', { name: 'List options' }).click()
    await page.getByRole('menuitem', { name: 'Add task' }).click()
  } else {
    await page.getByRole('group', { name: 'List options' }).getByRole('button', { name: 'Add task' }).click()
  }
  await page.getByRole('dialog', { name: 'New task' }).getByLabel('Task').fill('Post the parcel')
  await page.getByRole('dialog', { name: 'New task' }).getByRole('button', { name: 'Add task' }).click()
  await expect(page.getByText('Post the parcel')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Post the parcel')).toBeVisible()
})

test('no horizontal scroll on the main screens', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use the demo account' }).click()
  // Logging in goes straight to the app: the Terms are only part of the sign-up form.
  await expect(page.getByRole('heading', { name: 'Accept the Terms of Service' })).toHaveCount(0)
  await expect(page.locator('main')).toBeVisible()
  for (const path of ['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/app/settings']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})

test('only the page area scrolls, not the whole window, on a long conversation in ORA settings', async ({ page, viewport }) => {
  // The shell is only fixed to the screen from 1024 px wide (lg:h-screen); on a phone the window is what scrolls, by design.
  test.skip((viewport?.width ?? 0) < 1024, 'on a phone the window scrolls by design')
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use the demo account' }).click()
  await expect(page.locator('main')).toBeVisible()
  // Earlier conversations are kept in the tab: seed a long one (every message carries a label for screen readers).
  await page.evaluate(() => {
    const id = localStorage.getItem('taskflow.demo.session')
    const messages = Array.from({ length: 24 }, (_, i) => ({ id: 'm' + i, role: i % 2 ? 'assistant' : 'user', content: ('Message ' + (i + 1) + '. ').repeat(8) }))
    sessionStorage.setItem('taskflow.chat.history.' + id, JSON.stringify([{ id: 'm0', at: Date.now() - 3_600_000, messages }]))
  })
  await page.goto('/app/settings/ora/conversation')
  await page.locator('ul[aria-label^="Your conversations"] button[aria-expanded]').first().click()
  await expect(page.getByRole('list', { name: /what was said/ })).toBeVisible()
  const spill = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  expect(spill, 'the window itself should not scroll').toBeLessThanOrEqual(0)
})
