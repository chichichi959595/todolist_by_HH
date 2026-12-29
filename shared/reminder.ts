import { parseISO } from 'date-fns'
import { courseOccurrences } from './courses'
import { computeHabitStats, isScheduled } from './habits'
import { isOnDay, isPast } from './tasks'
import type { Course, Habit, Task } from './types'

export const DEFAULT_REMINDER_TIMES = ['08:00']
export const MAX_REMINDER_TIMES = 6

export interface Reminder {
  title: string
  body: string
}

// 推播一次最多約 3900 bytes，所以限制行數和每行長度
const MAX_LINES = 6
const MAX_CHARS = 60

/**
 * 通知的內容：今天還沒做完的任務、還沒下課的課、逾期的任務、還沒打卡的習慣。
 * 都沒有就回 null。date、time 是使用者當地的現在
 */
export function buildReminder(
  { tasks, courses, habits }: { tasks: Task[]; courses: Course[]; habits: (Habit & { logs: string[] })[] },
  date: string,
  time: string,
): Reminder | null {
  const open = tasks.filter((t) => !t.done && t.date !== null)
  const today = open.filter((t) => isOnDay(t, date))

  // 有時間的任務和課排在一起，照時間先後
  const timed = [
    ...today.filter((t) => t.startTime).map((t) => ({ at: t.startTime!, text: t.title })),
    ...courseOccurrences(courses, date, date)
      .filter((o) => o.session.endTime > time)
      .map((o) => ({
        at: o.session.startTime,
        text: o.course.location ? `${o.course.name}（${o.course.location}）` : o.course.name,
      })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  const habitsLeft = habits.filter(
    (h) =>
      !h.archived &&
      isScheduled(h, parseISO(date)) &&
      !h.logs.includes(date) &&
      // 每週 N 次的習慣，這週做夠了就不用再提醒
      !(h.frequency === 'weekly' && computeHabitStats(h, h.logs, date).thisWeek >= h.weeklyTarget),
  )

  const lines = [
    ...timed.map((x) => `${x.at} ${x.text}`),
    ...today.filter((t) => !t.startTime).map((t) => t.title),
    ...open.filter((t) => isPast(t, date)).map((t) => `逾期：${t.title}`),
    ...habitsLeft.map((h) => `習慣：${h.name}`),
  ]
  if (lines.length === 0) return null

  const shown = lines.slice(0, MAX_LINES).map((l) => (l.length > MAX_CHARS ? `${l.slice(0, MAX_CHARS)}…` : l))
  if (lines.length > MAX_LINES) shown.push(`還有 ${lines.length - MAX_LINES} 件`)
  return { title: `今天有 ${lines.length} 件事`, body: shown.join('\n') }
}
