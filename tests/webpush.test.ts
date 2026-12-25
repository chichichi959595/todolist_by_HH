import { afterEach, expect, it, vi } from 'vitest'
import { encrypt, fromBase64Url, sendPush, toBase64Url } from '../worker/webpush'

afterEach(() => vi.unstubAllGlobals())

// RFC 8291 第 5 節的範例
const target = {
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
}

it('加密結果和 RFC 8291 的範例一模一樣', async () => {
  const pub = fromBase64Url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8')
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(pub.slice(1, 33)),
    y: toBase64Url(pub.slice(33)),
  }
  const ec = { name: 'ECDH', namedCurve: 'P-256' }
  const keys = {
    publicKey: await crypto.subtle.importKey('jwk', jwk, ec, true, []),
    privateKey: await crypto.subtle.importKey(
      'jwk',
      { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' },
      ec,
      true,
      ['deriveBits'],
    ),
  }
  const body = await encrypt(
    target,
    'When I grow up, I want to be a watermelon',
    fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'),
    keys as CryptoKeyPair,
  )
  expect(toBase64Url(body)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  )
})

it('簽章可以用標頭裡的公鑰驗證，內容是對的推播伺服器和網站', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const { kty, crv, x, y, d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as unknown as Record<string, string>
  const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 201 }))
  vi.stubGlobal('fetch', send)
  await sendPush({ ...target, endpoint: 'https://fcm.googleapis.com/fcm/send/abc' }, 'hi', { kty, crv, x, y, d }, 'https://todo.test')

  const { Authorization } = send.mock.calls[0][1].headers as Record<string, string>
  const [, head, claims, signature, k] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(Authorization)!
  const publicKey = await crypto.subtle.importKey('raw', fromBase64Url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const signed = new TextEncoder().encode(`${head}.${claims}`)
  expect(
    await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromBase64Url(signature), signed),
  ).toBe(true)
  const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))
  expect(parsed).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://todo.test' })
  expect(parsed.exp - Date.now() / 1000).toBeLessThan(24 * 60 * 60)
})
