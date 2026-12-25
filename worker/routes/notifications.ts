import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { DEFAULT_REMINDER_TIMES } from '../../shared/reminder'
import { pushDeviceSchema, pushEndpointSchema, reminderSchema } from '../../shared/schemas'
import { getDb } from '../db'
import { pushSubscriptions, settings } from '../db/schema'
import { loadReminder, pushTo, type ReminderSetting } from '../reminders'
import type { AppEnv } from '../types'
import { validate } from '../validate'
import { readVapidKey, vapidPublicKey } from '../webpush'
import { settingKey } from './settings'

async function readSetting(env: Env, userId: number) {
  const row = await getDb(env).select().from(settings).where(eq(settings.key, settingKey(userId, 'reminder'))).get()
  return row?.value as ReminderSetting | undefined
}

export const notificationsRoute = new Hono<AppEnv>()
  // publicKey 是 null：伺服器還沒設定 VAPID_KEY。endpoints：這個帳號有哪些裝置開了通知
  .get('/', async (c) => {
    const key = readVapidKey(c.env)
    const devices = await getDb(c.env)
      .select({ endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, c.var.userId))
    return c.json({
      publicKey: key && vapidPublicKey(key),
      times: (await readSetting(c.env, c.var.userId))?.times ?? DEFAULT_REMINDER_TIMES,
      endpoints: devices.map((d) => d.endpoint),
    })
  })

  .put('/times', validate('json', reminderSchema), async (c) => {
    const value = c.req.valid('json')
    await getDb(c.env)
      .insert(settings)
      .values({ key: settingKey(c.var.userId, 'reminder'), value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
    return c.json(value)
  })

  // 這台裝置開啟通知；第一次開的帳號順便存下預設時段
  .put('/device', validate('json', pushDeviceSchema), async (c) => {
    const { endpoint, keys, timezone } = c.req.valid('json')
    const device = { userId: c.var.userId, ...keys, origin: new URL(c.req.url).origin }
    const db = getDb(c.env)
    await db.batch([
      db
        .insert(pushSubscriptions)
        .values({ endpoint, ...device })
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: device }),
      db
        .insert(settings)
        .values({ key: settingKey(c.var.userId, 'reminder'), value: { times: DEFAULT_REMINDER_TIMES, timezone } })
        .onConflictDoNothing(),
    ])
    return c.json({ ok: true })
  })

  .delete('/device', validate('json', pushEndpointSchema), async (c) => {
    const { endpoint } = c.req.valid('json')
    await getDb(c.env)
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, c.var.userId)))
    return c.json({ ok: true })
  })

  // 馬上送一則到這台裝置，內容和真的通知一樣；今天沒事也會送，才知道有沒有通
  .post('/test', validate('json', pushEndpointSchema), async (c) => {
    const { endpoint } = c.req.valid('json')
    const device = await getDb(c.env)
      .select()
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, c.var.userId)))
      .get()
    if (!device) return c.json({ error: '這台裝置還沒開啟通知' }, 404)
    const timezone = (await readSetting(c.env, c.var.userId))?.timezone ?? 'Asia/Taipei'
    const reminder = (await loadReminder(c.env, c.var.userId, timezone, new Date())) ?? {
      title: '通知設定成功',
      body: '今天沒有要做的事',
    }
    if (!(await pushTo(c.env, device, reminder))) return c.json({ error: '通知送不出去，請關掉通知再重新開啟' }, 502)
    return c.json({ ok: true })
  })
