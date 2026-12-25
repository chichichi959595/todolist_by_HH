// 只負責通知：App 沒開著，瀏覽器也會叫這支起來。不做離線快取，所以不攔截任何請求

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/notification-icon.png',
      badge: '/notification-badge.png', // Android 狀態列的小圖示，只看得到形狀
      lang: 'zh-Hant',
      // 同一個 tag：新的取代舊的，不會疊一整排；renotify 讓取代時還是會響
      tag: 'reminder',
      renotify: true,
    }),
  )
})

// 點通知：App 開著就切過去，沒開就打開，都停在「今天」
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (!open) return self.clients.openWindow('/#today')
      await open.focus()
      open.postMessage('open-today')
    })(),
  )
})
