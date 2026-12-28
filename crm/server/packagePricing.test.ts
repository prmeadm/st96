import assert from 'node:assert/strict'
import test from 'node:test'
import { agentPackagePrice, packageExtraPercent } from './packagePricing.js'
import type { DiscountRow } from '../shared/discounts.js'

type PeriodRow = { project_id: string; period_start: string; period_end: string; status: string }

function mockDb(projects: string[], periods: PeriodRow[]) {
  const chain = (data: unknown) => {
    const o: Record<string, unknown> = {}
    o.select = () => o
    o.eq = () => o
    o.in = () => o
    o.then = (resolve: (v: { data: unknown }) => void) => resolve({ data })
    return o
  }
  return {
    from(table: string) {
      return {
        select: () => chain(table === 'client_projects' ? projects.map((id) => ({ id })) : periods),
      }
    },
  }
}

const now = Date.now()
const iso = (days: number) => new Date(now + days * 86400000).toISOString()
const active = (project_id: string, startDays: number): PeriodRow => ({
  project_id,
  period_start: iso(startDays),
  period_end: iso(startDays + 30),
  status: 'active',
})

test('второй сайт: считается для нового проекта при активном первом агенте', async () => {
  const db = mockDb(['p1', 'p2'], [active('p1', -10)])
  assert.equal(await packageExtraPercent(db, 'c1', 'agent-professional', 'p2'), 35)
  assert.equal(await packageExtraPercent(db, 'c1', 'agent-business', 'p2'), 25)
  assert.equal(await packageExtraPercent(db, 'c1', 'agent-basic', 'p2'), 0)
})

test('второй сайт: продление первого проекта без скидки, второго — со скидкой', async () => {
  const db = mockDb(['p1', 'p2'], [active('p1', -10), active('p2', -2)])
  assert.equal(await packageExtraPercent(db, 'c1', 'agent-professional', 'p1'), 0)
  assert.equal(await packageExtraPercent(db, 'c1', 'agent-professional', 'p2'), 35)
})

test('второй сайт: без активного первого агента или одного проекта скидки нет', async () => {
  assert.equal(await packageExtraPercent(mockDb(['p1', 'p2'], []), 'c1', 'agent-professional', 'p2'), 0)
  assert.equal(await packageExtraPercent(mockDb(['p1'], [active('p1', -10)]), 'c1', 'agent-professional', 'p1'), 0)
  assert.equal(await packageExtraPercent(mockDb(['p1', 'p2'], [{ ...active('p1', -10), status: 'expired' }]), 'c1', 'agent-professional', 'p2'), 0)
})

test('цена второго агента складывает новогоднюю и годовую скидки', async () => {
  const promo: DiscountRow = { title: 'NY', kind: 'percent', value: 27, scope: 'packages', package_ids: ['pkg'], is_active: true }
  const db = mockDb(['p1', 'p2'], [active('p1', -10)])
  const price = agentPackagePrice(db, 'c1', { id: 'pkg', code: 'agent-professional', price: 480 }, 'p2', 1, [promo], now)
  assert.equal(await price, 182.4)
  const year = agentPackagePrice(db, 'c1', { id: 'pkg', code: 'agent-professional', price: 480 }, 'p2', 12, [promo], now)
  assert.equal(await year, 1036.8)
})
