import { defineConfig, devices } from '@playwright/test'

const desktop = { width: 1280, height: 860 }
const phone = { width: 390, height: 844 }
/** Permite usar un Chromium ya instalado en vez del que descarga Playwright. */
const launchOptions = { executablePath: process.env.CHROMIUM_PATH }

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4173/final-copy/', locale: 'es-ES' },
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173/final-copy/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: desktop, launchOptions } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: desktop } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: desktop } },
    { name: 'movil-chromium', use: { ...devices['Pixel 7'], viewport: phone, launchOptions } },
    { name: 'movil-webkit', use: { ...devices['iPhone 14'], viewport: phone } },
  ],
})
