import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import app from '../worker/index'

// 每次跑都用全新、只在記憶體裡的 D1，套上真正的 migration；不會碰到本機開發的資料
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>
let env: Env

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({ persist: false })
  env = { ...proxy.env, ALLOW_SIGNUP: 'true' } as unknown as Env
  const dir = join(import.meta.dirname, '../drizzle')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const statements = readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')
    // 一個檔裡可能沒有 breakpoint 分隔，所以再照分號切
    for (const sql of statements.flatMap((s) => s.split(/;\s*(?:\n|$)/)).filter((s) => s.trim())) {
      await env.DB.prepare(sql).run()
    }
  }
}, 30_000)

afterAll(() => proxy?.dispose())

type Result = { status: number; body: any; cookie: string }

async function call(method: string, path: string, body?: unknown, cookie = ''): Promise<Result> {
  const res = await app.request(
    `http://localhost/api${path}`,
    {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    },
    env,
  )
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}

let n = 0
/** 註冊一個新帳號，回傳帶著它的登入狀態打 API 的函式 */
async function newUser() {
  const email = `user${++n}@example.com`
  const { status, cookie } = await call('POST', '/auth/register', { email, password: 'password1' })
  expect(status).toBe(201)
  return { email, api: (method: string, path: string, body?: unknown) => call(method, path, body, cookie) }
}

describe('登入', () => {
  it('沒登入拿不到資料', async () => {
    for (const path of ['/tasks/uncategorized', '/courses', '/categories', '/settings/semester', '/habits?today=2026-12-23'])
      expect((await call('GET', path)).status, path).toBe(401)
  })

  it('密碼錯 10 次後先擋住', async () => {
    const { email } = await newUser()
    // 測試裡沒有 cf-connecting-ip，IP 都算 'local'，所以這個案例結束後要清掉計數
    for (let i = 0; i < 10; i++)
      expect((await call('POST', '/auth/login', { email, password: 'wrong-password' })).status).toBe(401)
    expect((await call('POST', '/auth/login', { email, password: 'password1' })).status).toBe(429)
    await env.DB.prepare('DELETE FROM auth_attempts').run()
    expect((await call('POST', '/auth/login', { email, password: 'password1' })).status).toBe(200)
  })

  it('登入時清掉過期的登入和失敗紀錄，有效的留著', async () => {
    const { email, api } = await newUser()
    const past = '2020-01-01T00:00:00.000Z'
    await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) SELECT 'old', id, ? FROM users LIMIT 1").bind(past).run()
    await env.DB.prepare("INSERT INTO auth_attempts (key, count, reset_at) VALUES ('ip:old', 3, ?)").bind(past).run()
    await call('POST', '/auth/login', { email, password: 'password1' })
    expect(await env.DB.prepare("SELECT 1 FROM sessions WHERE id = 'old'").first()).toBeNull()
    expect(await env.DB.prepare("SELECT 1 FROM auth_attempts WHERE key = 'ip:old'").first()).toBeNull()
    expect((await api('GET', '/courses')).status).toBe(200)
  })
})

it('看不到、改不到別的帳號的資料', async () => {
  const a = await newUser()
  const b = await newUser()
  const category = (await a.api('POST', '/categories', { name: 'A 的分類' })).body
  const task = (await a.api('POST', '/tasks', { title: 'A 的任務', date: '2026-12-23' })).body
  const habit = (await a.api('POST', '/habits', { name: 'A 的習慣' })).body
  const course = (
    await a.api('POST', '/courses', {
      name: 'A 的課',
      sessions: [{ weekday: 1, startTime: '09:10', endTime: '10:00' }],
      startDate: '2026-09-07',
      endDate: '2027-01-08',
    })
  ).body
  await a.api('PUT', '/settings/semester', { startDate: '2026-09-07', endDate: '2027-01-08' })

  for (const path of ['/tasks?from=2026-01-01&to=2026-12-31', '/tasks/uncategorized', '/habits?today=2026-12-23', '/courses', '/categories'])
    expect((await b.api('GET', path)).body, path).toEqual([])
  expect((await b.api('GET', '/settings/semester')).body).toBeNull()

  const targets = [
    [`/tasks/${task.id}`, { title: 'x' }],
    [`/habits/${habit.id}`, { name: 'x' }],
    [`/courses/${course.id}`, { name: 'x' }],
    [`/categories/${category.id}`, { name: 'x' }],
  ] as const
  for (const [path, patch] of targets) {
    expect((await b.api('PATCH', path, patch)).status, path).toBe(404)
    expect((await b.api('DELETE', path)).status, path).toBe(404)
  }
  expect((await b.api('PUT', `/habits/${habit.id}/logs/2026-12-23`)).status).toBe(404)
  expect((await b.api('POST', '/tasks', { title: 'x', categoryId: category.id })).status).toBe(400)
  expect((await a.api('GET', '/tasks/uncategorized')).body).toMatchObject([{ title: 'A 的任務' }])
})

