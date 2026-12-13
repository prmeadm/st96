// Правила сегментов рассылок (SendPulse-подобные) и роботов CRM.
// Чистые функции без БД: их легко проверить, и они задают контракт для UI и сервера.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inAudience, segmentRuleMatches, type AudienceClient, type Segment } from './broadcasts.js'
import { bookingStatusForStage, normalizeActions, normalizeConditions, ruleMatches } from './crmAutomation.js'

const client = (patch: Partial<AudienceClient> = {}): AudienceClient => ({
  id: 'c1',
  tg_user_id: 1,
  tg_username: 'anna',
  name: 'Анна',
  phone: '+375291112233',
  email: 'anna@example.by',
  company: 'Студия «Лето»',
  language: 'ru',
  source: 'site_form',
  consent_at: new Date().toISOString(),
  opted_out_at: null,
  admin_topic_id: null,
  created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
  last_seen_at: new Date().toISOString(),
  client_kind: 'individual',
  legal_name: null,
  unp: null,
  legal_address: null,
  bank_details: null,
  services: ['producing'],
  interests: ['video'],
  tags: ['vip'],
  ...patch,
} as AudienceClient)

test('сегмент: текст, равно/не равно, пусто', () => {
  const c = client()
  assert.equal(segmentRuleMatches(c, { field: 'company', op: 'contains', value: 'лето' }), true)
  assert.equal(segmentRuleMatches(c, { field: 'company', op: 'not_contains', value: 'лето' }), false)
  assert.equal(segmentRuleMatches(c, { field: 'name', op: 'equals', value: 'анна' }), true)
  assert.equal(segmentRuleMatches(c, { field: 'name', op: 'not_equals', value: 'анна' }), false)
  assert.equal(segmentRuleMatches(c, { field: 'email', op: 'empty', value: '' }), false)
  assert.equal(segmentRuleMatches(c, { field: 'email', op: 'not_empty', value: '' }), true)
})

test('сегмент: списки (услуга/интерес/тег) и даты', () => {
  const c = client()
  assert.equal(segmentRuleMatches(c, { field: 'service', op: 'equals', value: 'producing' }), true)
  assert.equal(segmentRuleMatches(c, { field: 'service', op: 'equals', value: 'promotion' }), false)
  assert.equal(segmentRuleMatches(c, { field: 'tag', op: 'not_equals', value: 'vip' }), false)
  assert.equal(segmentRuleMatches(c, { field: 'interest', op: 'empty', value: '' }), false)
  const before = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const after = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  assert.equal(segmentRuleMatches(c, { field: 'created_at', op: 'after', value: before }), true)
  assert.equal(segmentRuleMatches(c, { field: 'created_at', op: 'before', value: before }), false)
  assert.equal(segmentRuleMatches(c, { field: 'created_at', op: 'before', value: after }), true)
})

test('сегмент: логика «все/любое» и исключения', () => {
  const c = client({ tags: ['vip', 'cold'] })
  const all: Segment = { rules: [{ field: 'tag', op: 'equals', value: 'vip' }, { field: 'company', op: 'contains', value: 'лето' }], match: 'all' }
  assert.equal(inAudience(c, all), true)
  const allBroken: Segment = { rules: [{ field: 'tag', op: 'equals', value: 'vip' }, { field: 'company', op: 'contains', value: 'зима' }], match: 'all' }
  assert.equal(inAudience(c, allBroken), false)
  const any: Segment = { rules: [{ field: 'tag', op: 'equals', value: 'nope' }, { field: 'company', op: 'contains', value: 'лето' }], match: 'any' }
  assert.equal(inAudience(c, any), true)
  assert.equal(inAudience(c, { rules: [], exclude: [{ field: 'tag', op: 'equals', value: 'cold' }] }), false)
  assert.equal(inAudience(c, { rules: [], exclude: [{ field: 'tag', op: 'equals', value: 'vip' }] }), false)
})

test('сегмент: без согласия и отписавшиеся не попадают никогда', () => {
  assert.equal(inAudience(client({ consent_at: null }), {}), false)
  assert.equal(inAudience(client({ opted_out_at: new Date().toISOString() }), {}), false)
  assert.equal(inAudience(client({ tg_user_id: null }), {}), false)
})

test('робот: новая заявка по источнику, услуге и сумме', () => {
  const rule = { trigger: 'lead_created' as const, conditions: { source: ['site_form'], service: ['producing'], min_amount: 1000 } }
  const event = { trigger: 'lead_created' as const, lead: { id: 'l1', source: 'site_form', service_key: 'producing', amount: 1500 } }
  assert.equal(ruleMatches(rule, event), true)
  assert.equal(ruleMatches({ ...rule, conditions: { ...rule.conditions, source: ['bot'] } }, event), false)
  assert.equal(ruleMatches({ ...rule, conditions: { ...rule.conditions, min_amount: 2000 } }, event), false)
})

test('робот: смена стадии учитывает «было → стало»', () => {
  const event = { trigger: 'stage_changed' as const, statusFrom: 'new', statusTo: 'in_progress', lead: { id: 'l1', status: 'in_progress' } }
  assert.equal(ruleMatches({ trigger: 'stage_changed', conditions: { status_from: ['new'], status_to: ['in_progress'] } }, event), true)
  assert.equal(ruleMatches({ trigger: 'stage_changed', conditions: { status_to: ['lost'] } }, event), false)
  assert.equal(ruleMatches({ trigger: 'lead_created', conditions: {} }, event), false)
})

test('робот: запись — тоже заявка, стадии маппятся в статус брони', () => {
  const event = { trigger: 'booking_created' as const, booking: { id: 'b1', service: 'support', name: 'Иван' } }
  assert.equal(ruleMatches({ trigger: 'booking_created', conditions: { service: ['support'] } }, event), true)
  assert.equal(ruleMatches({ trigger: 'booking_created', conditions: { service: ['producing'] } }, event), false)
  assert.equal(bookingStatusForStage('new'), 'pending')
  assert.equal(bookingStatusForStage('in_progress'), 'confirmed')
  assert.equal(bookingStatusForStage('won'), 'confirmed')
  assert.equal(bookingStatusForStage('lost'), 'rejected')
  assert.equal(bookingStatusForStage('spam'), 'rejected')
})

test('нормализация правил отбрасывает мусор из внешнего мира', () => {
  const actions = normalizeActions([
    { type: 'set_status', status: 'in_progress' },
    { type: 'set_status', status: 'hacked' },
    { type: 'tg_notify', text: 'привет' },
    { type: 'add_note', text: 'заметка' },
    { type: 'assign_tag', tag: ' vip ' },
    { type: 'unknown', status: 'won' },
  ])
  assert.deepEqual(actions.map((a) => a.type), ['set_status', 'tg_notify', 'add_note', 'assign_tag'])
  const cond = normalizeConditions({ source: ['site_form', 5], min_amount: -10 })
  assert.deepEqual(cond.source, ['site_form'])
  assert.equal(cond.min_amount, 0)
})
