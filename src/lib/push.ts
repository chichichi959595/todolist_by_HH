import { api } from './api'

export const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** 這台裝置目前的推播訂閱；沒開過就是 null */
export async function currentSubscription() {
  if (!pushSupported) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** 要在使用者按下開關時呼叫，瀏覽器才會跳出詢問 */
export async function enablePush(publicKey: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('沒有允許通知，所以沒有開啟')

  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  // 舊的訂閱可能是用別的金鑰建的，一律重新訂閱
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const subscription = await registration.pushManager
    .subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
    .catch(() => {
      throw new Error('瀏覽器連不上推播服務，請稍後再試')
    })

  const { endpoint, keys } = subscription.toJSON()
  try {
    await api.addPushDevice({
      endpoint: endpoint!,
      keys: { p256dh: keys!.p256dh, auth: keys!.auth },
      timezone: deviceTimezone(),
    })
  } catch (err) {
    await subscription.unsubscribe()
    throw err
  }
}

export async function disablePush() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await api.removePushDevice(subscription.endpoint)
  await subscription.unsubscribe()
}
