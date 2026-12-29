import { defineConfig, devices } from '@playwright/test'

const PORT = 8799

// 畫面測試：在真的 Chrome 裡操作建置好的版本。每次都用全新的暫存資料庫，不碰本機或線上的資料。
// 用電腦上（GitHub 的機器也有）本來就裝好的 Chrome，不用另外下載瀏覽器
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 15_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: '手機', testMatch: ['mobile.spec.ts', 'startup.spec.ts', 'notifications.spec.ts'], use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: '電腦', testMatch: ['desktop.spec.ts', 'notifications.spec.ts'], use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: [
      'D=$(mktemp -d)',
      'pnpm exec wrangler d1 migrations apply todolist-db --local --persist-to "$D"',
      // 推播金鑰每次產生新的，不需要本機的 .dev.vars
      `pnpm exec wrangler dev -c dist/todolist/wrangler.json --persist-to "$D" --port ${PORT} --var ALLOW_SIGNUP:true --var "VAPID_KEY:$(node scripts/vapid.mjs)"`,
    ].join(' && '),
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
})
