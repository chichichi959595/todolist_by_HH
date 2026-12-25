import { and, eq, gte, isNotNull, lte, sql } from 'drizzle-orm'
import { toDateStr, weekStart } from '../shared/habits'
import { buildReminder, type Reminder } from '../shared/reminder'
import { parseISO } from 'date-fns'
import { getDb } from './db'
import { courses, habitLogs, habits, pushSubscriptions, settings, tasks } from './db/schema'
import { readVapidKey, sendPush } from './webpush'

/** settings 表裡 '<userId>:reminder' 的內容 */
export type ReminderSetting = { times: string[]; timezone: string }
type Device = typeof pushSubscriptions.$inferSelect

/** 某個時區現在的日期和時間（Worker 自己的時區是 UTC） */
export function localNow(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export async function loadReminder(env: Env, userId: number, timezone: string, now: Date): Promise<Reminder | null> {
  const db = getDb(env)
  const { date, time } = localNow(now, timezone)
  const [taskRows, courseRows, habitRows, logRows] = await db.batch([
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.done, false), isNotNull(tasks.date), lte(tasks.date, date)))
      .orderBy(tasks.date, tasks.id),
    db
      .select()
      .from(courses)
      .where(and(eq(courses.userId, userId), lte(courses.startDate, date), gte(courses.endDate, date))),
    db.select().from(habits).where(and(eq(habits.userId, userId), eq(habits.archived, false))).orderBy(habits.sortOrder, habits.id),
    // 只需要這週的打卡
    db
      .select({ habitId: habitLogs.habitId, date: habitLogs.date })
      .from(habitLogs)
      .innerJoin(habits, eq(habits.id, habitLogs.habitId))
      .where(and(eq(habits.userId, userId), gte(habitLogs.date, toDateStr(weekStart(parseISO(date)))))),
  ])
  const withLogs = habitRows.map((h) => ({ ...h, logs: logRows.filter((l) => l.habitId === h.id).map((l) => l.date) }))
  return buildReminder({ tasks: taskRows, courses: courseRows, habits: withLogs }, date, time)
}

/** 送到一台裝置，回傳有沒有成功；瀏覽器已經取消訂閱的裝置順便刪掉 */
export async function pushTo(env: Env, device: Device, reminder: Reminder) {
  const key = readVapidKey(env)
  if (!key) return false
  const res = await sendPush(device, JSON.stringify(reminder), key, device.origin)
  if (res.ok) return true
  if (res.status === 404 || res.status === 410) {
    await getDb(env).delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, device.endpoint))
  } else {
    console.error('推播失敗', res.status, await res.text())
  }
  return false
}

/** 找出「現在這一分鐘」是通知時段的帳號，把今天要做的事送到他的每台裝置 */
export async function sendReminders(env: Env, now: Date) {
  if (!readVapidKey(env)) return
  const rows = await getDb(env)
    .select({ device: pushSubscriptions, setting: settings.value })
    .from(pushSubscriptions)
    .innerJoin(settings, eq(settings.key, sql`${pushSubscriptions.userId} || ':reminder'`))

  const due = new Map<number, { timezone: string; devices: Device[] }>()
  for (const { device, setting } of rows) {
    const { times, timezone } = setting as ReminderSetting
    if (!times.includes(localNow(now, timezone).time)) continue
    const user = due.get(device.userId) ?? { timezone, devices: [] }
    user.devices.push(device)
    due.set(device.userId, user)
  }

  // 一個人或一台裝置失敗，不影響其他的
  const results = await Promise.allSettled(
    [...due].map(async ([userId, { timezone, devices }]) => {
      const reminder = await loadReminder(env, userId, timezone, now)
      if (!reminder) return
      const sent = await Promise.allSettled(devices.map((d) => pushTo(env, d, reminder)))
      for (const r of sent) if (r.status === 'rejected') console.error('推播失敗', r.reason)
    }),
  )
  for (const r of results) if (r.status === 'rejected') console.error('產生通知失敗', r.reason)
}