it('刪掉分類時，裡面的任務一起刪，其他任務留著', async () => {
  const { api } = await newUser()
  const school = (await api('POST', '/categories', { name: '學校' })).body
  const work = (await api('POST', '/categories', { name: '工作' })).body
  const date = '2026-12-23'
  const done = (await api('POST', '/tasks', { title: '交作業', date, categoryId: school.id })).body
  await api('PATCH', `/tasks/${done.id}`, { done: true })
  await api('POST', '/tasks', { title: '沒排日期', categoryId: school.id })
  await api('POST', '/tasks', { title: '開會', date, categoryId: work.id })
  await api('POST', '/tasks', { title: '買菜', date })

  expect((await api('DELETE', `/categories/${school.id}`)).status).toBe(200)
  expect((await api('GET', '/categories')).body).toMatchObject([{ name: '工作' }])
  expect((await api('GET', `/tasks?from=${date}&to=${date}`)).body.map((t: { title: string }) => t.title)).toEqual(['開會', '買菜'])
  expect((await api('GET', '/tasks/uncategorized')).body).toMatchObject([{ title: '買菜' }])
})

it('每個分類的未完成任務數：不算已完成的，也不算別人的', async () => {
  const { api } = await newUser()
  const other = await newUser()
  const work = (await api('POST', '/categories', { name: '工作' })).body
  const done = (await api('POST', '/tasks', { title: '做完了', categoryId: work.id })).body
  await api('PATCH', `/tasks/${done.id}`, { done: true })
  await api('POST', '/tasks', { title: '開會', categoryId: work.id })
  await api('POST', '/tasks', { title: '寫報告', categoryId: work.id })
  await api('POST', '/tasks', { title: '買菜' })
  await other.api('POST', '/tasks', { title: '別人的' })

  const { body } = await api('GET', '/tasks/counts')
  expect(body).toHaveLength(2)
  expect(body).toEqual(expect.arrayContaining([{ categoryId: work.id, count: 2 }, { categoryId: null, count: 1 }]))
})

describe('改學期', () => {
  const autumn = { startDate: '2026-09-07', endDate: '2027-01-08' }
  const spring = { startDate: '2027-02-01', endDate: '2027-06-30' }
  const sessions = [{ weekday: 1, startTime: '09:10', endTime: '10:00' }]

  it('跟著舊學期的課一起搬到新日期', async () => {
    const { api } = await newUser()
    await api('PUT', '/settings/semester', autumn)
    await api('POST', '/courses', { name: '微積分', sessions, ...autumn })
    expect((await api('PUT', '/settings/semester', spring)).status).toBe(200)
    expect((await api('GET', '/courses')).body).toMatchObject([spring])
  })

  it('搬過去會衝堂就整個不存', async () => {
    const { api } = await newUser()
    await api('PUT', '/settings/semester', autumn)
    await api('POST', '/courses', { name: '微積分', sessions, ...autumn })
    await api('POST', '/courses', { name: '物理', sessions, ...spring })
    const res = await api('PUT', '/settings/semester', spring)
    expect(res.status).toBe(409)
    expect(res.body.error).toContain('微積分')
    expect(res.body.error).toContain('物理')
    expect((await api('GET', '/settings/semester')).body).toEqual(autumn)
    expect((await api('GET', '/courses')).body).toMatchObject([autumn, spring])
  })
})

describe('壞掉的輸入回 400', () => {
  it('不存在的日期', async () => {
    const { api } = await newUser()
    const habit = (await api('POST', '/habits', { name: '喝水' })).body
    expect((await api('PUT', `/habits/${habit.id}/logs/2026-99-99`)).status).toBe(400)
    expect((await api('POST', '/tasks', { title: 'x', date: '2026-02-31' })).status).toBe(400)
    expect((await api('GET', '/habits?today=2026-13-45')).status).toBe(400)
    expect((await api('POST', '/tasks', { title: 'x', date: '2028-02-29' })).status).toBe(201)
  })

  it('不是合法的 JSON', async () => {
    const { api } = await newUser()
    expect((await api('POST', '/tasks', '{bad')).status).toBe(400)
  })
})

