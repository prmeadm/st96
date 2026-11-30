import assert from 'node:assert/strict'
import { test } from 'node:test'
import handler from '../../API-ST96/handlers/sale-agent'

const req = (method: string, url: string, body?: unknown) =>
  new Request('http://localhost/api/sale-agent' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })

test('sale-agent: GET отвечает ok', async () => {
  const r = await handler(req('GET', ''))
  assert.equal(r.status, 200)
  const d = (await r.json()) as { ok?: boolean }
  assert.equal(d.ok, true)
})

test('sale-agent: init отдаёт конфиг (имя + чипы)', async () => {
  const r = await handler(req('POST', '?action=init', {}))
  assert.equal(r.status, 200)
  const d = (await r.json()) as { name?: string; chips?: unknown[] }
  assert.equal(typeof d.name, 'string')
  assert.ok(Array.isArray(d.chips))
})

test('sale-agent: chat без ключа LLM → 503, без падения', async () => {
  delete process.env.LLM_API_KEY
  const r = await handler(req('POST', '?action=chat', { messages: [{ role: 'user', content: 'привет' }] }))
  assert.equal(r.status, 503)
})

test('sale-agent: chat с пустыми сообщениями → 422', async () => {
  process.env.LLM_API_KEY = 'test'
  const r = await handler(req('POST', '?action=chat', { messages: [] }))
  assert.equal(r.status, 422)
})

test('sale-agent: неизвестное действие → 400', async () => {
  const r = await handler(req('POST', '?action=nope', {}))
  assert.equal(r.status, 400)
})

test('sale-agent: event и lead принимаются (204-стиль ok)', async () => {
  const r = await handler(req('POST', '?action=event', { kind: 'open' }))
  assert.equal(r.status, 200)
  const d = (await r.json()) as { ok?: boolean }
  assert.equal(d.ok, true)
})

test('sale-agent: сбой LLM → 502 и НЕ раскрывает модель/провайдера/ключ', async () => {
  process.env.LLM_API_KEY = 'test-key'
  process.env.LLM_BASE_URL = 'http://127.0.0.1:1'
  process.env.LLM_MODEL = 'secret-model-xyz'
  try {
    const r = await handler(req('POST', '?action=chat', { messages: [{ role: 'user', content: 'сколько стоит?' }] }))
    assert.equal(r.status, 502)
    const d = (await r.json()) as { error?: { message?: string } }
    const msg = d.error?.message ?? ''
    assert.ok(!/gemini|openai|secret-model-xyz|LLM_API_KEY|127\.0\.0\.1/i.test(msg), 'наружу не должны уходить модель/провайдер/ключ: ' + msg)
    assert.match(msg, /недоступен/i)
  } finally {
    delete process.env.LLM_BASE_URL
    delete process.env.LLM_MODEL
    delete process.env.LLM_API_KEY
  }
})
