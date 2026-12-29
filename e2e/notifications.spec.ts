import { expect, test, type Page } from '@playwright/test'
import { setup } from './helpers'

test.beforeEach(({ page }) => setup(page))

/** 手機的帳號列在下方欄的「分類」裡 */
async function openSettings(page: Page, mobile: boolean) {
  if (mobile) await page.getByRole('button', { name: '分類', exact: true }).click()
  await page.getByRole('button', { name: /^設定/ }).filter({ visible: true }).click()
  return page.getByRole('dialog', { name: '設定' })
}

test('從頭像打開設定，改通知時段，重新整理後還在', async ({ page, isMobile }) => {
  await page.goto('/')
  let dialog = await openSettings(page, isMobile)
  await expect(dialog.getByLabel('時段 1', { exact: true })).toHaveValue('08:00')
  await dialog.getByLabel('時段 1', { exact: true }).fill('07:30')
  await dialog.getByRole('button', { name: '新增時段' }).click()
  await dialog.getByLabel('時段 2', { exact: true }).fill('21:00')
  await dialog.getByRole('button', { name: '儲存' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  dialog = await openSettings(page, isMobile)
  await expect(dialog.getByLabel('時段 2', { exact: true })).toHaveValue('21:00')
  await dialog.getByRole('button', { name: '刪除時段 1' }).click()
  await expect(dialog.getByLabel('時段 1', { exact: true })).toHaveValue('21:00')
  await expect(dialog.getByLabel('時段 2', { exact: true })).toHaveCount(0)
})

test('開關可以開啟和關閉這台裝置的通知', async ({ page, context, isMobile }) => {
  await context.grantPermissions(['notifications'])
  // 測試不連真的推播伺服器，只換掉瀏覽器跟它要訂閱的那一步
  await page.addInitScript(() => {
    let current: unknown = null
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    const keys = {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    }
    const subscription = { endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => ((current = null), true) }
    PushManager.prototype.subscribe = async () => (current = subscription) as unknown as PushSubscription
    PushManager.prototype.getSubscription = async () => current as PushSubscription | null
  })
  await page.goto('/')
  const dialog = await openSettings(page, isMobile)
  const toggle = dialog.getByRole('switch', { name: '在這台裝置接收通知' })
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(dialog.getByRole('button', { name: '傳送測試通知' })).toBeVisible()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  expect((await (await page.request.get('/api/notifications')).json()).endpoints).toEqual([])
})

test('收到推播會跳出通知', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications'])
  await page.goto('/')
  const cdp = await context.newCDPSession(page)
  const registrationId = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId)
    }),
  )
  await cdp.send('ServiceWorker.enable')
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
  })
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: baseURL!,
    registrationId: await registrationId,
    data: JSON.stringify({ title: '今天有 1 件事', body: '買菜' }),
  })
  const shown = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body]),
    )
  await expect.poll(shown).toEqual([['今天有 1 件事', '買菜']])
})

test('設定裡可以選天氣城市，也可以改回自動偵測，圖示馬上跟著換', async ({ page, isMobile }) => {
  // 只有高雄在下雨
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: { current: { weather_code: route.request().url().includes('latitude=22.6&') ? 61 : 0, is_day: 1 } },
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  const icon = (name: string) => page.locator(`a[href="#today"] svg.lucide-${name}`).filter({ visible: true })
  await page.goto('/')
  let dialog = await openSettings(page, isMobile)
  await expect(dialog.getByRole('combobox', { name: '天氣城市' })).toHaveValue('自動偵測')
  await expect(icon('sun')).toHaveCount(1)
  await dialog.getByRole('button', { name: '打開天氣城市選單' }).click()
  await page.getByRole('option', { name: '高雄市' }).click()
  await expect(icon('cloud-rain')).toHaveCount(1)

  await page.reload()
  await expect(icon('cloud-rain')).toHaveCount(1)
  dialog = await openSettings(page, isMobile)
  await expect(dialog.getByRole('combobox', { name: '天氣城市' })).toHaveValue('高雄市')
  await dialog.getByRole('button', { name: '打開天氣城市選單' }).click()
  await page.getByRole('option', { name: '自動偵測' }).click()
  await expect(icon('sun')).toHaveCount(1)
})
