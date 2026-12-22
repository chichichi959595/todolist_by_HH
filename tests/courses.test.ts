import { describe, expect, it } from 'vitest'
import { courseOccurrences, findCourseConflict, semesterWeek } from '../shared/courses'
import type { Course } from '../shared/types'

const course = (over: Partial<Course> = {}): Course => ({
  id: 1,
  name: '微積分',
  location: '',
  color: '#000000',
  sessions: [{ weekday: 1, startTime: '09:10', endTime: '10:00' }],
  startDate: '2026-09-07',
  endDate: '2027-01-08',
  createdAt: '',
  ...over,
})

describe('semesterWeek', () => {
  // 2026-09-09 是星期三
  const semester = { startDate: '2026-09-09', endDate: '2027-01-08' }

  it.each([
    ['2026-09-06', null], // 開學前一週的星期日
    ['2026-09-07', 1], // 開學那週的星期一，還沒開學也算第 1 週
    ['2026-09-13', 1],
    ['2026-09-14', 2],
    ['2026-12-23', 16], // 跨月
    ['2027-01-10', 18], // 跨年，學期結束那週的星期日
    ['2027-01-11', null],
  ])('%s → %s', (date, week) => {
    expect(semesterWeek(semester, date)).toBe(week)
  })
})

describe('findCourseConflict', () => {
  it('同一天時間重疊就是衝堂', () => {
    const other = course({ name: '物理', sessions: [{ weekday: 1, startTime: '09:30', endTime: '11:00' }] })
    expect(findCourseConflict(course(), [other])).toContain('物理')
  })

  it('前後相連、不同天、期間不重疊都不算', () => {
    expect(
      findCourseConflict(course(), [
        course({ sessions: [{ weekday: 1, startTime: '10:00', endTime: '11:00' }] }),
        course({ sessions: [{ weekday: 2, startTime: '09:10', endTime: '10:00' }] }),
        course({ startDate: '2027-02-01', endDate: '2027-06-30' }),
      ]),
    ).toBeNull()
  })

  it('自己的時段互相重疊也擋', () => {
    const session = { weekday: 1, startTime: '09:10', endTime: '10:00' }
    expect(findCourseConflict(course({ sessions: [session, session] }), [])).toContain('上課時間重複')
  })
})

it('courseOccurrences 只展開有效期間內的課', () => {
  const dates = courseOccurrences([course({ endDate: '2026-09-14' })], '2026-08-31', '2026-09-30').map((o) => o.date)
  expect(dates).toEqual(['2026-09-07', '2026-09-14'])
})
