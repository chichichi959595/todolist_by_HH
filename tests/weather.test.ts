import { expect, it } from 'vitest'
import { weatherFromCode } from '../src/lib/weather'

it('天氣代碼對到圖示，晴和多雲分白天晚上', () => {
  expect([0, 1, 2].map((c) => weatherFromCode(c, true))).toEqual(['sun', 'sun', 'cloudSun'])
  expect([0, 1, 2].map((c) => weatherFromCode(c, false))).toEqual(['moon', 'moon', 'cloudMoon'])
  expect([3, 45, 51, 61, 80, 71, 85, 95, 99].map((c) => weatherFromCode(c, true))).toEqual([
    'cloud', 'fog', 'drizzle', 'rain', 'rain', 'snow', 'snow', 'thunder', 'thunder',
  ])
})
