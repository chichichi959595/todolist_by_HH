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

test('快速新增：Tab 往下加一格，一次存成今天全天的任務', async ({ page }) => {
  await page.goto('/#today')
  await page.getByRole('button', { name: '快速新增' }).filter({ visible: true }).click()
  const dialog = page.getByRole('dialog')
  const inputs = dialog.getByRole('textbox')
  await expect(inputs.first()).toBeFocused()
  await page.keyboard.type('第一件')
  // 注音選字時的 Enter 不能換格
  await inputs.first().dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await expect(inputs).toHaveCount(1)
  await page.keyboard.press('Tab')
  await expect(inputs.nth(1)).toBeFocused()
  await page.keyboard.type('第二件')
  await page.keyboard.press('Tab')
  await expect(inputs.nth(2)).toBeFocused()
  // 空的那格按 Tab 不再加，跳到新增
  await page.keyboard.press('Tab')
  await expect(inputs).toHaveCount(3)
  await expect(dialog.getByRole('button', { name: '新增 2 項' })).toBeFocused()
  await page.screenshot({ path: test.info().outputPath('quick-add.png') })
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: /第一件|第二件/ })).toHaveCount(2)

  const tasks = (await (await page.request.get('/api/tasks/today?date=2026-12-25')).json()) as Record<string, unknown>[]
  const added = tasks.filter((t) => /^第.件$/.test(String(t.title)))
  expect(added.map((t) => [t.title, t.date, t.startTime, t.categoryId, t.priority])).toEqual([
    ['第一件', '2026-12-25', null, null, 0],
    ['第二件', '2026-12-25', null, null, 0],
  ])

  // 只有今日任務才有這顆按鈕
  await page.getByRole('button', { name: /今日習慣/ }).click()
  await expect(page.getByRole('button', { name: '快速新增' })).toHaveCount(0)
})

test('快速新增存到一半失敗，只留下沒存到的，再按一次不會重複', async ({ page }) => {
  await page.goto('/#today')
  await page.getByRole('button', { name: '快速新增' }).filter({ visible: true }).click()
  const dialog = page.getByRole('dialog')
  await page.keyboard.type('會成功')
  await page.keyboard.press('Tab')
  await page.keyboard.type('先失敗')
  await page.route('**/api/tasks', (route) =>
    route.request().postDataJSON()?.title === '先失敗' ? route.abort() : route.continue(),
  )
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog.getByRole('textbox')).toHaveCount(1)
  await expect(dialog.getByRole('textbox')).toHaveValue('先失敗')
  await page.unroute('**/api/tasks')
  await dialog.getByRole('button', { name: '新增 1 項' }).click()
  await expect(dialog).toHaveCount(0)
  const tasks = (await (await page.request.get('/api/tasks/today?date=2026-12-25')).json()) as { title: string }[]
  expect(tasks.filter((t) => ['會成功', '先失敗'].includes(t.title))).toHaveLength(2)
})

test('「今天」的圖示跟著天氣換，查不到就維持太陽、不跳錯誤', async ({ page }) => {
  await page.route('**/api/location', (route) => route.fulfill({ json: { latitude: 25, longitude: 121.5 } }))
  const today = page.locator('aside a[href="#today"]')
  const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('open-meteo'))
  await page.goto('/#today')
  await failed
  // 失敗會重試一次，等第二次也失敗
  await page.waitForEvent('requestfailed', (r) => r.url().includes('open-meteo'))
  await expect(today.locator('svg.lucide-sun')).toBeVisible()
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)

  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({ json: { current: { weather_code: 61, is_day: 1 } }, headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.reload()
  await expect(today.locator('svg.lucide-cloud-rain')).toBeVisible()
})

