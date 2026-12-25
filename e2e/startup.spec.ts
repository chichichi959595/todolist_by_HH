import { expect, test } from '@playwright/test'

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
