import { expect, it } from 'vitest'
import { buildReminder } from '../shared/reminder'
import type { Course, Habit, Task } from '../shared/types'
import { localNow } from '../worker/reminders'

const DATE = '2026-12-25' // 星期五
const task = (t: Partial<Task>) => ({ title: 't', date: DATE, startTime: null, done: false, ...t }) as Task
const habit = (h: Partial<Habit> & { logs?: string[] }) =>
  ({ name: 'h', frequency: 'daily', weekdays: 127, weeklyTarget: 3, archived: false, logs: [], ...h }) as Habit & { logs: string[] }
const course = {
  name: '微積分',
  location: 'A101',
  startDate: '2026-09-07',
  endDate: '2027-01-08',
  sessions: [{ weekday: 5, startTime: '09:10', endTime: '10:00' }],
} as Course

it('有時間的照先後排，再來是全天、逾期、習慣', () => {
  const tasks = [
    task({ title: '繳報告', date: '2026-12-20' }),
    task({ title: '買菜' }),
    task({ title: '開會', startTime: '14:00' }),
    task({ title: '做完了', done: true }),
    task({ title: '沒排日期', date: null }),
  ]
  expect(buildReminder({ tasks, courses: [course], habits: [habit({ name: '運動' })] }, DATE, '08:00')).toEqual({
    title: '今天有 5 件事',
    body: '09:10 微積分（A101）\n14:00 開會\n買菜\n逾期：繳報告\n習慣：運動',
  })
})

it('多天的任務在期間內每天都算今天，過了最後一天才逾期', () => {
  const tasks = [
    task({ title: '出差', date: '2026-12-24', endDate: '2026-12-26' }),
    task({ title: '展覽', date: '2026-12-20', endDate: '2026-12-24' }),
  ]
  expect(buildReminder({ tasks, courses: [], habits: [] }, DATE, '08:00')?.body).toBe('出差\n逾期：展覽')
})

it('沒事就不通知：課上完了、習慣打過卡、不是今天、這週做夠了', () => {
  const habits = [
    habit({ logs: [DATE] }),
    habit({ frequency: 'weekdays', weekdays: 1 << 1 }),
    habit({ frequency: 'weekly', weeklyTarget: 2, logs: ['2026-12-21', '2026-12-22'] }),
  ]
  expect(buildReminder({ tasks: [], courses: [course], habits }, DATE, '20:00')).toBeNull()
})

it('太多件、標題太長會截短，不超過推播的大小上限', () => {
  const r = buildReminder({ tasks: Array(20).fill(task({ title: '很'.repeat(200) })), courses: [], habits: [] }, DATE, '08:00')!
  expect(r.title).toBe('今天有 20 件事')
  expect(r.body.endsWith('還有 14 件')).toBe(true)
  expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(3900)
})

it('localNow 換成使用者時區的日期和時間', () => {
  const now = new Date('2026-12-24T16:05:00Z')
  expect(localNow(now, 'Asia/Taipei')).toEqual({ date: '2026-12-25', time: '00:05' })
  expect(localNow(now, 'America/New_York')).toEqual({ date: '2026-12-24', time: '11:05' })
})
