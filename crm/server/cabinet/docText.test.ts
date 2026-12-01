import assert from 'node:assert/strict'
import test from 'node:test'
import {
  renderDocumentText,
  scoreDocument,
  pickRelevantDocuments,
  documentsBlock,
  type DocFacts,
} from '../../shared/cabinet/docText'

const invoice: DocFacts = {
  id: 'd1',
  kind: 'invoice',
  number: 'СЧ-14',
  status: 'issued',
  amount: 320,
  currency: 'BYN',
  issued_at: '2026-11-12T10:00:00.000Z',
  order_number: 'ЗК-3',
  expires_at: '2026-11-17T10:00:00.000Z',
  items: [{ title: 'Поддержка сайта, ноябрь', quantity: 1, amount: 320 }],
}

const act: DocFacts = {
  id: 'd2',
  kind: 'act',
  number: 'А-7',
  status: 'issued',
  amount: 1490,
  currency: 'BYN',
  issued_at: '2026-10-01T09:00:00.000Z',
}

test('документ: текст читается человеком и содержит все ключевые поля', () => {
  const text = renderDocumentText(invoice)
  assert.match(text, /^Счёт № СЧ-14 от 12 ноября 2026/)
  assert.match(text, /Сумма: 320 BYN, статус: выставлен/)
  assert.match(text, /Заявка: ЗК-3/)
  assert.match(text, /Действует до: 17 ноября 2026/)
  assert.match(text, /Поддержка сайта, ноябрь × 1 — 320 BYN/)
  assert.ok(text.length <= 600)
})

test('документ: акт без позиций и legacy-файл не выдумывают лишнего', () => {
  const text = renderDocumentText({ ...act, legacy: true })
  assert.match(text, /Акт № А-7/)
  assert.match(text, /Сумма: 1 490 BYN/)
  assert.match(text, /прежней системы/)
  assert.doesNotMatch(text, /Позиции/)
})

test('поиск: номер счёта важнее остальных совпадений', () => {
  const docs = [act, invoice]
  assert.equal(pickRelevantDocuments('что в счёте СЧ-14?', docs, { k: 1 })[0].id, 'd1')
  assert.equal(pickRelevantDocuments('покажи акт', docs, { k: 1 })[0].id, 'd2')
  assert.ok(scoreDocument('счёт СЧ-14', invoice) > scoreDocument('счёт СЧ-14', act))
})

test('поиск: пустой запрос отдаёт свежие документы, лимиты соблюдаются', () => {
  const picked = pickRelevantDocuments('', [invoice, act], { k: 2 })
  assert.deepEqual(picked.map((d) => d.id), ['d1', 'd2'])
  const one = pickRelevantDocuments('', [invoice, act], { k: 1 })
  assert.equal(one.length, 1)
  const many = Array.from({ length: 10 }, (_, i) => ({ ...invoice, id: 'x' + i, number: 'СЧ-' + i }))
  const block = documentsBlock('', many, { k: 5, maxChars: 700 })
  assert.ok(block.length <= 900)
  assert.equal(pickRelevantDocuments('нет такого', [invoice], { k: 2 }).length, 1)
  assert.equal(pickRelevantDocuments('', [], {}).length, 0)
})

test('блок документов: заголовок и границы', () => {
  const block = documentsBlock('счёт', [invoice, act], { k: 2 })
  assert.match(block, /^Документы клиента/)
  assert.match(block, /СЧ-14/)
  assert.equal(documentsBlock('счёт', []), '')
})