export type Weather = 'sun' | 'moon' | 'cloudSun' | 'cloudMoon' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'thunder'

/** Open-Meteo 的天氣代碼（WMO）對到要顯示的圖示；不認得的當晴天 */
export function weatherFromCode(code: number, isDay: boolean): Weather {
  if (code === 2) return isDay ? 'cloudSun' : 'cloudMoon'
  if (code === 3) return 'cloud'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 57) return 'drizzle'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'thunder'
  return isDay ? 'sun' : 'moon'
}

/** 直接從瀏覽器問，不經過 Worker：Workers 的對外 IP 是共用的，免費額度會被別人用掉 */
export async function fetchWeather({ latitude, longitude }: { latitude: number; longitude: number }): Promise<Weather> {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=weather_code,is_day`,
  )
  if (!res.ok) throw new Error(`天氣查詢失敗（HTTP ${res.status}）`)
  const { current } = (await res.json()) as { current: { weather_code: number; is_day: number } }
  return weatherFromCode(current.weather_code, current.is_day === 1)
}
