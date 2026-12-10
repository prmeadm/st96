// Рабочая нагрузка для rust-anything profile: генерация PDF-документов кабинета.
// Это самая CPU-тяжёлая серверная операция ST96 (счёт/акт/чек в личном кабинете).
import { renderPdf } from '../crm/server/cabinet/pdf.js'

const client = {
  name: 'Иван Иванов', company: null, email: 'client@example.com', phone: '+375291234567',
  legal_name: null, unp: null, legal_address: null, bank_details: null,
}
const buyer = {
  legal_name: 'ООО «Ромашка Плюс»', unp: '193999293',
  legal_address: 'г. Минск, ул. Притыцкого 12, оф. 34',
  bank_details: 'BYN BY02ALKO11111111111111111111 ЗАО «Альфа-Банк»',
}

const N = Number(process.env.PDF_N ?? 30)

async function one(kind) {
  return renderPdf({
    kind,
    number: `${kind === 'invoice' ? 'СЧ' : kind === 'act' ? 'АКТ' : 'ЧЕК'}-2026-00000${Math.random() * 9 | 0}`,
    date: new Date('2026-11-26T10:00:00Z'),
    orderNumber: 'ST-2026-000001',
    amount: 1560.5,
    currency: 'BYN',
    payerType: 'legal',
    buyer,
    client,
    items: [
      { title: 'Пакет «Стандартный»: 50 заявок, воронка, Telegram-бот', quantity: 1, amount: 560 },
      { title: 'Докупка 1000 кредитов ИИ-агента', quantity: 1, amount: 1000.5 },
    ],
  })
}

const t0 = performance.now()
let total = 0
for (let i = 0; i < N; i++) {
  const kind = ['invoice', 'act', 'receipt'][i % 3]
  const bytes = await one(kind)
  total += bytes.length
}
const ms = performance.now() - t0
console.log(`rendered ${N} PDFs, ${total} bytes total, ${ms.toFixed(0)} ms (${(ms / N).toFixed(1)} ms/doc)`)
