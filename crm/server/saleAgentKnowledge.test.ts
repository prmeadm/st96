import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSaleKnowledge, SALE_AGENT_PLANS } from '../shared/data/saleAgentKnowledge'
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

test('sale-agent knowledge: тарифы САМОГО агента есть и отличаются от поддержки', () => {
  const k = buildSaleKnowledge()
  assert.ok(k.includes('Sale AI-agent'), 'нет упоминания продукта')
  for (const p of SALE_AGENT_PLANS) {
    assert.ok(k.includes(p.name + ' — ' + p.price), 'нет тарифа агента: ' + p.name)
  }
  assert.ok(k.includes('250') && k.includes('1290'), 'цены агента 250/1290 должны быть в знаниях')
  assert.ok(k.includes('1 сообщение = 1 кредит'), 'в знаниях должна быть связка «1 сообщение = 1 кредит»')
  assert.ok(k.includes('тарифы поддержки') || k.includes('Тарифы поддержки'), 'тарифы поддержки должны быть помечены отдельно')
})
