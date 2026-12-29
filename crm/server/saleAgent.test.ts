import assert from 'node:assert/strict'
import { test } from 'node:test'
import handler from '../../API-ST96/handlers/sale-agent'
import { chat as saleChat } from './saleAgent/chat'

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

/** Минимальная заглушка БД для chat(): активный период, диалог, лимит сообщений, баланс, настройки. */
function chatDb(captured: { errors: Record<string, unknown>[] }): unknown {
  const future = new Date(Date.now() + 86_400_000).toISOString()
  const period = { id: 'per1', package_id: null, period_end: future, credits_limit: 100, credits_used: 0, status: 'active' }
  const conv = { id: 'conv1', messages_count: 0, visitor_id: null }
  return {
    rpc: async () => ({ data: { period_left: 100, topup_left: 0, total_left: 100, period_end: future }, error: null }),
    from: (table: string) => {
      const result = table === 'package_periods'
        ? { data: [period], error: null }
        : table === 'sale_agent_messages'
          ? { count: 0, error: null }
          : { data: [], error: null }
      const q: Record<string, unknown> = {}
      const self = () => q
      for (const m of ['select', 'eq', 'gte', 'gt', 'order', 'limit', 'in', 'not', 'update']) q[m] = self
      q.maybeSingle = async () => ({ data: table === 'sale_agent_conversations' ? conv : null, error: null })
      q.insert = async (row: Record<string, unknown>) => {
        if (table === 'sale_agent_errors') captured.errors.push(row)
        return { data: null, error: null }
      }
      q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
      return q
    },
  }
}

test('sale-agent: агент с моделью opencode:foo без ключей → 503 llm_not_configured', async () => {
  const saved = { oc: process.env.OPENCODE_API_KEY, ocFallback: process.env.LLM_KEY_OPENCODE }
  delete process.env.OPENCODE_API_KEY
  delete process.env.LLM_KEY_OPENCODE
  try {
    const captured = { errors: [] as Record<string, unknown>[] }
    const agent = {
      id: 'agent-1', client_id: 'client-1', project_id: 'project-1', name: 'Тест', site_url: null,
      status: 'active', config: { llm_model: 'opencode:foo' }, delivery: null, limits: null,
      secrets_enc: null, knowledge_text: null, last_seen_at: null, public_key: 'sa_testtesttest',
    }
    const res = await saleChat(chatDb(captured) as never, agent as never, {
      visitor_id: 'v1', conversation_id: 'conv1', page: null, messages: [{ role: 'user', content: 'привет' }],
    })
    assert.ok('code' in res)
    assert.equal(res.status, 503)
    assert.ok(captured.errors.some((e) => e.code === 'llm_not_configured'), 'в журнал пишется llm_not_configured')
  } finally {
    if (saved.oc === undefined) delete process.env.OPENCODE_API_KEY
    else process.env.OPENCODE_API_KEY = saved.oc
    if (saved.ocFallback === undefined) delete process.env.LLM_KEY_OPENCODE
    else process.env.LLM_KEY_OPENCODE = saved.ocFallback
  }
})

/** БД с управляемыми значениями счётчика IP-лимита. */
function ipChatDb(bumps: number[], stats: { inserts: number }): unknown {
  const future = new Date(Date.now() + 86_400_000).toISOString()
  const period = { id: 'per1', package_id: null, period_end: future, credits_limit: 100, credits_used: 0, status: 'active' }
  let i = 0
  return {
    rpc: async (name: string) => name === 'sale_agent_rate_bump'
      ? { data: bumps[Math.min(i++, bumps.length - 1)], error: null }
      : { data: { period_left: 100, topup_left: 0, total_left: 100, period_end: future }, error: null },
    from: (table: string) => {
      const result = table === 'package_periods' ? { data: [period], error: null } : { data: [], error: null }
      const q: Record<string, unknown> = {}
      const self = () => q
      for (const m of ['select', 'eq', 'gte', 'gt', 'order', 'limit', 'in', 'not', 'update']) q[m] = self
      q.maybeSingle = async () => ({ data: null, error: null })
      q.insert = async () => { stats.inserts += 1; return { data: null, error: null } }
      q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
      return q
    },
  }
}

const ipAgent = {
  id: 'agent-1', client_id: 'client-1', project_id: 'project-1', name: 'Тест', site_url: null,
  status: 'active', config: { llm_model: 'opencode:foo' }, delivery: null, limits: { ip_messages_per_min: 15, ip_messages_per_day: 200 },
  secrets_enc: null, knowledge_text: null, last_seen_at: null, public_key: 'sa_testtesttest',
}

test('sale-agent: чат с IP: минутный лимит → 429 + retry_after, диалог не создаётся', async () => {
  const stats = { inserts: 0 }
  const res = await saleChat(ipChatDb([16, 16], stats) as never, ipAgent as never, {
    visitor_id: 'v1', conversation_id: 'conv1', page: null, messages: [{ role: 'user', content: 'привет' }], ip: '203.0.113.5',
  })
  assert.ok('code' in res)
  assert.equal(res.status, 429)
  assert.equal(res.code, 'rate_limited')
  assert.ok((res.retryAfter ?? 0) > 0 && (res.retryAfter ?? 0) <= 60)
  assert.equal(stats.inserts, 0, 'диалог и сообщения не создаются')
})

test('sale-agent: чат с IP: суточный лимит → 429 daily_limit', async () => {
  const stats = { inserts: 0 }
  const res = await saleChat(ipChatDb([1, 201], stats) as never, ipAgent as never, {
    visitor_id: 'v1', conversation_id: 'conv1', page: null, messages: [{ role: 'user', content: 'привет' }], ip: '203.0.113.5',
  })
  assert.ok('code' in res)
  assert.equal(res.status, 429)
  assert.equal(res.code, 'daily_limit')
  assert.ok((res.retryAfter ?? 0) > 60 && (res.retryAfter ?? 0) <= 86_400)
  assert.equal(stats.inserts, 0)
})
