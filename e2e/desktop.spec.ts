import { expect, test } from '@playwright/test'
import { dayPanel, openCalendar, setup } from './helpers'

test.beforeEach(({ page }) => setup(page))

// 改手機版時不小心動到電腦版，這裡會先發現
test('電腦版日曆保留檢視切換、顯示課表和新增任務，沒有套到手機版的東西', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  await expect(page.locator('.fc-dayGridMonth-view')).toBeVisible()
  await expect(page.locator('.month-scroller')).toHaveCount(0)
  await expect(page.getByText('顯示課表').filter({ visible: true })).toHaveCount(1)
  await expect(dayPanel(page).getByRole('button', { name: '新增任務' })).toHaveText('新增任務')

  // 清單在日曆右邊，不是下面
  const calendar = (await page.locator('.fc').boundingBox())!
  expect((await dayPanel(page).boundingBox())!.x).toBeGreaterThanOrEqual(calendar.x + calendar.width)

  const modes = page.getByLabel('日曆檢視').filter({ visible: true })
  for (const [label, shown] of [['日', 'timeGridDay'], ['週', 'timeGridWeek'], ['清單', 'listWeek'], ['月', 'dayGridMonth']]) {
    await modes.getByRole('radio', { name: label, exact: true }).click()
    await expect(page.locator(`.fc-${shown}-view`)).toBeVisible()
  }
})

test('App 開著跨過午夜，今天頁會自己換到新的一天', async ({ page }) => {
  await page.goto('/#today')
  await expect(page.getByText('早上任務').first()).toBeVisible()
  await page.request.post('/api/tasks', { data: { title: '隔天的任務', date: '2026-12-26' } })
  await expect(page.getByText('隔天的任務')).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2026-12-26T00:01:00+08:00'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByText('隔天的任務').first()).toBeVisible()
})
