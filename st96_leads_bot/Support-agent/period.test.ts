import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memoryRepo } from '../../crm/server/memoryRepo'
import { activatePeriod, confirmInvoice, monthRange, spendCorrections, spendCredits, spendFeatures, startPeriod } from './period'
import { creditCost, DEFAULT_CREDIT_PRICES } from './types'
import { calcUpgrade } from './upgrade'

test('monthRange: период ровно месяц от даты подтверждения', () => {
  const { start, end } = monthRange('2026-11-20T10:00:00Z')
  assert.equal(start, '2026-11-20T10:00:00.000Z')
  assert.equal(end, '2026-12-20T10:00:00.000Z')
})

test('startPeriod создаёт pending_payment со снимком лимитов пакета', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id, status: 'active' })
  const pkg = await repo.insertPackage({ code: 'standard', title: 'Стандарт', corrections_limit: 5, features_limit: 2 })
  const period = await startPeriod(repo, pr.id, pkg, '2026-11-20T10:00:00Z')
  assert.equal(period.status, 'pending_payment')
  assert.equal(period.corrections_limit, 5)
  assert.equal(period.features_limit, 2)
  assert.equal(period.corrections_used, 0)
})

test('activatePeriod: период активен, прочие открытые закрыты', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'basic', title: 'Базовый' })
  const p1 = await startPeriod(repo, pr.id, pkg, '2026-11-01T00:00:00Z')
  const p2 = await startPeriod(repo, pr.id, pkg, '2026-11-20T00:00:00Z')
  await activatePeriod(repo, p2.id)
  assert.equal((await repo.getPeriod(p2.id))!.status, 'active')
  assert.equal((await repo.getPeriod(p1.id))!.status, 'expired')
})

test('confirmInvoice: paid_confirmed + активация связанного периода', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'basic', title: 'Базовый' })
  const period = await startPeriod(repo, pr.id, pkg)
  const inv = await repo.insertInvoice({ client_id: cl.id, kind: 'period', amount: 100, period_id: period.id })
  await confirmInvoice(repo, inv.id, 'admin-1')
  assert.equal((await repo.getInvoice(inv.id))!.status, 'paid_confirmed')
  assert.equal((await repo.getInvoice(inv.id))!.confirmed_by, 'admin-1')
  assert.equal((await repo.getPeriod(period.id))!.status, 'active')
})

test('spendCorrections: списывает правки и требует активного периода', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'standard', title: 'Стандарт', corrections_limit: 5 })
  const period = await startPeriod(repo, pr.id, pkg)
  await activatePeriod(repo, period.id)
  await spendCorrections(repo, pr.id, 2)
  assert.equal((await repo.getPeriod(period.id))!.corrections_used, 2)
  const pr2 = await repo.insertProject({ client_id: cl.id })
  await assert.rejects(spendCorrections(repo, pr2.id, 1), /активного/)
})

test('spendFeatures: списывает функции', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'premium', title: 'Премиум', features_limit: 10 })
  const period = await startPeriod(repo, pr.id, pkg)
  await activatePeriod(repo, period.id)
  await spendFeatures(repo, pr.id, 1)
  assert.equal((await repo.getPeriod(period.id))!.features_used, 1)
})

test('creditCost: база «обращение» + правки×edit / функции×feature', () => {
  const p = DEFAULT_CREDIT_PRICES // request 5, edit 20, feature 100
  assert.equal(creditCost(1, false, p), 25) // 5 + 1×20
  assert.equal(creditCost(3, false, p), 65) // 5 + 3×20
  assert.equal(creditCost(1, true, p), 105) // 5 + 1×100
  assert.equal(creditCost(2, true, p), 205) // 5 + 2×100
})

test('spendCredits: списывает кредиты ST и требует активного периода', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'standard', title: 'Стандарт' })
  const period = await startPeriod(repo, pr.id, pkg)
  await activatePeriod(repo, period.id)
  await spendCredits(repo, pr.id, 65)
  assert.equal((await repo.getPeriod(period.id))!.credits_used, 65)
  const pr2 = await repo.insertProject({ client_id: cl.id })
  await assert.rejects(spendCredits(repo, pr2.id, 1), /активного/)
})

test('monthRange: день клампится в целевом месяце (31.01 → 28.02)', () => {
  assert.equal(monthRange('2026-01-31T00:00:00Z').end, '2026-02-28T00:00:00.000Z')
  assert.equal(monthRange('2026-03-31T00:00:00Z').end, '2026-04-30T00:00:00.000Z')
  assert.equal(monthRange('2026-11-20T10:00:00Z').end, '2026-12-20T10:00:00.000Z')
})

test('currentPeriod предпочитает активный период при смене пакета (рядом pending)', async () => {
  const repo = memoryRepo()
  const cl = await repo.insertClient({ name: 'Мария' })
  const pr = await repo.insertProject({ client_id: cl.id })
  const pkg = await repo.insertPackage({ code: 'standard', title: 'Стандарт', corrections_limit: 5 })
  const oldP = await startPeriod(repo, pr.id, pkg, '2026-11-01T00:00:00Z')
  await activatePeriod(repo, oldP.id)
  await startPeriod(repo, pr.id, pkg, '2026-11-20T00:00:00Z') // новый pending рядом
  const cur = await repo.currentPeriod(pr.id)
  assert.equal(cur!.id, oldP.id, 'вернул активный, а не pending')
  await spendCorrections(repo, pr.id, 1)
  assert.equal((await repo.getPeriod(oldP.id))!.corrections_used, 1, 'списание идёт по активному периоду')
})

test('calcUpgrade: остаток дней зачитывается, при исчерпании лимитов — нет', () => {
  const base = { period_start: '2026-11-01T00:00:00Z', period_end: '2026-12-01T00:00:00Z' }
  const mid = calcUpgrade({ ...base, corrections_limit: 5, corrections_used: 2 }, 100, 200, '2026-11-15T00:00:00Z')
  assert.equal(mid.totalDays, 30)
  assert.equal(mid.remainingDays, 16)
  assert.equal(mid.credit, 53.33)
  assert.equal(mid.toPay, 146.67)
  const exhausted = calcUpgrade({ ...base, corrections_limit: 5, corrections_used: 5 }, 100, 200, '2026-11-15T00:00:00Z')
  assert.equal(exhausted.credit, 0)
  assert.equal(exhausted.toPay, 200)
})