test('在習慣頁切到星期一按新增，預設就是指定星期、只勾星期一', async ({ page }) => {
  await page.goto('/#habits')
  await page.getByRole('radiogroup', { name: '星期' }).filter({ visible: true }).getByRole('radio', { name: '一' }).click()
  // 側邊欄也有一顆全域的「習慣」，這裡要按的是習慣頁自己的
  await page.getByRole('button', { name: '新增習慣' }).filter({ hasText: '新增習慣' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '指定星期' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('group', { name: '星期' }).locator('[aria-pressed="true"]')).toHaveText(['一'])
})

test('在習慣頁切到星期一按側邊欄的「習慣」，也預設星期一；其他頁預設每天', async ({ page }) => {
  const add = page.getByRole('complementary').getByRole('button', { name: '新增習慣' })
  const dialog = page.getByRole('dialog')
  await page.goto('/#habits')
  const week = page.getByRole('radiogroup', { name: '星期' }).filter({ visible: true })
  await week.getByRole('radio', { name: '一' }).click()
  await add.click()
  await expect(dialog.getByRole('button', { name: '指定星期' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('group', { name: '星期' }).locator('[aria-pressed="true"]')).toHaveText(['一'])
  await dialog.getByRole('button', { name: '取消' }).click()

  await page.goto('/#today')
  await add.click()
  await expect(dialog.getByRole('button', { name: '每天' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: '取消' }).click()

  // 離開再回來，從今天（星期五）開始
  await page.goto('/#habits')
  await expect(week.getByRole('radio', { name: '五' })).toBeChecked()
})

test('側邊欄的分類旁邊顯示未完成任務數，勾掉任務就跟著減少', async ({ page }) => {
  const category = await (await page.request.post('/api/categories', { data: { name: '工作' } })).json()
  for (const title of ['開會', '寫報告']) {
    expect((await page.request.post('/api/tasks', { data: { title, categoryId: category.id } })).ok()).toBe(true)
  }
  await page.goto(`/#category-${category.id}`)
  const nav = page.getByRole('navigation', { name: '分類' }).filter({ visible: true })
  await expect(nav.getByRole('button', { name: '工作 2 個未完成' })).toBeVisible()
  await expect(nav.getByRole('button', { name: '未分類 3 個未完成' })).toBeVisible()

  await page.getByRole('checkbox', { name: /開會/ }).click()
  await expect(nav.getByRole('button', { name: '工作 1 個未完成' })).toBeVisible()
})

test('編輯分類可以換圖示，重新整理後還在', async ({ page }) => {
  const category = await (await page.request.post('/api/categories', { data: { name: '工作' } })).json()
  await page.goto(`/#category-${category.id}`)
  const nav = page.getByRole('navigation', { name: '分類' }).filter({ visible: true })
  await expect(nav.locator('.lucide-folder')).toBeVisible()
  await page.getByRole('button', { name: /編輯/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: '程式碼' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click()
  await expect(nav.locator('.lucide-code')).toBeVisible()
  await page.reload()
  await expect(nav.locator('.lucide-code')).toBeVisible()
})

test('滑到一個分類上，它的圖示顯示自己的顏色，其他分類的灰色變淺', async ({ page }) => {
  for (const [name, icon] of [['工作', 'briefcase'], ['筆記', 'notes']])
    await page.request.post('/api/categories', { data: { name, icon, color: '#ef4444' } })
  await page.goto('/#today')
  const nav = page.getByRole('navigation', { name: '分類' }).filter({ visible: true })
  const color = (icon: string) => nav.locator(`.lucide-${icon}`).evaluate((el) => getComputedStyle(el).color)
  await expect(nav.locator('.lucide-notebook-pen')).toBeVisible()
  const gray = await color('notebook-pen')
  expect(await color('briefcase')).toBe(gray)

  await nav.getByRole('button', { name: '工作' }).hover()
  await expect(nav.locator('.lucide-briefcase')).toHaveCSS('color', 'rgb(239, 68, 68)')
  await expect.poll(() => color('notebook-pen')).not.toBe(gray)
  await expect.poll(() => color('inbox')).not.toBe(gray)

  await page.mouse.move(900, 500)
  await expect.poll(() => color('briefcase')).toBe(gray)
  await expect.poll(() => color('notebook-pen')).toBe(gray)
})

test('圖示平常是細的，滑過或選到的那一項才變粗', async ({ page }) => {
  await page.request.post('/api/categories', { data: { name: '工作', icon: 'briefcase', color: '#ef4444' } })
  await page.goto('/#today')
  const nav = page.getByRole('navigation', { name: '分類' }).filter({ visible: true })
  const icon = nav.locator('.lucide-briefcase')
  await expect(icon).toHaveCSS('stroke-width', '2px')

  await nav.getByRole('button', { name: '工作' }).hover()
  await expect(icon).toHaveCSS('stroke-width', '2.5px')
  await expect(nav.locator('.lucide-inbox')).toHaveCSS('stroke-width', '2px')
  await page.mouse.move(900, 500)
  await expect(icon).toHaveCSS('stroke-width', '2px')

  await nav.getByRole('button', { name: '工作' }).click()
  await page.mouse.move(900, 500)
  await expect(page).toHaveURL(/#category-/)
  await expect(icon).toHaveCSS('stroke-width', '2.5px')
})

test('數字的框跟著滑鼠走，離開清單後回到選到的那一類', async ({ page }) => {
  for (const name of ['工作', '筆記']) {
    const res = await page.request.post('/api/categories', { data: { name, icon: 'folder', color: '#ef4444' } })
    const { id } = await res.json()
    await page.request.post('/api/tasks', { data: { title: `${name}的任務`, categoryId: id } })
  }
  await page.goto('/#today')
  const nav = page.getByRole('navigation', { name: '分類' }).filter({ visible: true })
  const row = (name: string) => nav.getByRole('button', { name })
  const box = (name: string) => row(name).getByText('個未完成').locator('..')
  const none = 'rgba(0, 0, 0, 0)'

  await row('工作').click()
  await page.mouse.move(900, 500)
  await expect(box('工作')).not.toHaveCSS('background-color', none)
  await expect(box('筆記')).toHaveCSS('background-color', none)

  await row('筆記').hover()
  await expect(box('筆記')).not.toHaveCSS('background-color', none)
  await expect(box('工作')).toHaveCSS('background-color', none)

  await page.mouse.move(900, 500)
  await expect(box('工作')).not.toHaveCSS('background-color', none)
  await expect(box('筆記')).toHaveCSS('background-color', none)
})
