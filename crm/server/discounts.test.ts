import assert from 'node:assert/strict'
import test from 'node:test'
import { discountedAmount, monthlyPrice, pickDiscount, type DiscountRow } from '../shared/discounts.js'

const pct: DiscountRow = { title: 'NY', kind: 'percent', value: 27, scope: 'packages', package_ids: ['p1'], starts_at: '2026-12-28T00:00:00Z', ends_at: '2027-01-13T20:59:59Z', is_active: true }

test('percent discount: month and stacked year', () => {
  assert.equal(discountedAmount(250, 1, { kind: 'percent', value: 27 }), 182.5)
  assert.equal(discountedAmount(250, 12, { kind: 'percent', value: 27 }), 1590)
  assert.equal(monthlyPrice(250, false, { kind: 'percent', value: 27 }), 182.5)
  assert.equal(monthlyPrice(250, true, { kind: 'percent', value: 27 }), 132.5)
})

test('amount discount: month and year', () => {
  assert.equal(discountedAmount(250, 1, { kind: 'amount', value: 30 }), 220)
  assert.equal(discountedAmount(250, 12, { kind: 'amount', value: 30 }), 2112)
  assert.equal(discountedAmount(20, 1, { kind: 'amount', value: 30 }), 0)
})

test('no discount keeps base and annual 20%', () => {
  assert.equal(discountedAmount(250, 1, null), 250)
  assert.equal(discountedAmount(250, 12, null), 2400)
})

test('scope, dates and best-of selection', () => {
  const now = Date.parse('2026-12-29T00:00:00Z')
  assert.equal(pickDiscount([pct], { kind: 'package', packageId: 'p1' }, 250, 1, now)?.value, 27)
  assert.equal(pickDiscount([pct], { kind: 'package', packageId: 'p2' }, 250, 1, now), null)
  assert.equal(pickDiscount([pct], { kind: 'catalog', catalogItemId: 'c1' }, 250, 1, now), null)
  assert.equal(pickDiscount([pct], { kind: 'package', packageId: 'p1' }, 250, 1, Date.parse('2027-01-14T00:00:00Z')), null)
  assert.equal(pickDiscount([pct], { kind: 'package', packageId: 'p1' }, 250, 1, Date.parse('2026-12-27T00:00:00Z')), null)
  const amount: DiscountRow = { title: 'A', kind: 'amount', value: 70, scope: 'all', is_active: true }
  assert.equal(pickDiscount([pct, amount], { kind: 'package', packageId: 'p1' }, 250, 1, now)?.value, 70)
})

test('second site discount stacks with promo and annual', () => {
  assert.equal(discountedAmount(780, 1, { kind: 'percent', value: 27 }, 35), 296.4)
  assert.equal(discountedAmount(480, 12, { kind: 'percent', value: 27 }, 25), 1612.8)
  assert.equal(monthlyPrice(780, true, { kind: 'percent', value: 27 }, 35), 140.4)
})
