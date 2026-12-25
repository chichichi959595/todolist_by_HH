// 產生推播用的金鑰（VAPID，P-256）。印出來的那一行就是 VAPID_KEY 的值，只要產生一次：
// 換了金鑰，之前每台裝置的通知都要重新開啟
const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', privateKey)
console.log(JSON.stringify({ kty, crv, x, y, d }))
