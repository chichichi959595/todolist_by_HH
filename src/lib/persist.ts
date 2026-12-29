import type { QueryClient, QueryKey } from '@tanstack/react-query'
import type { Me } from './api'
import { storage } from './storage'

export const ME = ['me'] as const

const KEY = 'query-cache'
/** API 回傳的格式改了就加一，舊的快取會整份丟掉 */
const VERSION = 1
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const SAVE_DELAY = 1000

type Entry = { key: QueryKey; data: unknown; updatedAt: number }

// 通知設定跟瀏覽器當下的訂閱狀態有關，不能拿舊的來用
const skip = (key: QueryKey) => key[0] === 'settings' && key[1] === 'notifications'

function restore(client: QueryClient) {
  try {
    const saved = JSON.parse(storage.get(KEY) ?? 'null') as { version: number; entries: Entry[] } | null
    if (saved?.version !== VERSION) return
    for (const { key, data, updatedAt } of saved.entries) {
      if (Date.now() - updatedAt < MAX_AGE) client.setQueryData(key, data, { updatedAt })
    }
    // 全部當成過期：先顯示，畫面一出來就在背景重抓
    void client.invalidateQueries({ refetchType: 'none' })
  } catch {
    storage.remove(KEY)
  }
}

/**
 * 把登入狀態和資料留在這台裝置，下次打開先顯示上次的，不用等網路。
 * 只在登入時保存；登出、登入過期就刪掉。要在第一次 render 之前呼叫
 */
export function persistQueries(client: QueryClient) {
  restore(client)

  let timer: number | undefined
  const save = () => {
    clearTimeout(timer)
    timer = undefined
    if (!client.getQueryData<Me>(ME)?.user) return storage.remove(KEY)
    const entries: Entry[] = client
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.data !== undefined && !skip(q.queryKey))
      .map((q) => ({ key: q.queryKey, data: q.state.data, updatedAt: q.state.dataUpdatedAt }))
    storage.set(KEY, JSON.stringify({ version: VERSION, entries }))
  }

  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return
    // 登出要馬上刪，其他的等一連串更新停下來再一起存
    if (event.query.queryKey[0] === ME[0]) return save()
    clearTimeout(timer)
    timer = window.setTimeout(save, SAVE_DELAY)
  })

  // 手機把 App 切到背景後可能直接關掉，還沒存的先存
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer !== undefined) save()
  })
  // 別的分頁登出了：這邊也重新確認登入狀態
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue === null) void client.invalidateQueries({ queryKey: ME })
  })
}
