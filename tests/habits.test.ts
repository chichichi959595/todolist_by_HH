import { describe, expect, it } from 'vitest'
import { computeHabitStats } from '../shared/habits'

const daily = { frequency: 'daily' as const, weekdays: 127, weeklyTarget: 3 }
// 2026-12-23 是星期三
const TODAY = '2026-12-23'

describe('computeHabitStats', () => {
  it('沒有紀錄全部是 0', () => {
    expect(computeHabitStats(daily, [], TODAY)).toEqual({ currentStreak: 0, longestStreak: 0, total: 0, thisWeek: 0 })
  })

  it('每天：今天還沒打卡不算中斷', () => {
    const stats = computeHabitStats(daily, ['2026-12-20', '2026-12-21', '2026-12-22'], TODAY)
    expect(stats).toEqual({ currentStreak: 3, longestStreak: 3, total: 3, thisWeek: 2 })
  })

  it('每天：漏一天就重算，最長紀錄保留', () => {
    const stats = computeHabitStats(daily, ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-22', TODAY], TODAY)
    expect(stats).toMatchObject({ currentStreak: 2, longestStreak: 3 })
  })

  it('指定星期：沒排定的日子跳過', () => {
    // 星期一、三、五
    const habit = { ...daily, frequency: 'weekdays' as const, weekdays: 0b0101010 }
    expect(computeHabitStats(habit, ['2026-12-18', '2026-12-21', TODAY], TODAY).currentStreak).toBe(3)
    expect(computeHabitStats(habit, ['2026-12-18', TODAY], TODAY).currentStreak).toBe(1)
  })

  it('每週 N 次：看達標的週數，本週還沒達標不算中斷', () => {
    const habit = { ...daily, frequency: 'weekly' as const, weeklyTarget: 2 }
    const logs = ['2026-12-07', '2026-12-08', '2026-12-14', '2026-12-20', '2026-12-21']
    expect(computeHabitStats(habit, logs, TODAY)).toMatchObject({ currentStreak: 2, longestStreak: 2, thisWeek: 1 })
  })
})
