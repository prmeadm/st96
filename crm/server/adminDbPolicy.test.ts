import assert from 'node:assert/strict'
import test from 'node:test'
import { adminTableAccess, allowedAdminRowQuery, allowedAdminRpc, allowedAdminTable, maskAdminData, maskAgentSecrets } from './adminDbPolicy.js'

test('матрица ролей: каждая роль видит только свои разделы', () => {
  assert.equal(allowedAdminTable('leads', 'owner'), true)
  assert.equal(adminTableAccess('leads', 'owner'), 'rw')
  assert.equal(adminTableAccess('leads', 'manager'), 'rw')
  assert.equal(adminTableAccess('leads', 'support'), 'rw')
  assert.equal(adminTableAccess('leads', 'analyst'), 'r')
  assert.equal(adminTableAccess('leads', 'billing'), 'r')

  // Служебные таблицы не доступны никому через прокси.
  for (const role of ['owner', 'manager', 'support', 'analyst', 'billing']) {
    assert.equal(allowedAdminTable('payment_settings', role), false)
    assert.equal(allowedAdminTable('email_outbox', role), false)
    assert.equal(allowedAdminTable('client_auth_tokens', role), false)
  }

  // Менеджер не пишет в биллинг, поддержка — в воронки/рассылки.
  assert.equal(adminTableAccess('invoices', 'manager'), 'r')
  assert.equal(adminTableAccess('invoices', 'billing'), 'rw')
  assert.equal(adminTableAccess('funnels', 'support'), null)
  assert.equal(adminTableAccess('broadcasts', 'support'), null)
  assert.equal(adminTableAccess('messages', 'support'), 'rw')
  assert.equal(adminTableAccess('messages', 'billing'), null)
  assert.equal(adminTableAccess('messages', 'analyst'), null)

  // Аналитик — только чтение.
  assert.equal(adminTableAccess('packages', 'analyst'), 'r')
  assert.equal(adminTableAccess('admins', 'analyst'), 'r')
  assert.equal(adminTableAccess('app_settings', 'analyst'), null)
})

test('RPC доступны по роли', () => {
  assert.equal(allowedAdminRpc('clients_by_note_words', 'support'), true)
  assert.equal(allowedAdminRpc('clients_by_note_words', 'analyst'), false)
  assert.equal(allowedAdminRpc('analytics_templates', 'analyst'), true)
  assert.equal(allowedAdminRpc('analytics_llm', 'manager'), true)
  assert.equal(allowedAdminRpc('analytics_llm', 'support'), false)
  assert.equal(allowedAdminRpc('claim_broadcast_recipients', 'owner'), false)
})

test('admins: только своя строка на чтение, запись и чужие строки запрещены', () => {
  const uid = 'u-1'
  assert.equal(allowedAdminRowQuery([['select', ['user_id']], ['eq', 'user_id', uid]], uid), true)
  assert.equal(allowedAdminRowQuery([['select', ['user_id']], ['eq', 'user_id', 'u-2']], uid), false)
  assert.equal(allowedAdminRowQuery([['update', { role: 'owner' }], ['eq', 'user_id', uid]], uid), false)
  assert.equal(allowedAdminRowQuery([['delete'], ['eq', 'user_id', uid]], uid), false)
  assert.equal(allowedAdminRowQuery([['select', ['user_id']]], uid), false)
  assert.equal(allowedAdminRowQuery([['select', ['user_id']], ['eq', 'user_id', uid]], ''), false)
})

test('секреты агента маскируются, структура для UI сохраняется', () => {
  assert.deepEqual(
    maskAgentSecrets([{ id: 'a', secrets_enc: { telegram_bot_token: 'enc1', webhook_secret: '' } }]),
    [{ id: 'a', secrets_enc: { telegram_bot_token: '***' } }],
  )
  assert.deepEqual(maskAgentSecrets({ id: 'a', secrets_enc: null }), { id: 'a', secrets_enc: null })
  assert.deepEqual(maskAgentSecrets({ id: 'a', name: 'x' }), { id: 'a', name: 'x' })
})

test('ПД клиентов: менеджер/поддержка не видят реквизиты, аналитик — контакты', () => {
  const client = { id: 'c1', name: 'Иван', phone: '+375291234567', email: 'a@b.c', unp: '123', bank_details: 'р/с', legal_name: 'ООО', legal_address: 'адрес' }

  assert.deepEqual(maskAdminData('clients', 'owner', client), client)
  assert.deepEqual(maskAdminData('clients', 'billing', client), client)

  const manager = maskAdminData('clients', 'manager', client) as Record<string, unknown>
  assert.equal(manager.phone, '+375291234567')
  assert.equal(manager.email, 'a@b.c')
  assert.equal(manager.unp, '***')
  assert.equal(manager.bank_details, '***')
  assert.equal(manager.legal_address, '***')
  assert.equal(manager.legal_name, '***')

  const support = maskAdminData('clients', 'support', client) as Record<string, unknown>
  assert.equal(support.phone, '+375291234567')
  assert.equal(support.unp, '***')

  const analyst = maskAdminData('clients', 'analyst', client) as Record<string, unknown>
  assert.equal(analyst.id, 'c1')
  assert.equal(analyst.name, '***')
  assert.equal(analyst.phone, '***')
  assert.equal(analyst.email, '***')
  assert.equal(analyst.unp, '***')
})

test('ПД лидов и заявок Sale AI: аналитик видит только обезличенные строки', () => {
  const lead = { id: 'l1', name: 'Иван', phone: '+375', email: 'a@b.c', telegram: '@ivan', source: 'site', status: 'new' }
  const analystLead = maskAdminData('leads', 'analyst', [lead]) as Record<string, unknown>[]
  assert.equal(analystLead[0].id, 'l1')
  assert.equal(analystLead[0].source, 'site')
  assert.equal(analystLead[0].name, '***')
  assert.equal(analystLead[0].phone, '***')
  assert.equal(analystLead[0].email, '***')
  assert.equal(analystLead[0].telegram, '***')

  const managerLead = maskAdminData('leads', 'manager', lead) as Record<string, unknown>
  assert.equal(managerLead.phone, '+375')

  const saleLead = { id: 's1', name: 'Иван', contact: '+375', contact_text: 'звоните', context: { phone: '+375' }, status: 'new' }
  const masked = maskAdminData('sale_agent_leads', 'analyst', saleLead) as Record<string, unknown>
  assert.equal(masked.status, 'new')
  assert.equal(masked.name, '***')
  assert.equal(masked.contact, '***')
  assert.equal(masked.contact_text, '***')
  assert.equal(masked.context, '***')
})

test('секреты агента маскируются для любой роли, включая владельца', () => {
  const row = { id: 'a', secrets_enc: { telegram_bot_token: 'enc1' } }
  for (const role of ['owner', 'manager', 'analyst']) {
    const out = maskAdminData('sale_agents', role, row) as { secrets_enc: Record<string, string> }
    assert.equal(out.secrets_enc.telegram_bot_token, '***')
  }
})
