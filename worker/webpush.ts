// Web Push：把通知加密（RFC 8291）、簽章（VAPID，RFC 8292）後交給瀏覽器廠商的推播伺服器

export interface PushTarget {
  endpoint: string
  /** 瀏覽器的公鑰和驗證碼，都是 base64url */
  p256dh: string
  auth: string
}

type VapidKey = { kty: string; crv: string; x: string; y: string; d: string }

const utf8 = (s: string) => new TextEncoder().encode(s)

export function toBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export function fromBase64Url(s: string) {
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
}

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** VAPID_KEY 是 scripts/vapid.mjs 產生的 JWK；還沒設定就回 null */
export function readVapidKey(env: Env): VapidKey | null {
  const raw = (env as { VAPID_KEY?: string }).VAPID_KEY
  return raw ? (JSON.parse(raw) as VapidKey) : null
}

/** 瀏覽器訂閱時要的公鑰：未壓縮的 P-256 點（0x04 | x | y） */
export const vapidPublicKey = (key: VapidKey) =>
  toBase64Url(concat(new Uint8Array([4]), fromBase64Url(key.x), fromBase64Url(key.y)))

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

const newKeyPair = () =>
  crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as Promise<CryptoKeyPair>

/** 內容最多約 3900 bytes。salt 和 keys 每次都要是新的，只有測試才會指定 */
export async function encrypt(
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  message: string,
  salt: Uint8Array = crypto.getRandomValues(new Uint8Array(16)),
  keys?: CryptoKeyPair,
) {
  const mine = keys ?? (await newKeyPair())
  const myPublic = new Uint8Array((await crypto.subtle.exportKey('raw', mine.publicKey)) as ArrayBuffer)
  const theirPublic = fromBase64Url(target.p256dh)
  const theirKey = await crypto.subtle.importKey('raw', theirPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  // Workers 的型別把 public 寫成 $public，實際執行時要的是標準的 public
  const ecdh = { name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm
  const shared = new Uint8Array(await crypto.subtle.deriveBits(ecdh, mine.privateKey, 256))

  const secret = await hkdf(
    fromBase64Url(target.auth),
    shared,
    concat(utf8('WebPush: info\0'), theirPublic, myPublic),
    32,
  )
  const contentKey = await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12)
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  // 0x02：這是最後一段
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(utf8(message), new Uint8Array([2])))

  // 標頭：salt | 每段長度 4096 | 公鑰長度 | 公鑰
  return concat(salt, new Uint8Array([0, 0, 16, 0, myPublic.length]), myPublic, new Uint8Array(sealed))
}

async function vapidHeader(endpoint: string, subject: string, key: VapidKey) {
  const part = (value: object) => toBase64Url(utf8(JSON.stringify(value)))
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: subject }
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`
  const signer = await crypto.subtle.importKey('jwk', key, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, utf8(unsigned))
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${vapidPublicKey(key)}`
}

/** subject 是這個網站的網址，推播伺服器用來辨識是誰送的 */
export async function sendPush(target: PushTarget, message: string, key: VapidKey, subject: string) {
  return fetch(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(target.endpoint, subject, key),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      // 手機關機或沒網路時最多留 12 小時；high 讓休眠中的手機也馬上收到
      TTL: String(12 * 60 * 60),
      Urgency: 'high',
    },
    body: await encrypt(target, message),
  })
}
