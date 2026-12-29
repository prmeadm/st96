import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CHALLENGE_TTL_MS,
  PASS_TTL_MS,
  challengeGate,
  issueChallenge,
  sha256Hex,
  verifyToken,
} from './challenge'

const SECRET = 'test-secret'
const NOW = Date.UTC(2026, 0, 1, 12, 0, 0)

async function solve(ch: { salt: string; difficulty: number }): Promise<number> {
  const prefix = '0'.repeat(ch.difficulty)
  let nonce = 0
  while ((await sha256Hex(ch.salt + ':' + nonce)).slice(0, ch.difficulty) !== prefix) nonce++
  return nonce
}

test('sha256Hex: известный вектор', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('челлендж: без pass/pow выдаётся challenge и он валиден по HMAC', async () => {
  const g = await challengeGate(SECRET, { agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', nowMs: NOW, difficulty: 1 })
  assert.equal(g.ok, false)
  if (g.ok) return
  assert.equal(g.challenge.algorithm, 'sha256')
  assert.equal(g.challenge.difficulty, 1)
  assert.equal(g.challenge.expires, NOW + CHALLENGE_TTL_MS)
  const p = await verifyToken(SECRET, g.challenge.token)
  assert.ok(p)
  assert.equal(p?.t, 'ch')
  assert.equal(p?.a, 'a1')
  assert.equal(p?.v, 'v1')
  assert.equal(p?.i, '203.0.113.5')
})

test('челлендж: корректный PoW выдаёт pass на 24 часа, pass переиспользуется', async () => {
  const g = await challengeGate(SECRET, { agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', nowMs: NOW, difficulty: 1 })
  assert.equal(g.ok, false)
  if (g.ok) return
  const nonce = await solve(g.challenge)
  const solved = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pow: { token: g.challenge.token, nonce }, nowMs: NOW + 1000,
  })
  assert.equal(solved.ok, true)
  if (!solved.ok) return
  assert.ok(solved.passToken, 'выдан pass')
  const p = await verifyToken(SECRET, solved.passToken as string)
  assert.equal(p?.t, 'pass')
  assert.equal(p?.x, NOW + 1000 + PASS_TTL_MS)

  const reused = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pass: solved.passToken, nowMs: NOW + 2000,
  })
  assert.deepEqual(reused, { ok: true })
})

test('челлендж: pass привязан к агенту, visitor_id и IP', async () => {
  const g = await challengeGate(SECRET, { agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', nowMs: NOW, difficulty: 1 })
  if (g.ok) return assert.fail('ожидался challenge')
  const nonce = await solve(g.challenge)
  const solved = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pow: { token: g.challenge.token, nonce }, nowMs: NOW + 1000,
  })
  assert.ok(solved.ok && solved.passToken)
  const pass = solved.ok ? solved.passToken : ''
  for (const other of [
    { agentId: 'a2', visitorId: 'v1', ip: '203.0.113.5' },
    { agentId: 'a1', visitorId: 'v2', ip: '203.0.113.5' },
    { agentId: 'a1', visitorId: 'v1', ip: '203.0.113.6' },
  ]) {
    const r = await challengeGate(SECRET, { ...other, pass, nowMs: NOW + 2000 })
    assert.equal(r.ok, false, 'чужой pass не проходит: ' + JSON.stringify(other))
  }
})

test('челлендж: истёкший и подделанный токены не проходят', async () => {
  const ch = await issueChallenge(SECRET, 'a1', 'v1', '203.0.113.5', NOW, 1)
  const nonce = await solve(ch)
  const solved = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pow: { token: ch.token, nonce }, nowMs: NOW + 1000,
  })
  assert.ok(solved.ok && solved.passToken)
  const pass = solved.ok ? solved.passToken as string : ''

  // pass истёк
  const expiredPass = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pass, nowMs: NOW + 1000 + PASS_TTL_MS + 1,
  })
  assert.equal(expiredPass.ok, false)

  // челлендж истёк
  const expiredCh = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pow: { token: ch.token, nonce }, nowMs: NOW + CHALLENGE_TTL_MS + 1,
  })
  assert.equal(expiredCh.ok, false)

  // подделанная подпись
  const tampered = pass.slice(0, -1) + (pass.endsWith('A') ? 'B' : 'A')
  const bad = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pass: tampered, nowMs: NOW + 2000,
  })
  assert.equal(bad.ok, false)

  // неверный nonce: подбираем заведомо не решающий (с difficulty 1 соседний мог совпасть)
  let wrongNonce = nonce + 1
  while ((await sha256Hex(ch.salt + ':' + wrongNonce)).slice(0, 1) === '0') wrongNonce++
  const wrongPow = await challengeGate(SECRET, {
    agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', pow: { token: ch.token, nonce: wrongNonce }, nowMs: NOW + 1000,
  })
  assert.equal(wrongPow.ok, false)
})

test('челлендж: без секрета или без IP не блокирует', async () => {
  assert.deepEqual(await challengeGate('', { agentId: 'a1', visitorId: 'v1', ip: '203.0.113.5', nowMs: NOW }), { ok: true })
  assert.deepEqual(await challengeGate(SECRET, { agentId: 'a1', visitorId: 'v1', ip: '', nowMs: NOW }), { ok: true })
})
