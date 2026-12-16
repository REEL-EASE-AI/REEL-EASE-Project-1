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

  // Then the emailed code (demo mode prints it on screen), then the robot check. Nobody is in the app before both.
  const panel = page.getByRole('dialog', { name: 'Confirm your email' })
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(/\/register$/)
  const code = (await panel.getByText(/Your code is/).textContent())?.match(/\d{6}/)?.[0]
  expect(code).toBeTruthy()
  await panel.getByLabel('6-digit code').fill(code!)
  await panel.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL(/\/register$/)
  await page.getByRole('checkbox', { name: /not a robot/i }).click()
  await expect(page).toHaveURL(/\/app$/)

  await page.goto('/app/tasks')
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('List name').fill('Errands')
  await page.getByRole('button', { name: 'Create list' }).click()
  await page.getByRole('link', { name: /Errands/ }).click()
  await page.getByLabel('New task').fill('Post the parcel')
  await page.getByRole('button', { name: 'Add task' }).click()
  await expect(page.getByText('Post the parcel')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Post the parcel')).toBeVisible()
})

test('no horizontal scroll on the main screens', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use the demo account' }).click()
  // The demo account has not agreed to the Terms yet, so the first thing it sees is the accept screen.
  await page.getByRole('checkbox', { name: /read and agree/ }).click()
  await page.getByRole('button', { name: 'Agree and continue' }).click()
  await expect(page.locator('main')).toBeVisible()
  for (const path of ['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/app/settings']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})
