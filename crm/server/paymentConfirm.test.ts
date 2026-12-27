import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmOrderPaid } from './paymentConfirm'

type Row = Record<string, any>

/** Минимальный Supabase-подобный fake для сценариев confirmOrderPaid / ensureModuleForOrder. */
function fakeDb(initial: { order: Row; rpc?: (name: string, args: any) => { data?: any; error?: any } }) {
  const state = { order: { ...initial.order } }
  const rpcCalls: { name: string; args: any }[] = []
  const updates: { table: string; patch: Row }[] = []

  const filtered = (rows: Row[], filters: [string, unknown][]) =>
    rows.filter((r) => filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)))

  const makeQuery = (table: string) => {
    const q: { action: 'select' | 'update'; filters: [string, unknown][]; patch?: Row } = { action: 'select', filters: [] }
    const rows = () => (table === 'orders' ? [state.order] : table === 'order_items' || table === 'client_projects' ? [] : [])
    const resolve = () => {
      if (q.action === 'update') {
        if (table === 'orders' && q.filters.every(([k, v]) => (Array.isArray(v) ? v.includes(state.order[k]) : state.order[k] === v))) {
          Object.assign(state.order, q.patch || {})
        }
        if (q.patch) updates.push({ table, patch: q.patch })
        return { data: null, error: null }
      }
      return { data: filtered(rows(), q.filters), error: null }
    }
    const chain: any = {
      select() { return chain },
      update(patch: Row) { q.action = 'update'; q.patch = patch; return chain },
      eq(k: string, v: unknown) { q.filters.push([k, v]); return chain },
      in(k: string, v: unknown[]) { q.filters.push([k, v]); return chain },
      order() { return chain },
      limit() { return chain },
      maybeSingle() {
        const r = resolve()
        return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error })
      },
      then(resolveFn: any, rejectFn: any) { return Promise.resolve(resolve()).then(resolveFn, rejectFn) },
    }
    return chain
  }

  const db = {
    from: (table: string) => makeQuery(table),
    rpc: async (name: string, args: any) => {
      rpcCalls.push({ name, args })
      if (initial.rpc) return initial.rpc(name, args)
      if (name === 'sale_agent_provision') return { data: null, error: null }
      return { data: { ok: true }, error: null }
    },
  }
  return { db, state, rpcCalls, updates }
}

test('автоподтверждение: юрлицо не активируется банковским путём', async () => {
  const f = fakeDb({ order: { id: 'o1', payer_type: 'legal', status: 'pending_payment' } })
  await confirmOrderPaid(f.db, 'o1')
  assert.equal(f.rpcCalls.filter((c) => c.name === 'cabinet_confirm_payment').length, 0)
  assert.equal(f.state.order.status, 'pending_payment')
})

test('автоподтверждение: физлицо активируется через RPC', async () => {
  const f = fakeDb({
    order: { id: 'o1', payer_type: 'individual', status: 'pending_payment', client_id: 'c1', project_id: null },
    rpc: (name) => {
      if (name === 'cabinet_confirm_payment') return { data: { ok: true, period_ids: ['p1'] } }
      return { data: null, error: null }
    },
  })
  await confirmOrderPaid(f.db, 'o1')
  const confirm = f.rpcCalls.filter((c) => c.name === 'cabinet_confirm_payment')
  assert.equal(confirm.length, 1)
  assert.deepEqual(confirm[0].args, { p_order_id: 'o1', p_admin: null })
})

test('автоподтверждение: при сетевой ошибке RPC — повтор и страховочный paid для физлица', async () => {
  const f = fakeDb({
    order: { id: 'o1', payer_type: 'individual', status: 'pending_payment', client_id: 'c1', project_id: null },
    rpc: (name) => (name === 'cabinet_confirm_payment' ? { data: null, error: { message: 'network' } } : { data: null, error: null }),
  })
  await confirmOrderPaid(f.db, 'o1')
  assert.equal(f.rpcCalls.filter((c) => c.name === 'cabinet_confirm_payment').length, 2)
  assert.equal(f.state.order.status, 'paid')
})

test('автоподтверждение: amount_mismatch не помечает заказ оплаченным и не ретраится', async () => {
  const f = fakeDb({
    order: { id: 'o1', payer_type: 'individual', status: 'pending_payment', client_id: 'c1', project_id: null },
    rpc: (name) => (name === 'cabinet_confirm_payment' ? { data: { error: 'amount_mismatch', paid_minor: 100 } } : { data: null, error: null }),
  })
  await confirmOrderPaid(f.db, 'o1')
  assert.equal(f.rpcCalls.filter((c) => c.name === 'cabinet_confirm_payment').length, 1)
  assert.equal(f.state.order.status, 'pending_payment')
})

test('автоподтверждение: payer_requires_admin не активирует заказ', async () => {
  const f = fakeDb({
    order: { id: 'o1', payer_type: 'individual', status: 'pending_payment', client_id: 'c1', project_id: null },
    rpc: (name) => (name === 'cabinet_confirm_payment' ? { data: { error: 'payer_requires_admin' } } : { data: null, error: null }),
  })
  await confirmOrderPaid(f.db, 'o1')
  assert.equal(f.state.order.status, 'pending_payment')
})
