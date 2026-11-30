import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encryptSession, decryptSession, parseCookies, cookieHeader, type SessionPayload } from './authSession'

const payload: SessionPayload = {
  access_token: 'acc-1',
  refresh_token: 'ref-1',
  expires_at: 123456,
  user: { id: 'u1', email: 'a@b.by' },
}

test('cookie-сессия: roundtrip шифрования', async () => {
  process.env.SESSION_SECRET = 'test-secret-1'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  const token = await encryptSession(payload)
  assert.equal(typeof token, 'string')
  assert.deepEqual(await decryptSession(token), payload)
})

test('подмена/повреждение токена → null', async () => {
  process.env.SESSION_SECRET = 'test-secret-1'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  const token = await encryptSession(payload)
  const flipped = (token[0] === 'A' ? 'B' : 'A') + token.slice(1)
  assert.equal(await decryptSession(flipped), null)
})

test('неверный ключ → null', async () => {
  process.env.SESSION_SECRET = 'secret-A'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  const token = await encryptSession(payload)
  process.env.SESSION_SECRET = 'secret-B'
  assert.equal(await decryptSession(token), null)
})

test('мусор на входе → null', async () => {
  process.env.SESSION_SECRET = 'test-secret-1'
  assert.equal(await decryptSession('not-a-valid-token'), null)
})

test('пустой секрет — fail closed (не шифруем известным ключом)', async () => {
  delete process.env.SESSION_SECRET
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  await assert.rejects(() => encryptSession(payload))
  assert.equal(await decryptSession('whatever'), null)
})

test('parseCookies: несколько cookie + URL-decode', () => {
  assert.deepEqual(parseCookies('a=1; b=two%20words; c='), { a: '1', b: 'two words', c: '' })
  assert.deepEqual(parseCookies(null), {})
  assert.deepEqual(parseCookies(''), {})
})

test('cookieHeader: флаги безопасности', () => {
  const h = cookieHeader('st96_sid', 'v', 1000, true)
  assert.match(h, /HttpOnly/)
  assert.match(h, /SameSite=Lax/)
  assert.ok(h.includes('Path=/'))
  assert.match(h, /Secure/)
  assert.match(h, /Max-Age=1000/)
  assert.doesNotMatch(cookieHeader('st96_sid', 'v', 0, false), /Secure/)
  // очистка: Max-Age=0
  assert.match(cookieHeader('st96_sid', '', 0, true), /Max-Age=0/)
})
