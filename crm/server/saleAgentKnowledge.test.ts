import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSaleKnowledge } from '../shared/data/saleAgentKnowledge'
import { services } from '../shared/data/services'

test('sale-agent knowledge: строится из каталога услуг', () => {
  const k = buildSaleKnowledge()
  assert.ok(k.length > 100, 'блок знаний не пустой')
  for (const s of services) {
    const name = s.navLabel || s.title.join(' ')
    assert.ok(k.includes(name), 'нет услуги в знаниях: ' + name)
  }
})

test('sale-agent knowledge: тарифы поддержки попадают в знания', () => {
  const k = buildSaleKnowledge()
  const withPricing = services.find((s) => s.pricing?.plans?.length)
  assert.ok(withPricing, 'в каталоге есть услуга с тарифами')
  for (const p of withPricing!.pricing!.plans) {
    assert.ok(k.includes(p.name), 'нет тарифа: ' + p.name)
  }
})
