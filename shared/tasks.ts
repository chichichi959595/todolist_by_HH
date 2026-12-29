import type { Task } from './types'

/** 任務的最後一天：多天的是結束日期，其他就是當天 */
export const lastDay = (t: Pick<Task, 'date' | 'endDate'>) => t.endDate ?? t.date

/** 這一天有沒有在任務的期間內（頭尾都算） */
export const isOnDay = (t: Pick<Task, 'date' | 'endDate'>, day: string) =>
  t.date !== null && t.date <= day && day <= lastDay(t)!

/** 整段都過了才算逾期；多天的任務還在期間內就不算 */
export const isPast = (t: Pick<Task, 'date' | 'endDate'>, day: string) => t.date !== null && lastDay(t)! < day
