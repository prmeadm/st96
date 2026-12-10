// Speed comparison: the Rust port against the original TypeScript implementation.
//
// Usage (the original is TypeScript, so this file is run through tsx):
//   npx tsx tools/bench.mjs            # 20 documents through each
//   N=50 npx tsx tools/bench.mjs       # a longer run
//
// The workload is the one of `rust/bench-workload.mjs`: a mix of invoices, acts and receipts
// with two positions (one with credits) and the legal-entity payer of the cabinet.
import { performance } from 'node:perf_hooks'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const crate = resolve(here, '..')
const repo = resolve(crate, '../..')
const N = Number(process.env.N ?? 20)

const entry = resolve(crate, 'index.cjs')
if (!existsSync(entry)) throw new Error(`no built module at ${entry}; run rust-anything build`)
const require = createRequire(import.meta.url)
const port = require(entry)

const client = {
  name: 'Иван Иванов',
  company: null,
  email: 'client@example.com',
  phone: '+375291234567',
  legal_name: null,
  unp: null,
  legal_address: null,
  bank_details: null,
}
const buyer = {
  legal_name: 'ООО «Ромашка Плюс»',
  unp: '193999293',
  legal_address: 'г. Минск, ул. Притыцкого 12, оф. 34',
  bank_details: 'BYN BY02ALKO11111111111111111111 ЗАО «Альфа-Банк»',
}

const inputs = Array.from({ length: N }, (_, i) => {
  const kind = ['invoice', 'act', 'receipt'][i % 3]
  const prefix = kind === 'invoice' ? 'СЧ' : kind === 'act' ? 'АКТ' : 'ЧЕК'
  return {
    kind,
    number: `${prefix}-2026-${String(i + 1).padStart(6, '0')}`,
    date: new Date('2026-11-26T10:00:00Z'),
    orderNumber: 'ST-2026-000001',
    amount: 1560.5,
    currency: 'BYN',
    payerType: 'legal',
    buyer,
    client,
    items: [
      { title: 'Пакет «Стандартный»: 50 заявок, воронка, Telegram-бот', quantity: 1, amount: 560, credits: 50 },
      { title: 'Докупка 1000 кредитов ИИ-агента', quantity: 1, amount: 1000.5, credits: 1000 },
    ],
  }
})

/** Renders the workload and returns the time per document and the size per document. */
const measure = async (label, render) => {
  await render(inputs[0]) // warm-up: caches and page faults stay out of the measurement
  const started = performance.now()
  let bytes = 0
  for (const input of inputs) bytes += (await render(input)).length
  const elapsed = performance.now() - started
  const perDoc = elapsed / N
  console.log(
    `${label.padEnd(22)} ${String(N).padStart(3)} docs  ${elapsed.toFixed(0).padStart(6)} ms  ` +
      `${perDoc.toFixed(1).padStart(7)} ms/doc  ${Math.round(bytes / N / 1024).toString().padStart(4)} KB/doc`,
  )
  return { perDoc, kb: Math.round(bytes / N / 1024) }
}

const rust = await measure('rust (pdf-rs)', async (input) => port.renderPdf(input))

let original = null
try {
  process.env.RUST_ANYTHING_UNIT_PDF = 'original' // «original» — настоящий TS; без kill-switch pdf.ts после enable отдаёт Rust
  const { renderPdf } = await import(resolve(repo, 'crm/server/cabinet/pdf.ts'))
  original = await measure('typescript (pdf.ts)', async (input) => renderPdf(input))
} catch (error) {
  console.log(`\nthe original was not measured: ${error.message}`)
}

if (original) {
  console.log(
    `\nspeed-up: ${(original.perDoc / rust.perDoc).toFixed(1)}x ` +
      `(${rust.perDoc.toFixed(1)} vs ${original.perDoc.toFixed(1)} ms/doc), ` +
      `document ${(original.kb / rust.kb).toFixed(1)}x smaller (${rust.kb} vs ${original.kb} KB)`,
  )
}
