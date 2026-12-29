import { Hono } from 'hono'
import type { AppEnv } from '../types'

/** 四捨五入到小數一位（約 10 公里），看天氣夠用，也不會把太細的位置傳出去 */
const coarse = (value: unknown) => {
  const n = typeof value === 'string' && value !== '' ? Number(value) : NaN
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null
}

export const locationRoute = new Hono<AppEnv>()
  // Cloudflare 依 IP 推估的大概位置，不用跟使用者要定位權限；推估不出來就回 null
  .get('/', (c) => {
    const cf = c.req.raw.cf
    const latitude = coarse(cf?.latitude)
    const longitude = coarse(cf?.longitude)
    return c.json(latitude === null || longitude === null ? null : { latitude, longitude })
  })
