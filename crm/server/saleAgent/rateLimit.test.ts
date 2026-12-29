import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkIpRate,
  clientIpFromHeaders,
  dayBucket,
  minuteBucket,
  normalizeIp,
  retryAfterDay,
  retryAfterMinute,
} from './rateLimit'

test('normalizeIp: IPv4 как есть, IPv6 → /64, мусор → пусто', () => {
  assert.equal(normalizeIp('203.0.113.5'), '203.0.113.5')
  assert.equal(normalizeIp(' 203.0.113.5 '), '203.0.113.5')
  assert.equal(normalizeIp('1.2.3.4, 5.6.7.8'), '5.6.7.8')
  assert.equal(normalizeIp('::ffff:203.0.113.5'), '203.0.113.5')
  assert.equal(normalizeIp('2001:db8:1234:5678:aaaa:bbbb:cccc:dddd'), '2001:db8:1234:5678::/64')
  assert.equal(normalizeIp('2001:0db8:1234:5678::1'), '2001:db8:1234:5678::/64')
  assert.equal(normalizeIp('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(normalizeIp('not-an-ip'), '')
  assert.equal(normalizeIp('256.1.1.1'), '')
  assert.equal(normalizeIp('1.2.3'), '')
  assert.equal(normalizeIp(''), '')
})

test('clientIpFromHeaders: x-real-ip приоритетнее, XFF — последний элемент', () => {
  const h = (m: Record<string, string>) => (name: string) => m[name] ?? null
  assert.equal(clientIpFromHeaders(h({ 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '1.2.3.4' })), '203.0.113.5')
  assert.equal(clientIpFromHeaders(h({ 'x-forwarded-for': '1.2.3.4, 203.0.113.5' })), '203.0.113.5')
  assert.equal(clientIpFromHeaders(h({})), '')
})

test('окна и retryAfter', () => {
  const at = Date.UTC(2026, 0, 1, 12, 0, 30)
  assert.equal(minuteBucket(at), '2026-01-01T12:00:00.000Z')
  assert.equal(dayBucket(at), '2026-01-01T00:00:00.000Z')
  assert.equal(retryAfterMinute(at), 30)
  assert.equal(retryAfterDay(at), 43170)
})

function bumpDb(values: number[], calls: { name: string; args: Record<string, unknown> }[], error = false) {
  let i = 0
  return {
    calls,
    db: {
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args })
        if (error) return { data: null, error: { message: 'boom' } }
        return { data: values[Math.min(i++, values.length - 1)], error: null }
      },
    },
  }
}

test('checkIpRate: пропускает в пределах лимита и считает минуту и сутки', async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const { db } = bumpDb([1, 1], calls)
  const r = await checkIpRate(db, 'agent-1', '203.0.113.5', { ip_messages_per_min: 15, ip_messages_per_day: 200 }, Date.UTC(2026, 0, 1, 12, 0, 30))
  assert.deepEqual(r, { ok: true })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].name, 'sale_agent_rate_bump')
  assert.equal(calls[0].args.p_agent_id, 'agent-1')
  assert.equal(calls[0].args.p_scope, 'ip')
  assert.equal(calls[0].args.p_key, '203.0.113.5')
  assert.equal(calls[0].args.p_bucket, '2026-01-01T12:00:00.000Z')
  assert.equal(calls[1].args.p_bucket, '2026-01-01T00:00:00.000Z')
})

test('checkIpRate: превышен минутный лимит → rate_limited с retry_after до конца минуты', async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const { db } = bumpDb([16, 16], calls)
  const r = await checkIpRate(db, 'agent-1', '203.0.113.5', { ip_messages_per_min: 15, ip_messages_per_day: 200 }, Date.UTC(2026, 0, 1, 12, 0, 30))
  assert.deepEqual(r, { ok: false, code: 'rate_limited', retryAfter: 30 })
  assert.equal(calls.length, 1, 'при минутном блоке суточный счётчик не начисляется')
})

test('checkIpRate: превышен суточный лимит → daily_limit с retry_after до полуночи UTC', async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const { db } = bumpDb([1, 201], calls)
  const r = await checkIpRate(db, 'agent-1', '203.0.113.5', { ip_messages_per_min: 15, ip_messages_per_day: 200 }, Date.UTC(2026, 0, 1, 12, 0, 30))
  assert.deepEqual(r, { ok: false, code: 'daily_limit', retryAfter: 43170 })
})

test('checkIpRate: без IP или при сбое счётчика не блокирует', async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const { db } = bumpDb([999], calls)
  assert.deepEqual(await checkIpRate(db, 'agent-1', '', { ip_messages_per_min: 15, ip_messages_per_day: 200 }), { ok: true })
  assert.equal(calls.length, 0)
  const broken = bumpDb([999], calls, true)
  assert.deepEqual(await checkIpRate(broken.db, 'agent-1', '203.0.113.5', { ip_messages_per_min: 15, ip_messages_per_day: 200 }), { ok: true })
})
