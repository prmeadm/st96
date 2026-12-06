import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deliveryIntentError } from './saleAgent/cabinetActions'
import { normalizeDelivery } from './saleAgent/settings'

// Включённый канал без реквизитов: normalizeDelivery() его гасит, поэтому проверяем
// само намерение клиента отдельно — иначе в кабинете переключатель молча выключится.
const intent = (raw: unknown, prev?: unknown) => deliveryIntentError(raw, normalizeDelivery(raw, prev))

test('доставка: email включён без адресов → email_required', () => {
  assert.equal(intent({ email: { enabled: true } })?.code, 'email_required')
  assert.equal(intent({ email: { enabled: true, addresses: [] } })?.code, 'email_required')
  assert.equal(intent({ email: { enabled: true, addresses: ['не-почта'] } })?.code, 'email_required')
})

test('доставка: email включён с адресом → ошибки нет', () => {
  assert.equal(intent({ email: { enabled: true, addresses: ['lead@example.by'] } }), null)
})

test('доставка: адреса из прошлого сохранения учитываются', () => {
  const prev = normalizeDelivery({ email: { enabled: true, addresses: ['lead@example.by'] } })
  assert.equal(intent({ email: { enabled: true } }, prev), null)
})

test('доставка: telegram включён без chat_id → telegram_chat_required', () => {
  assert.equal(intent({ telegram: { enabled: true } })?.code, 'telegram_chat_required')
  assert.equal(intent({ telegram: { enabled: true, chat_id: 'abc' } })?.code, 'telegram_chat_required')
  assert.equal(intent({ telegram: { enabled: true, chat_id: '-1001234567890' } }), null)
})

test('доставка: webhook включён без https-адреса → webhook_url_required', () => {
  assert.equal(intent({ webhook: { enabled: true } })?.code, 'webhook_url_required')
  assert.equal(intent({ webhook: { enabled: true, url: 'http://example.by/hook' } })?.code, 'webhook_url_required')
  assert.equal(intent({ webhook: { enabled: true, url: 'https://example.by/hook' } }), null)
})

test('доставка: выключенные каналы и мусор ошибок не дают', () => {
  assert.equal(intent({ email: { enabled: false } }), null)
  assert.equal(intent({ telegram: { enabled: false } }), null)
  assert.equal(intent({ webhook: { enabled: false } }), null)
  assert.equal(intent(undefined), null)
  assert.equal(intent('мусор'), null)
  assert.equal(intent({ summary: { enabled: true, interval: 'weekly' } }), null)
})
