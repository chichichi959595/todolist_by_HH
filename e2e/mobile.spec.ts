import { expect, test } from '@playwright/test'
import { dayPanel, openCalendar, setup, touchSwipe, view } from './helpers'

test.beforeEach(({ page }) => setup(page))

test('月曆左右滑一次換一個月，連續快滑不會漏', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  await expect(view(page)).toHaveText('2026年12月')
  await touchSwipe(page, [330, 300], [80, 300])
  await expect(view(page)).toHaveText('2027年1月')
  // 滑到一半的觸控被瀏覽器取消過，三次只換了兩個月
  for (let i = 0; i < 3; i++) await touchSwipe(page, [330, 300], [80, 300], 60)
  await expect(view(page)).toHaveText('2027年4月')
  // 動畫還沒跑完就馬上往回滑，也要有反應
  await touchSwipe(page, [80, 300], [330, 300])
  await expect(view(page)).toHaveText('2027年3月')
})

test('換到別的月份，下面那天的任務不會變少', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '下個月' }).click()
  await expect(view(page)).toHaveText('2027年6月')
  await page.waitForLoadState('networkidle')
  await expect(dayPanel(page).getByRole('heading')).toHaveText('12月25日 星期五')
  await expect(dayPanel(page).getByRole('listitem')).toHaveCount(3)
})

test('月曆上下滑是連續的日期，不會捲到整頁，也不會選到日期', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  const scroller = page.locator('.month-scroller')
  const before = await scroller.evaluate((el) => el.scrollTop)
  await touchSwipe(page, [200, 400], [200, 180])
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(before)
  await expect(scroller.getByText('1月', { exact: true })).toBeVisible()
  await expect(scroller.locator('.fc-day-other')).toHaveCount(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(dayPanel(page).getByRole('heading')).toHaveText('12月25日 星期五')
})

test('按「今天」是滑過去，不是瞬間跳，離很遠也會到', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  const scroller = page.locator('.month-scroller')
  const home = await scroller.evaluate((el) => el.scrollTop)
  for (const [button, months] of [['下個月', 1], ['上個月', 1], ['下個月', 10]] as const) {
    for (let i = 0; i < months; i++) await page.getByRole('button', { name: button }).click()
    await scroller.evaluate((el) => {
      const seen: number[] = []
      el.addEventListener('scroll', () => seen.push(el.scrollTop))
      Object.assign(window, { seen })
    })
    await page.getByRole('button', { name: '今天', exact: true }).click()
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(home)
    // 對齊這個月：標題正確、其他月份變淡
    await expect(view(page)).toHaveText('2026年12月')
    await expect(scroller.locator('.fc-day-other').first()).toBeAttached()
    // 中間經過很多位置，才是滑過去
    expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen.length)).toBeGreaterThan(5)
  }
})

test('下方按鈕輪流切換四種檢視，每個任務只佔一行', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  for (const row of await dayPanel(page).getByRole('listitem').all()) {
    expect((await row.boundingBox())!.height).toBeLessThanOrEqual(36)
  }
  await expect(page.getByText('顯示課表').filter({ visible: true })).toHaveCount(0)
  const next = page.getByRole('navigation', { name: '主要頁面' }).locator('a[href="#calendar"]').filter({ visible: true })
  for (const shown of ['.fc-listWeek-view', '.fc-timeGridDay-view', '.fc-timeGridWeek-view', '.month-scroller']) {
    await next.click()
    await expect(page.locator(shown)).toBeVisible()
  }
})

test('點下拉選單不會跳出手機鍵盤', async ({ page }) => {
  await openCalendar(page, 'dayGridMonth')
  await dayPanel(page).getByRole('button', { name: '新增任務' }).click()
  const boxes = page.getByRole('dialog').getByRole('combobox')
  await expect(boxes.first()).toBeVisible()
  for (const box of await boxes.all()) await expect(box).toHaveAttribute('inputmode', 'none')
})

test('手機版快速新增在今日任務標題旁邊，Enter 往下加一格', async ({ page }) => {
  await page.goto('/#today')
  await page.getByRole('button', { name: '快速新增' }).filter({ visible: true }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox').first()).toBeFocused()
  await page.keyboard.type('買菜')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('textbox').nth(1)).toBeFocused()
  await page.keyboard.type('洗衣服')
  await page.screenshot({ path: test.info().outputPath('quick-add.png') })
  await dialog.getByRole('button', { name: '新增 2 項' }).tap()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: /買菜|洗衣服/ })).toHaveCount(2)
  await page.screenshot({ path: test.info().outputPath('list.png') })
})
