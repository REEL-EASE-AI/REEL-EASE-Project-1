import { expect, test } from '@playwright/test'

// Runs against demo mode (no Supabase env). Point at a real project to test the live stack.
test('visitor is redirected, then registers, creates a list and a task, and keeps it after refresh', async ({ page }) => {
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login/)

  await page.goto('/register')
  await page.getByLabel('Email').fill(`e2e-${Date.now()}@example.com`)
  await page.getByLabel('Password').fill('correct-horse-1')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/app$/)

  await page.goto('/app/tasks')
  await page.getByLabel('New list').fill('Errands')
  await page.getByRole('button', { name: 'Add list' }).click()
  await page.getByLabel('New task').fill('Post the parcel')
  await page.getByRole('button', { name: 'Add task' }).click()
  await expect(page.getByText('Post the parcel')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Post the parcel')).toBeVisible()
})

test('no horizontal scroll on the main screens', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use the demo account' }).click()
  for (const path of ['/app', '/app/tasks', '/app/schedule', '/app/productivity', '/app/settings']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})
