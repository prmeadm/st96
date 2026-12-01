import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mapAgentDoc } from '../../API-ST96/handlers/sale-agent'
import { documentsBlock, docText, type DocFacts } from '../shared/cabinet/docText'

// Документ, который ST96 формирует сама: с заявкой, сроком и позициями.
const raw = {
  id: 'doc-uuid-1',
  kind: 'invoice',
  number: 'СЧ-2026-001',
  status: 'issued',
  amount: 560,
  currency: 'BYN',
  issued_at: '2026-11-28T10:00:00.000Z',
  order_number: 'ЗАЯВКА-42',
  expires_at: '2026-12-28T10:00:00.000Z',
  items: [{ title: 'Сопровождение (Стандартный)', quantity: 1, amount: 560 }],
  legacy: false,
  text: 'Счёт № СЧ-2026-001. Сумма: 560 BYN, статус: выставлен. Заявка: ЗАЯВКА-42. Действует до: 28 декабря 2026. Позиции: Сопровождение (Стандартный) × 1 — 560 BYN',
}

test('прокси документов: не теряет поля, по которым строится текст', () => {
  const doc = mapAgentDoc(raw)
  assert.ok(doc)
  assert.equal(doc.order_number, 'ЗАЯВКА-42')
  assert.equal(doc.expires_at, '2026-12-28T10:00:00.000Z')
  assert.equal(doc.items?.length, 1)
  assert.equal(doc.items?.[0].title, 'Сопровождение (Стандартный)')
  assert.equal(doc.legacy, false)
  assert.equal(doc.text, raw.text)
})

test('раундтрип кабинет → прокси → промпт: позиции и заявка на месте', () => {
  const doc = mapAgentDoc(raw)
  assert.ok(doc)
  // даже без готового текста рендер из фактов сохраняет содержимое
  const fromFacts = documentsBlock('мой счёт', [{ ...doc, text: undefined } as DocFacts], { k: 1 })
  assert.match(fromFacts, /Позиции: Сопровождение \(Стандартный\) × 1 — 560 BYN/)
  assert.match(fromFacts, /Заявка: ЗАЯВКА-42/)
  assert.match(fromFacts, /Действует до: 28 декабря 2026/)
  // и с готовым текстом блок берёт именно его
  const ready = documentsBlock('мой счёт', [doc], { k: 1 })
  assert.match(ready, /Позиции: Сопровождение \(Стандартный\) × 1 — 560 BYN/)
  assert.equal(docText(doc), raw.text)
})

test('прокси документов: мусор и лишние поля отбрасываются', () => {
  assert.equal(mapAgentDoc(null), null)
  assert.equal(mapAgentDoc({ number: 1 }), null)
  assert.equal(mapAgentDoc({ number: 'X', text: 5 }), null)
  const doc = mapAgentDoc({ number: 'A-1', text: 't', kind: 'act', items: 'мусор', legacy: 'yes', extra: 'nope' })
  assert.ok(doc)
  assert.deepEqual(doc.items, [])
  assert.equal(doc.legacy, false)
  assert.equal((doc as unknown as Record<string, unknown>).extra, undefined)
  const longItems = Array.from({ length: 20 }, (_, i) => ({ title: 'i' + i, quantity: 1, amount: 1 }))
  const capped = mapAgentDoc({ number: 'B-2', text: 't', items: longItems })
  assert.equal(capped?.items?.length, 10)
  assert.equal(mapAgentDoc({ number: 'C-3', text: 'x'.repeat(2000) })?.text.length, 600)
})