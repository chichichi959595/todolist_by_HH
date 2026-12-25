import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { currentSubscription, deviceTimezone, disablePush, enablePush } from './push'

const NOTIFICATIONS = ['settings', 'notifications'] as const

/** 通知設定。endpoint：這台裝置有開通知時的推播網址，沒開是 null */
export function useNotifications() {
  return useQuery({
    queryKey: NOTIFICATIONS,
    queryFn: async () => {
      const [{ endpoints, ...settings }, subscription] = await Promise.all([api.notifications(), currentSubscription()])
      // 瀏覽器有訂閱、但伺服器沒有這台（例如換過帳號），也算沒開
      const endpoint = subscription && endpoints.includes(subscription.endpoint) ? subscription.endpoint : null
      return { ...settings, endpoint }
    },
  })
}

export function useNotificationMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: NOTIFICATIONS })

  // publicKey 是 null 就是關掉
  const toggle = useMutation({
    mutationFn: (publicKey: string | null) => (publicKey ? enablePush(publicKey) : disablePush()),
    onSettled: invalidate,
  })
  const saveTimes = useMutation({
    mutationFn: (times: string[]) => api.setReminderTimes({ times, timezone: deviceTimezone() }),
    onSettled: invalidate,
  })
  const test = useMutation({ mutationFn: api.testPush, onSettled: invalidate })

  return { toggle, saveTimes, test }
}
