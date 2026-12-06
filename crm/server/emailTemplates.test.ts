import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EMAIL_TEMPLATES, byKey, outboxVars, replaceVars, stripVars } from './emailTemplates.js'

const ORDER_KEYS = ['order_created', 'invoice_ready', 'paid', 'docs_ready', 'renewal_soon', 'expired', 'agent_lead', 'agent_summary']
const STAFF_KEYS = ['staff_invite', 'admin_order_created', 'admin_payment_received']
const AUTH_KEYS = [
  'confirmation', 'recovery', 'magic_link', 'invite', 'email_change', 'reauthentication',
  'password_changed_notification', 'email_changed_notification', 'phone_changed_notification',
  'mfa_factor_enrolled_notification', 'mfa_factor_unenrolled_notification',
  'identity_linked_notification', 'identity_unlinked_notification',
]

test('каталог: все письма на месте и размечены по группам', () => {
  const order = EMAIL_TEMPLATES.filter((t) => t.group === 'orders').map((t) => t.key)
  const auth = EMAIL_TEMPLATES.filter((t) => t.group === 'auth').map((t) => t.key)
  const staff = EMAIL_TEMPLATES.filter((t) => t.group === 'staff').map((t) => t.key)
  for (const k of ORDER_KEYS) assert.ok(order.includes(k), 'нет письма заказа ' + k)
  for (const k of AUTH_KEYS) assert.ok(auth.includes(k), 'нет письма авторизации ' + k)
  for (const k of STAFF_KEYS) assert.ok(staff.includes(k), 'нет письма персонала ' + k)
  assert.equal(EMAIL_TEMPLATES.length, ORDER_KEYS.length + AUTH_KEYS.length + STAFF_KEYS.length)
})

test('каталог: у каждого шаблона есть тема, HTML в стиле ST96 и переменные', () => {
  for (const t of EMAIL_TEMPLATES) {
    assert.ok(t.subject.trim().length > 0, t.key + ': пустая тема')
    assert.ok(t.html.includes('ST96'), t.key + ': нет бренда ST96')
    assert.ok(t.html.includes('d8ff3f'), t.key + ': нет acid-акцента ST96')
    assert.ok(Array.isArray(t.variables), t.key + ': переменные не заданы')
  }
})

test('каталог: auth-шаблоны знают поля Supabase Management API', () => {
  for (const t of EMAIL_TEMPLATES.filter((x) => x.group === 'auth')) {
    assert.ok(t.mgmt, t.key + ': нет mgmt-полей')
    assert.equal(t.mgmt!.subject, 'mailer_subjects_' + t.key)
    assert.equal(t.mgmt!.content, 'mailer_templates_' + t.key + '_content')
  }
})

test('replaceVars: обычные и Go-переменные Supabase, неизвестные не трогаем', () => {
  assert.equal(replaceVars('Заявка {{order_number}}', { order_number: 'ST-1' }), 'Заявка ST-1')
  assert.equal(replaceVars('{{ .Email }}', { Email: 'a@b.c' }), 'a@b.c')
  assert.equal(replaceVars('{{ .Token }}', {}), '{{ .Token }}')
})

test('outboxVars: подставляет payload, валюту и ссылку в кабинет', () => {
  const v = outboxVars({ order_number: 'ST-9', amount: 100 })
  assert.equal(v.order_number, 'ST-9')
  assert.equal(v.amount, '100')
  assert.equal(v.currency, 'BYN')
  assert.equal(v.cabinet_url, 'https://st96.by/cabinet')
})

const names = (s: string) => new Set([...s.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]!.trim().replace(/^\./, '')))

test('каталог: переменные в теме и HTML согласованы со списком variables', () => {
  for (const t of EMAIL_TEMPLATES) {
    const used = new Set([...names(t.html), ...names(t.subject)])
    const declared = new Set(t.variables.map((v) => v.replace(/^\./, '')))
    for (const v of used) assert.ok(declared.has(v), t.key + ': в тексте переменная ' + v + ', но её нет в variables')
    for (const v of declared) assert.ok(used.has(v), t.key + ': variables содержит ' + v + ', но в тексте её нет')
  }
})

// Какие ключи реально кладут продюсеры в payload email_outbox (0024_cabinet.sql + API-ST96/handlers/cabinet.ts).
const PRODUCER_KEYS: Record<string, string[]> = {
  order_created: ['order_id', 'order_number', 'amount', 'currency', 'items_html'],
  renewal_soon: ['order_id', 'project_id', 'amount'],
  expired: ['order_id', 'order_number', 'amount'],
  paid: ['order_id', 'order_number', 'amount', 'currency'],
}

test('каталог: переменные писем-заказов существуют в payload продюсеров (нет сырых {{…}})', () => {
  for (const t of EMAIL_TEMPLATES.filter((x) => x.group === 'orders')) {
    const allowed = PRODUCER_KEYS[t.key]
    if (!allowed) continue // invoice_ready/docs_ready — зарезервированы, продюсера пока нет
    for (const v of t.variables) {
      if (v === 'cabinet_url' || v === 'currency') continue // всегда подставляются outboxVars (currency — дефолт BYN)
      assert.ok(allowed.includes(v), t.key + ': переменная ' + v + ' отсутствует в payload продюсера')
    }
    const vars = outboxVars({ order_id: 'o', project_id: 'p', order_number: 'ST-1', amount: 1500, currency: 'BYN', items_html: '—' })
    const left = names(replaceVars(t.html, vars))
    assert.equal(left.size, 0, t.key + ': в письме остались подстановки ' + [...left].join(', '))
  }
})

test('stripVars: вычищает оставшиеся подстановки из html и темы', () => {
  assert.equal(stripVars('Привет {{bad}} и {{ .X }}!'), 'Привет  и !')
  assert.equal(stripVars('Пакет на сумму 1500 BYN'), 'Пакет на сумму 1500 BYN')
})

test('byKey: находит шаблон и не падает на мусоре', () => {
  assert.ok(byKey('paid'))
  assert.equal(byKey('nope'), undefined)
})
