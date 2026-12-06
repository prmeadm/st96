// Юнит-тесты сводки работы агента: окно, день отправки, текст, нормализация summary-доставки.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSummaryText, shouldSendSummary, summarySince } from './summary.js'
import { normalizeDelivery } from './settings.js'

test('summarySince: daily — сутки, weekly — 7 дней', () => {
  const now = new Date('2026-12-07T12:00:00Z')
  assert.equal(summarySince('daily', now).toISOString(), '2026-12-06T12:00:00.000Z')
  assert.equal(summarySince('weekly', now).toISOString(), '2026-11-30T12:00:00.000Z')
})

test('shouldSendSummary: daily всегда, weekly — только понедельник (UTC)', () => {
  const monday = new Date('2026-12-07T12:00:00Z') // 2026-12-07 — понедельник
  const tuesday = new Date('2026-12-08T12:00:00Z')
  assert.equal(shouldSendSummary('daily', monday), true)
  assert.equal(shouldSendSummary('daily', tuesday), true)
  assert.equal(shouldSendSummary('weekly', monday), true)
  assert.equal(shouldSendSummary('weekly', tuesday), false)
})

test('buildSummaryText: RU и EN содержат метрики и имя агента', () => {
  const stats = { conversations: 3, messages: 12, leads: 2, credits_used: 12, credits_left: 988 }
  const ru = buildSummaryText({ name: 'Помощник', site_url: 'https://client.by' }, stats, 'ru', 'daily')
  assert.ok(ru.includes('Помощник'))
  assert.ok(ru.includes('Диалогов: 3'))
  assert.ok(ru.includes('Новых заявок: 2'))
  assert.ok(ru.includes('Потрачено кредитов: 12'))
  assert.ok(ru.includes('Осталось кредитов: 988'))

  const en = buildSummaryText({ name: null }, stats, 'en', 'weekly')
  assert.ok(en.includes('AI agent'))
  assert.ok(en.includes('Last 7 days'))
  assert.ok(en.includes('Conversations: 3'))
  assert.ok(en.includes('Credits spent: 12'))
})

test('normalizeDelivery: summary — дефолт выключен, interval валидируется', () => {
  assert.deepEqual(normalizeDelivery(null).summary, { enabled: false, interval: 'daily' })
  const d = normalizeDelivery({ summary: { enabled: true, interval: 'weekly' } })
  assert.deepEqual(d.summary, { enabled: true, interval: 'weekly' })
  const bad = normalizeDelivery({ summary: { enabled: true, interval: 'hourly' } })
  assert.deepEqual(bad.summary, { enabled: true, interval: 'daily' })
})
