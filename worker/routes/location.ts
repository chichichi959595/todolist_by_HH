import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { CITIES } from '../../shared/cities'
import type { WeatherCityInput } from '../../shared/schemas'
import { getDb } from '../db'
import { settings } from '../db/schema'
import type { AppEnv } from '../types'
import { settingKey } from './settings'

/** 四捨五入到小數一位（約 10 公里），看天氣夠用，也不會把太細的位置傳出去 */
const coarse = (value: unknown) => {
  const n = typeof value === 'string' && value !== '' ? Number(value) : NaN
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null
}

export const locationRoute = new Hono<AppEnv>()
  // 設定裡選了城市就用那個城市；沒選就用 Cloudflare 依 IP 推估的大概位置（不用跟使用者要定位權限），推估不出來回 null
  .get('/', async (c) => {
    const row = await getDb(c.env).select().from(settings).where(eq(settings.key, settingKey(c.var.userId, 'weatherCity'))).get()
    const saved = (row?.value as WeatherCityInput | undefined)?.city
    const city = CITIES.find((x) => x.id === saved)
    if (city) return c.json({ latitude: city.latitude, longitude: city.longitude })

    const cf = c.req.raw.cf
    const latitude = coarse(cf?.latitude)
    const longitude = coarse(cf?.longitude)
    return c.json(latitude === null || longitude === null ? null : { latitude, longitude })
  })