describe('每日通知', () => {
  const timezone = 'Asia/Taipei'
  const device = (id: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    keys: {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    },
    timezone,
  })
  // 台北 2026-12-25 的某個時間
  const run = (time: string) =>
    app.scheduled({ scheduledTime: Date.parse(`2026-12-25T${time}:00+08:00`) } as ScheduledController, env)
  const push = vi.fn(async (_url: string) => new Response(null, { status: 201 }))
  const sentTo = () => push.mock.calls.map(([url]) => url.split('/').pop()).sort()

  beforeAll(async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    Object.assign(env, { VAPID_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)) })
  })
  beforeEach(async () => {
    await env.DB.prepare('DELETE FROM push_subscriptions').run()
    push.mockClear()
    vi.stubGlobal('fetch', push)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('只在自己設定的時段送，每台裝置都收到；沒事做就不送', async () => {
    const a = await newUser()
    const b = await newUser()
    await a.api('POST', '/tasks', { title: '交作業', date: '2026-12-25' })
    await a.api('PUT', '/notifications/device', device('a1'))
    await a.api('PUT', '/notifications/device', device('a2'))
    await b.api('PUT', '/notifications/device', device('b1'))
    expect((await a.api('GET', '/notifications')).body.times).toEqual(['08:00'])

    await run('08:00')
    expect(sentTo()).toEqual(['a1', 'a2'])

    push.mockClear()
    const saved = await a.api('PUT', '/notifications/times', { times: ['21:30', '07:15', '21:30'], timezone })
    expect(saved.body.times).toEqual(['07:15', '21:30'])
    await run('08:00')
    await run('07:14')
    expect(push).not.toHaveBeenCalled()
    await run('07:15')
    await run('21:30')
    expect(push).toHaveBeenCalledTimes(4)
  })

  it('推播伺服器說裝置不在了就刪掉；一台壞掉不影響別台', async () => {
    const { api } = await newUser()
    await api('POST', '/tasks', { title: '交作業', date: '2026-12-25' })
    for (const id of ['gone', 'broken', 'ok']) await api('PUT', '/notifications/device', device(id))
    push.mockImplementation(async (url) => {
      if (url.endsWith('broken')) throw new Error('連不上')
      return new Response(null, { status: url.endsWith('gone') ? 410 : 201 })
    })
    await run('08:00')
    push.mockImplementation(async () => new Response(null, { status: 201 }))
    expect(sentTo()).toEqual(['broken', 'gone', 'ok'])
    expect((await api('GET', '/notifications')).body.endpoints).toHaveLength(2)
  })

  it('同一台裝置換帳號後只歸新帳號；別人的裝置不能測試也不能刪', async () => {
    const a = await newUser()
    const b = await newUser()
    const { endpoint } = device('shared')
    await a.api('PUT', '/notifications/device', device('shared'))
    await b.api('PUT', '/notifications/device', device('shared'))
    expect((await a.api('GET', '/notifications')).body.endpoints).toEqual([])
    expect((await a.api('POST', '/notifications/test', { endpoint })).status).toBe(404)
    await a.api('DELETE', '/notifications/device', { endpoint })
    expect((await b.api('GET', '/notifications')).body.endpoints).toEqual([endpoint])
    // 今天沒事，測試通知還是會送
    expect((await b.api('POST', '/notifications/test', { endpoint })).status).toBe(200)
    expect(sentTo()).toEqual(['shared'])
  })

  it('擋掉不是推播伺服器的網址、不存在的時區和時間', async () => {
    const { api } = await newUser()
    for (const endpoint of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x'])
      expect((await api('PUT', '/notifications/device', { ...device('x'), endpoint })).status, endpoint).toBe(400)
    for (const host of ['updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-sg2p.notify.windows.com'])
      expect((await api('PUT', '/notifications/device', { ...device('x'), endpoint: `https://${host}/x` })).status, host).toBe(200)
    for (const body of [{ times: [], timezone }, { times: ['25:00'], timezone }, { times: ['08:00'], timezone: 'Mars/Base' }])
      expect((await api('PUT', '/notifications/times', body)).status).toBe(400)
  })
})

describe('大概位置', () => {
  it('要登入；經緯度只到小數一位，推估不出來就是 null', async () => {
    expect((await call('GET', '/location')).status).toBe(401)
    const { email, api } = await newUser()
    expect((await api('GET', '/location')).body).toBeNull()

    const { cookie } = await call('POST', '/auth/login', { email, password: 'password1' })
    const req = Object.assign(new Request('http://localhost/api/location', { headers: { cookie } }), {
      cf: { latitude: '25.04776', longitude: '121.53185' },
    })
    expect(await (await app.request(req, undefined, env)).json()).toEqual({ latitude: 25, longitude: 121.5 })
  })

  it('選了城市就用那個城市，改回自動偵測就不用；每個帳號各自一份', async () => {
    const { api } = await newUser()
    const other = await newUser()
    expect((await api('GET', '/settings/weather-city')).body).toEqual({ city: null })
    expect((await api('PUT', '/settings/weather-city', { city: 'kaohsiung' })).status).toBe(200)
    expect((await api('GET', '/location')).body).toEqual({ latitude: 22.6, longitude: 120.3 })
    expect((await other.api('GET', '/location')).body).toBeNull()

    expect((await api('PUT', '/settings/weather-city', { city: 'atlantis' })).status).toBe(400)
    expect((await api('PUT', '/settings/weather-city', { city: null })).status).toBe(200)
    expect((await api('GET', '/location')).body).toBeNull()
  })
})

describe('名字', () => {
  it('預設是空的，存的時候去掉前後空白，可以清空；每個帳號各自一份', async () => {
    const { api } = await newUser()
    const other = await newUser()
    expect((await api('GET', '/settings/display-name')).body).toEqual({ name: '' })
    expect((await api('PUT', '/settings/display-name', { name: ' 小海 ' })).body).toEqual({ name: '小海' })
    expect((await api('GET', '/settings/display-name')).body).toEqual({ name: '小海' })
    expect((await other.api('GET', '/settings/display-name')).body).toEqual({ name: '' })

    expect((await api('PUT', '/settings/display-name', { name: '長'.repeat(31) })).status).toBe(400)
    expect((await api('PUT', '/settings/display-name', { name: '' })).body).toEqual({ name: '' })
    expect((await call('GET', '/settings/display-name')).status).toBe(401)
  })
})

describe('多天任務', () => {
  it('期間內任何一天都查得到，做完了當天也還在', async () => {
    const { api } = await newUser()
    const { status, body } = await api('POST', '/tasks', { title: '出差', date: '2026-12-29', endDate: '2027-01-02' })
    expect(status).toBe(201)
    const titles = async (path: string) => (await api('GET', path)).body.map((t: { title: string }) => t.title)
    expect(await titles('/tasks?from=2026-12-31&to=2026-12-31')).toEqual(['出差'])
    expect(await titles('/tasks?from=2027-01-02&to=2027-01-09')).toEqual(['出差'])
    expect(await titles('/tasks?from=2027-01-03&to=2027-01-09')).toEqual([])
    await api('PATCH', `/tasks/${body.id}`, { done: true })
    expect(await titles('/tasks/today?date=2026-12-31')).toEqual(['出差'])
    expect(await titles('/tasks/today?date=2027-01-03')).toEqual([])
  })

  it('結束日期要晚於開始日期，只改其中一個也會檢查', async () => {
    const { api } = await newUser()
    expect((await api('POST', '/tasks', { title: 'x', date: '2026-12-29', endDate: '2026-12-29' })).status).toBe(400)
    expect((await api('POST', '/tasks', { title: 'x', endDate: '2026-12-29' })).status).toBe(400)
    const { body } = await api('POST', '/tasks', { title: 'x', date: '2026-12-29', endDate: '2026-12-31' })
    expect((await api('PATCH', `/tasks/${body.id}`, { date: '2027-01-05' })).status).toBe(400)
    expect((await api('PATCH', `/tasks/${body.id}`, { date: '2027-01-05', endDate: '2027-01-07' })).status).toBe(200)
    expect((await api('PATCH', `/tasks/${body.id}`, { date: null, endDate: null })).body).toMatchObject({ date: null, endDate: null })
  })
})

it('分類可以選圖示：沒選就是資料夾，不認得的名字不收', async () => {
  const { api } = await newUser()
  const { body } = await api('POST', '/categories', { name: '工作' })
  expect(body.icon).toBe('folder')
  expect((await api('PATCH', `/categories/${body.id}`, { icon: 'code' })).body.icon).toBe('code')
  expect((await api('PATCH', `/categories/${body.id}`, { icon: '沒有這個' })).status).toBe(400)
})
