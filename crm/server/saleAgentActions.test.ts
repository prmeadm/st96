import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ensurePriceActions, PAGE_ANCHORS, parseActions } from '../../API-ST96/handlers/sale-agent'

test('actions: navigate только из белого списка', () => {
  assert.deepEqual(parseActions([{ type: 'navigate', path: '/support' }], '/'), [{ type: 'navigate', path: '/support' }])
  assert.deepEqual(parseActions([{ type: 'navigate', path: 'https://evil.com' }], '/'), [])
  assert.deepEqual(parseActions([{ type: 'navigate', path: '/etc/passwd' }], '/'), [])
})

test('actions: highlight/scroll требуют валидный якорь', () => {
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#pricing' }], '/support'), [{ type: 'highlight', target: '#pricing' }])
  assert.deepEqual(parseActions([{ type: 'scroll', target: 'javascript:alert(1)' }], '/'), [])
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#Pricing' }], '/'), [])
})

test('actions: якоря не с текущей страницы ведут на страницу с блоком', () => {
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#pricing' }], '/'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#services' }], '/support'), [
    { type: 'navigate', path: '/' },
    { type: 'highlight', target: '#services' },
  ])
})

test('actions: lead санитизирует name/contact', () => {
  const [r] = parseActions([{ type: 'lead', name: '  Иван\u0000', contact: 'tg@user' }], '/')
  assert.equal(r.type, 'lead')
  assert.equal(r.name, 'Иван')
  assert.equal(r.contact, 'tg@user')
})

test('actions: максимум 3, остальное отбрасывается', () => {
  const r = parseActions(
    [{ type: 'lead' }, { type: 'lead' }, { type: 'lead' }, { type: 'lead' }, { type: 'navigate', path: '/ai' }],
    '/',
  )
  assert.equal(r.length, 3)
})

test('actions: мусор и не-массив отбрасываются', () => {
  assert.deepEqual(parseActions('nope' as never, '/'), [])
  assert.deepEqual(parseActions([null, 42, { type: 'wat' }, {}], '/'), [])
})
test('ensurePriceActions: на главной ведёт на /support и подсвечивает цены', () => {
  assert.deepEqual(ensurePriceActions([], '/', 'Сколько стоит поддержка?'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
})

test('ensurePriceActions: на /support только подсвечивает', () => {
  assert.deepEqual(ensurePriceActions([], '/support', 'покажи тарифы'), [
    { type: 'highlight', target: '#pricing' },
  ])
})

test('ensurePriceActions: не трогает, если действие есть или вопрос не про цену', () => {
  const nav = [{ type: 'navigate' as const, path: '/ai' }]
  assert.deepEqual(ensurePriceActions(nav, '/', 'сколько стоит?'), nav)
  assert.deepEqual(ensurePriceActions([], '/', 'привет'), [])
  assert.deepEqual(ensurePriceActions([], '/privacy', 'что тут?'), [])
})

test('actions: кросс-сервисные якоря ведут на нужную услугу', () => {
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#pricing' }], '/producing'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#offers' }], '/support'), [
    { type: 'navigate', path: '/producing' },
    { type: 'highlight', target: '#offers' },
  ])
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#ai-solutions' }], '/producing'), [
    { type: 'navigate', path: '/ai' },
    { type: 'highlight', target: '#ai-solutions' },
  ])
  assert.deepEqual(parseActions([{ type: 'highlight', target: '#pricing' }], '/promotion'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
})

test('ensurePriceActions: со страниц без блока цен ведёт на /support', () => {
  assert.deepEqual(ensurePriceActions([], '/producing', 'сколько стоит?'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
  assert.deepEqual(ensurePriceActions([], '/offer', 'покажи цены'), [
    { type: 'navigate', path: '/support' },
    { type: 'highlight', target: '#pricing' },
  ])
})

test('карта якорей в Rust-ядре совпадает с TS', async () => {
  const fs = await import('node:fs/promises')
  const src = await fs.readFile(new URL('../../api/agent-core.rs', import.meta.url), 'utf8')
  const block = src.slice(src.indexOf('const PAGE_ANCHORS'), src.indexOf('fn anchors_list'))
  const rust: Record<string, string[]> = {}
  for (const m of block.matchAll(/"([^"]+)", &\[([^\]]*)\]/g)) {
    rust[m[1]] = [...m[2].matchAll(/"(#[^"]+)"/g)].map((x) => x[1])
  }
  assert.deepEqual(rust, PAGE_ANCHORS)
})