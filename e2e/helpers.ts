import { expect, type Page } from '@playwright/test'

/** 測試裡的「現在」：2026-12-25（五）早上十點 */
export const NOW = new Date('2026-12-25T10:00:00+08:00')

export const view = (page: Page) => page.locator('.fc-toolbar-title')
/** 日曆旁邊（手機是下面）那天的清單 */
export const dayPanel = (page: Page) => page.getByRole('region', { name: '這天的資訊' })

/** 每個測試各自註冊一個新帳號，互不影響；放好 12/25 的三個任務 */
export async function setup(page: Page) {
  await page.clock.setFixedTime(NOW)
  // 測試不連外面的天氣服務；要測天氣的自己再蓋掉
  await page.route('https://api.open-meteo.com/**', (route) => route.abort())
  const email = `e2e-${crypto.randomUUID()}@example.com`
  const register = await page.request.post('/api/auth/register', { data: { email, password: 'testtest1' } })
  expect(register.ok(), await register.text()).toBe(true)
  for (const data of [
    { title: '全天任務', date: '2026-12-25' },
    { title: '早上任務', date: '2026-12-25', startTime: '10:00', endTime: '11:00' },
    { title: '標題很長很長很長很長很長很長很長很長很長的任務', date: '2026-12-25', startTime: '14:00', endTime: '16:30' },
  ]) {
    expect((await page.request.post('/api/tasks', { data })).ok()).toBe(true)
  }
}

export async function openCalendar(page: Page, mode: string) {
  await page.addInitScript((m) => localStorage.setItem('calendar.view', m), mode)
  await page.goto('/#calendar')
  await expect(dayPanel(page).getByRole('listitem')).toHaveCount(3)
}

/** 真的觸控（不是滑鼠），瀏覽器會照 touch-action 決定要捲動還是交給程式 */
export async function touchSwipe(page: Page, from: [number, number], to: [number, number], ms = 150) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const steps = 8
  await send('touchStart', [{ x: from[0], y: from[1] }])
  for (let i = 1; i <= steps; i++) {
    const at = (a: number, b: number) => a + ((b - a) * i) / steps
    await send('touchMove', [{ x: at(from[0], to[0]), y: at(from[1], to[1]) }])
    await new Promise((r) => setTimeout(r, ms / steps))
  }
  await send('touchEnd', [])
  await cdp.detach()
}
