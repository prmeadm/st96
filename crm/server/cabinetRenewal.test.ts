import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findOpenRenewal } from '../../API-ST96/handlers/cabinet-admin.js'

function dbWith(data: unknown) {
  const query = {
    select() { return query },
    eq() { return query },
    in() { return query },
    maybeSingle: async () => ({ data }),
  }
  return { from: () => query }
}

test('ручное продление повторно возвращает уже открытый заказ', async () => {
  const order = { id: 'o1', number: 'ST-2026-1', amount: 120, currency: 'BYN', status: 'pending_payment' }
  assert.deepEqual(await findOpenRenewal(dbWith(order), 'client-1', 'project-1'), order)
})

test('ручное продление разрешено, если открытого заказа нет', async () => {
  assert.equal(await findOpenRenewal(dbWith(null), 'client-1', 'project-1'), null)
})
