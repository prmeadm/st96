import assert from 'node:assert/strict'
import test from 'node:test'
import { allowedAdminRowQuery, allowedAdminRpc, allowedAdminTable, maskAgentSecrets } from './adminDbPolicy.js'

test('прокси админки: только таблицы интерфейса и три RPC', () => {
  assert.equal(allowedAdminTable('leads'), true)
  assert.equal(allowedAdminTable('sale_agents'), true)
  assert.equal(allowedAdminTable('payment_settings'), false)
  assert.equal(allowedAdminTable('email_outbox'), false)
  assert.equal(allowedAdminTable('client_auth_tokens'), false)
  assert.equal(allowedAdminRpc('clients_by_note_words'), true)
  assert.equal(allowedAdminRpc('analytics_templates'), true)
  assert.equal(allowedAdminRpc('analytics_llm'), true)
  assert.equal(allowedAdminRpc('claim_broadcast_recipients'), false)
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
