import { expect, it } from 'vitest'
import { isOvernight, taskTimeLabel } from '../src/lib/taskTime'

it.each([
  [null, null, false, ''],
  ['09:00', null, false, '09:00'],
  ['09:00', '10:30', false, '09:00–10:30'],
  ['22:00', '02:00', true, '22:00–隔天 02:00'],
  ['22:00', '00:00', true, '22:00–隔天 00:00'],
])('%s–%s', (startTime, endTime, overnight, label) => {
  expect(isOvernight({ startTime, endTime })).toBe(overnight)
  expect(taskTimeLabel({ startTime, endTime })).toBe(label)
})
