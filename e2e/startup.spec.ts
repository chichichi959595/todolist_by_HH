import { expect, test } from '@playwright/test'
import { setup } from './helpers'

const saved = () => localStorage.getItem('query-cache')

test('再次打開時，不用等伺服器就先顯示上次的資料', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await expect(page.getByText('早上任務').first()).toBeVisible()
  await expect.poll(() => page.evaluate(saved)).toContain('早上任務')

  // API 全部卡住，畫面還是要出來
  let release = () => {}
  const gate = new Promise<void>((r) => (release = r))
  await page.route('**/api/**', async (route) => {
    await gate
    await route.continue()
  })
  // 期間別的裝置加了一個任務
  await page.request.post('/api/tasks', { data: { title: '別處新增的', date: '2026-12-25' } })
  await page.reload()
  await expect(page.getByText('早上任務').first()).toBeVisible()
  await expect(page.getByText('別處新增的')).toHaveCount(0)
  release()
  await expect(page.getByText('別處新增的').first()).toBeVisible()
})

test('登入已經失效時，回到登入頁並刪掉存著的資料', async ({ page, context }) => {
  await setup(page)
  await page.goto('/')
  await expect.poll(() => page.evaluate(saved)).toContain('早上任務')
  await context.clearCookies()
  await page.reload()
  await expect(page.getByLabel('密碼')).toBeVisible()
  await expect.poll(() => page.evaluate(saved)).toBeNull()
})

test('帶 hash 的檔案長期快取，首頁不會', async ({ page, request }) => {
  await page.goto('/')
  const src = await page.locator('script[type=module]').getAttribute('src')
  expect((await request.get(src!)).headers()['cache-control']).toContain('immutable')
  expect((await request.get('/')).headers()['cache-control']).not.toContain('immutable')
  // 不存在的檔案不能拿到首頁，更不能被長期快取
  const gone = await request.get('/assets/gone.js')
  expect(gone.status()).toBe(404)
  expect(gone.headers()['cache-control'] ?? '').not.toContain('immutable')
})
