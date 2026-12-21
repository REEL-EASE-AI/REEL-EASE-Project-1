import { defineConfig } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
// A browser that is already installed (for example "msedge" or "chrome") instead of the one Playwright downloads.
const channel = process.env.E2E_CHANNEL || undefined

/** Screens the pages are checked on, by their size in CSS pixels. Touch ones are phones, foldables and tablets. */
const screens = {
  'fold-cover': { width: 280, height: 653 }, // a Galaxy Fold closed
  'fold5-cover': { width: 344, height: 882 }, // a Galaxy Z Fold closed
  'iphone-se': { width: 320, height: 568 },
  'iphone-14': { width: 390, height: 844 },
  'duo-single': { width: 540, height: 720 }, // a Surface Duo with one screen
  'fold-open': { width: 884, height: 1104 }, // a foldable opened out
  'tablet': { width: 768, height: 1024 },
  'phone-landscape': { width: 667, height: 375 }, // a phone on its side
  'duo-spanned': { width: 1114, height: 720 }, // a Surface Duo across both screens
} as const

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: BASE, trace: 'on-first-retry', channel },
  webServer: { command: 'npm run dev', url: BASE, reuseExistingServer: true },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 375, height: 740 } } },
    ...Object.entries(screens).map(([name, viewport]) => ({
      name,
      testMatch: /responsive\.spec\.ts/, // the walk through the app is run on the two above; on these only the fit is checked
      use: { viewport, hasTouch: viewport.width < 1000, isMobile: viewport.width < 1000 },
    })),
  ],
})
