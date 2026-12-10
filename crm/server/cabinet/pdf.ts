// >>> rust-anything: pdf-rs is on. `rust-anything disable ../../../rust/pdf-rs` removes this block.
// @ts-ignore
const __rustAnything_pdf_rs = ((p) => p && p.env.RUST_ANYTHING_MODE !== 'old' && p.env.RUST_ANYTHING_UNIT_PDF !== 'original' && (() => { try { const m = p.getBuiltinModule('node:module'); const at = p.getBuiltinModule('node:path').join(import.meta.dirname, "../../../rust/pdf-rs/index.cjs"); return m.createRequire(at)(at) } catch (e) { if (p.env.RUST_ANYTHING_MODE === 'new') throw e } })())(globalThis.process)
// @ts-ignore
if (__rustAnything_pdf_rs) { renderPdf = __rustAnything_pdf_rs.renderPdf }
// <<< rust-anything: pdf-rs
import { gunzipSync } from 'node:zlib'
import { PDFDocument, PDFString, rgb } from 'pdf-lib'
import { OFFER_DATE_LABEL, OFFER_DATE_LABEL_EN } from '../../shared/offer.js'
import fontkit from '@pdf-lib/fontkit'
import { INTER_TTF_GZ_B64 } from './font.js'
import { SIGNATURE_PNG_B64 } from './signatureAsset.js'

export type PdfKind = 'invoice' | 'act' | 'receipt'

export type PdfExecutor = {
  name?: string
  unp?: string
  okpo?: string
  address?: string
  account?: string
  bank?: string
  swift?: string
  director?: string
  directorShort?: string
  vat?: string
  phone?: string
  email?: string
}

export type PdfInput = {
  kind: PdfKind
  number: string
  date: Date
  orderNumber: string
  amount: number
  currency: string
  payerType: 'individual' | 'legal'
  buyer: Record<string, unknown>
  client: {
    name: string | null
    company: string | null
    email: string | null
    phone: string | null
    legal_name: string | null
    unp: string | null
    legal_address: string | null
    bank_details: string | null
    contact_position?: string | null
    contact_name?: string | null
  }
  items: { title: string; quantity: number; amount: number; credits?: number | null }[]
  expiresAt?: string | null
  language?: 'ru' | 'en'
  executor?: PdfExecutor
  /** Если не передан — используется встроенное факсимиле подписи. */
  signaturePng?: Uint8Array
  /** true — не рисовать подпись и место печати (например, для чека). */
  noSignature?: boolean
}

type ExecutorFull = {
  name: string
  unp: string
  okpo: string
  address: string
  account: string
  bank: string
  swift: string
  director: string
  directorShort: string
  vat: string
  phone: string
  email: string
}

// Реквизиты Исполнителя. Значения — из публичной оферты/docs; переопределяются через input.executor.
const EXECUTOR: ExecutorFull = {
  name: 'ООО «КИНГСГАРДЕН»',
  unp: '193999293',
  okpo: '511800215000',
  address: '220049, г. Минск, ул. Волгоградская, д.13, каб.213-155',
  account: 'BY06ALFA30122J89470010270000',
  bank: 'ЗАО «АЛЬФА-БАНК», ул. Сурганова, 43-47, 220013 г.',
  swift: 'ALFABY2X',
  director: 'Карпов Дмитрий Игоревич',
  directorShort: 'Карпов Д.И.',
  vat: 'НДС: не облагается',
  phone: '+375 (29) 954-51-51',
  email: 'hi@st96.by',
}

// Бренд: белый фон, Ink #09090B, Acid #D8FF3F (единственный зелёный), Inter.
const INK = rgb(0.035, 0.035, 0.043)
const DIM = rgb(0.42, 0.42, 0.45)
const FAINT = rgb(0.62, 0.62, 0.65)
const ACID = rgb(0.847, 1, 0.247)
const RULE = rgb(0.82, 0.82, 0.82)

const S = {
  ru: {
    invoice: 'Счёт на оплату',
    act: 'Акт оказанных услуг',
    receipt: 'Электронный чек',
    number: '№',
    from: 'от',
    payer: 'Плательщик',
    unp: 'УНП',
    address: 'Адрес',
    bank: 'Банк',
    account: 'Р/с',
    swift: 'SWIFT',
    email: 'Email',
    order: 'Заявка',
    item: 'Наименование',
    qty: 'Кол-во',
    amount: 'Сумма',
    total: 'Итого',
    invoice_note: 'Оплата по счёту в течение 5 календарных дней.',
    valid_until: 'Счёт действителен до',
    purpose: 'Назначение платежа',
    purpose_tail: 'Оказание услуг ST96 по заявке',
    act_note: 'Услуги оказаны в полном объёме, претензий по объёму и качеству нет.',
    act_unilateral: 'Акт сформирован и подписан Исполнителем в одностороннем порядке; двустороннее подписание не требуется (п. 6.1–6.2 Оферты).',
    offer_ref: 'Основание: публичная оферта, редакция от',
    receipt_note: 'Электронный чек сформирован на основании подтверждённой оплаты.',
    executor: 'Исполнитель',
    director: 'Директор',
    position: 'Должность',
    offer: 'Оплата счёта означает акцепт публичной оферты, редакция от',
    stamp: 'Место печати Заказчика',
    customer: 'Заказчик',
    signature: 'Подпись',
    generated: 'Документ сформирован автоматически',
    default_item: 'Услуги ST96',
    no_vat: 'НДС не облагается в связи с применением упрощённой системы налогообложения (подп. 1.2 п. 1 ст. 326 Налогового кодекса Республики Беларусь).',
  },
  en: {
    invoice: 'Invoice',
    act: 'Service Completion Act',
    receipt: 'E-receipt',
    number: 'No.',
    from: 'dated',
    payer: 'Payer',
    unp: 'Tax ID',
    address: 'Address',
    bank: 'Bank',
    account: 'Account',
    swift: 'SWIFT',
    email: 'Email',
    order: 'Order',
    item: 'Description',
    qty: 'Qty',
    amount: 'Amount',
    total: 'Total',
    invoice_note: 'Pay by invoice within 5 calendar days.',
    valid_until: 'Invoice valid until',
    purpose: 'Payment reference',
    purpose_tail: 'ST96 services, order',
    act_note: 'Services were rendered in full; there are no claims regarding scope or quality.',
    act_unilateral: 'The act is generated and signed by the Contractor unilaterally; bilateral signing is not required (Offer clauses 6.1–6.2).',
    offer_ref: 'Basis: public offer, version of',
    receipt_note: 'E-receipt generated on the basis of confirmed payment.',
    executor: 'Contractor',
    director: 'Director',
    position: 'Position',
    offer: 'Payment of this invoice constitutes acceptance of the public offer, version of',
    stamp: 'Customer stamp place',
    customer: 'Customer',
    signature: 'Signature',
    generated: 'Document generated automatically',
    default_item: 'ST96 services',
    no_vat: 'VAT is not charged due to the application of the simplified taxation system (subpara. 1.2, para. 1, Art. 326 of the Tax Code of the Republic of Belarus).',
  },
} as const

export async function renderPdf(input: PdfInput): Promise<Uint8Array> {
  const en = input.language === 'en'
  const t = en ? S.en : S.ru
  const offerLabel = en ? OFFER_DATE_LABEL_EN : OFFER_DATE_LABEL
  const ex: ExecutorFull = { ...EXECUTOR, ...(input.executor || {}) }
  const locale = en ? 'en-GB' : 'ru-RU'
  const money = (n: number, c: string) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' ' + c
  const dateFmt = (d: Date) => d.toLocaleDateString(locale)

  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const fontBytes = gunzipSync(Buffer.from(INTER_TTF_GZ_B64, 'base64'))
  // subset:false — иначе @pdf-lib/fontkit теряет часть кириллических глифов («абракадабра» в счёте).
  const font = await pdf.embedFont(fontBytes, { subset: false })
  const page = pdf.addPage([595.28, 841.89])
  const { width, height } = page.getSize()
  const left = 48
  const right = width - 48
  let y = height - 52

  const text = (s: string, size = 10, color = INK, x = left) => {
    page.drawText(s, { x, y, size, font, color, maxWidth: right - x })
  }
  const line = (s: string, size = 10, color = INK) => {
    text(s, size, color)
    y -= size + 6
  }
  const wrap = (s: string, maxW: number, size: number): string[] => {
    const words = s.split(/\s+/).filter(Boolean)
    const rows: string[] = []
    let cur = ''
    for (const w of words) {
      const next = cur ? cur + ' ' + w : w
      if (font.widthOfTextAtSize(next, size) > maxW && cur) {
        rows.push(cur)
        cur = w
      } else {
        cur = next
      }
    }
    if (cur) rows.push(cur)
    return rows
  }

  // ── Шапка ────────────────────────────────────────────────────────────
  text('ST96', 20, INK)
  y -= 15
  text(ex.name + ' · УНП ' + ex.unp, 8.5, DIM)
  y -= 10
  text(ex.address, 8.5, DIM)
  y -= 44

  // ── Титул ────────────────────────────────────────────────────────────
  text(t[input.kind], 17, INK)
  y -= 22
  text(t.number + ' ' + input.number + ' ' + t.from + ' ' + dateFmt(input.date), 9.5, DIM)
  y -= 12
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 1.2, color: ACID })
  y -= 20

  // ── Плательщик ──────────────────────────────────────────────────────
  const buyer = input.buyer || {}
  const legalName = String(buyer.legal_name || input.client.legal_name || input.client.company || input.client.name || '')
  const unp = String(buyer.unp || input.client.unp || '')
  const address = String(buyer.legal_address || input.client.legal_address || '')
  const iban = String(buyer.iban || '')
  const bic = String(buyer.bic || '')
  const bankName = String(buyer.bank_name || '')
  const bank = String(buyer.bank_details || input.client.bank_details || '')

  line(t.payer + ': ' + (legalName || '—'), 10)
  if (input.payerType === 'legal') {
    if (unp) line(t.unp + ': ' + unp, 9, DIM)
    if (address) {
      for (const row of wrap(t.address + ': ' + address, right - left, 9).slice(0, 2)) line(row, 9, DIM)
    }
    if (iban || bic || bankName) {
      line([bankName, iban ? t.account + ' ' + iban : '', bic ? t.swift + ' ' + bic : ''].filter(Boolean).join(' · '), 8.5, DIM)
    } else if (bank) {
      for (const row of wrap(t.bank + ': ' + bank, right - left, 8.5).slice(0, 2)) line(row, 8.5, DIM)
    }
  } else {
    if (input.client.email) line(t.email + ': ' + input.client.email, 9, DIM)
  }
  line(t.order + ': ' + input.orderNumber, 10)
  y -= 8

  // ── Позиции ─────────────────────────────────────────────────────────
  const colQty = right - 150
  const colAmount = right
  text(t.item, 8.5, DIM, left)
  text(t.qty, 8.5, DIM, colQty)
  text(t.amount, 8.5, DIM, colAmount - 46)
  y -= 13
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.5, color: RULE })
  y -= 12

  const fit = (s: string, maxW: number, size: number): string => {
    if (font.widthOfTextAtSize(s, size) <= maxW) return s
    let out = s
    while (out.length > 4 && font.widthOfTextAtSize(out + '…', size) > maxW) out = out.slice(0, -1)
    return out + '…'
  }
  const items = input.items.length ? input.items : [{ title: t.default_item, quantity: 1, amount: input.amount }]
  for (const item of items.slice(0, 10)) {
    if (y < 210) break
    const cr = item.credits && item.credits > 0
      ? ' · ' + new Intl.NumberFormat(locale).format(item.credits) + (en ? ' cr.' : ' кр.')
      : ''
    const crW = cr ? font.widthOfTextAtSize(cr, 8) : 0
    const titleFitted = fit(item.title, Math.max(80, colQty - left - 16 - crW), 9.5)
    text(titleFitted, 9.5, INK, left)
    if (cr) page.drawText(cr, { x: left + font.widthOfTextAtSize(titleFitted, 9.5), y, size: 8, font, color: DIM })
    text(String(item.quantity), 9.5, INK, colQty)
    text(money(item.amount, input.currency), 9.5, INK, colAmount - 70)
    y -= 14
  }
  y -= 4
  page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.6, color: RULE })
  y -= 20
  text(t.total + ': ' + money(input.amount, input.currency), 12.5, INK)
  y -= 16
  for (const row of wrap(t.no_vat, right - left, 8.5)) line(row, 8.5, DIM)

  // ── Примечания по типу ──────────────────────────────────────────────
  if (input.kind === 'invoice') {
    line(t.invoice_note, 9.5, DIM)
    if (input.expiresAt) line(t.valid_until + ' ' + dateFmt(new Date(input.expiresAt)) + '.', 8.5, DIM)
    line(t.purpose + ': ' + input.number + ' · ' + t.purpose_tail + ' ' + input.orderNumber, 8.5, DIM)
  } else if (input.kind === 'act') {
    line(t.act_note, 9.5, DIM)
  } else {
    line(t.receipt_note, 8.5, DIM)
  }
  y -= 10

  // ── Реквизиты и подписи ─────────────────────────────────────────────
  const contactPosition = String(buyer.contact_position || input.client.contact_position || '')
  const contactName = String(buyer.contact_name || input.client.contact_name || '')
  const offerUrl = 'https://st96.by/offer'

  if (input.kind === 'act') {
    // Акт: реквизиты двумя колонками и подписи обеих сторон.
    const colL = left
    const colR = left + 272
    const colW = right - colR
    const top = y
    const drawCol = (x: number, maxW: number, rows: string[]) => {
      let yy = top - 11
      for (const s of rows) {
        if (yy < 150) break
        page.drawText(s, { x, y: yy, size: 7.5, font, color: DIM, maxWidth: maxW })
        yy -= 11
      }
      return yy
    }
    const leftRows: string[] = [ex.name, 'УНП ' + ex.unp + ' · ОКПО ' + ex.okpo]
    leftRows.push(...wrap(ex.address, 250, 7.5).slice(0, 2))
    leftRows.push(ex.account, ex.bank, 'SWIFT ' + ex.swift + ' · ' + ex.phone, ex.email)
    const rightRows: string[] = [legalName || '—', 'УНП ' + (unp || '—')]
    if (address) rightRows.push(...wrap(address, colW, 7.5).slice(0, 2))
    if (bankName) rightRows.push(bankName)
    else if (bank) rightRows.push(...wrap(bank, colW, 7).slice(0, 2))
    if (iban) rightRows.push('Р/с ' + iban + (bic ? ' · SWIFT ' + bic : ''))

    text(t.executor, 8.5, INK, colL)
    const yl = drawCol(colL, 250, leftRows)
    text(t.customer, 8.5, INK, colR)
    const yr = drawCol(colR, colW, rightRows)

    const sigY = Math.max(Math.min(yl, yr) - 24, 150)
    y = sigY
    // Исполнитель: должность + ФИО + линия + факсимиле.
    text(t.director, 8, DIM, colL)
    text(ex.directorShort, 8, DIM, colL + 96)
    page.drawLine({ start: { x: colL + 52, y: sigY }, end: { x: colL + 90, y: sigY }, thickness: 0.5, color: FAINT })
    let sigH = 0
    if (!input.noSignature) {
      try {
        const img = await pdf.embedPng(input.signaturePng ?? Buffer.from(SIGNATURE_PNG_B64, 'base64'))
        const w = 92
        const h = (img.height / img.width) * w
        sigH = h
        // Линия проходит на ~78% высоты: верх подписи над линией, низ — под ней.
        page.drawImage(img, { x: colL + 48, y: sigY - h * 0.78, width: w, height: h })
      } catch {
        /* без факсимиле */
      }
    }
    // Заказчик: только реквизиты и ответственное лицо. Подпись и печать Заказчика не требуются:
    // акт формируется и подписывается Исполнителем в одностороннем порядке (п. 6.1–6.2 Оферты).
    text(contactPosition || t.position, 8, DIM, colR)
    text(contactName || '', 8, DIM, colR + 110)

    y = sigY - Math.max(sigH * 0.78, 46) - 12
    text(t.act_unilateral, 7.5, DIM)
    y -= 11
    text(t.offer_ref + ' ' + offerLabel + ':', 7.5, DIM)
    const actOfferY = y - 9
    page.drawText(offerUrl, { x: left, y: actOfferY, size: 8, font, color: INK })
    try {
      const link = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [left, actOfferY - 2, left + font.widthOfTextAtSize(offerUrl, 8), actOfferY + 9],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(offerUrl) },
      })
      page.node.addAnnot(pdf.context.register(link))
    } catch {
      /* без кликабельной ссылки — остаётся текстовый адрес */
    }
    y = actOfferY - 16
    text(t.generated + ' ' + dateFmt(new Date()) + '.', 7, FAINT)
    page.drawRectangle({ x: 0, y: 0, width, height: 5, color: ACID })
    return pdf.save()
  }

  // Счёт/чек: только подпись Исполнителя. Заказчик счёт не подписывает и не заверяет печатью:
  // оплата счёта = акцепт публичной оферты.
  text(t.executor + ':', 8.5, DIM)
  y -= 11
  text(ex.name + ', УНП ' + ex.unp + ', ОКПО ' + ex.okpo, 8, DIM)
  y -= 10
  text(ex.address, 8, DIM)
  y -= 10
  text(ex.account + ' · ' + ex.bank + ' · ' + ex.swift, 8, DIM)
  y -= 10
  text(ex.phone + ' · ' + ex.email, 8, DIM)
  y -= 42 // запас, чтобы факсимиле не наезжало на реквизиты

  const sigY = Math.max(y, 178)
  y = sigY
  text(t.director, 8.5, DIM)
  text(ex.directorShort, 8.5, DIM, left + 205)
  page.drawLine({ start: { x: left + 70, y: sigY }, end: { x: left + 200, y: sigY }, thickness: 0.6, color: FAINT })
  let sigH = 0
  if (!input.noSignature) {
    try {
      const img = await pdf.embedPng(input.signaturePng ?? Buffer.from(SIGNATURE_PNG_B64, 'base64'))
      const w = 100
      const h = (img.height / img.width) * w
      sigH = h
      page.drawImage(img, { x: left + 72, y: sigY - h * 0.78, width: w, height: h })
    } catch {
      /* без факсимиле */
    }
  }

  // Сноска на публичную оферту (акцепт оплатой) + кликабельная ссылка.
  y = sigY - Math.max(sigH * 0.78, 18) - 24
  text(t.offer + ' ' + offerLabel + ':', 7.5, DIM)
  const offerY = y - 12
  page.drawText(offerUrl, { x: left, y: offerY, size: 8, font, color: INK })
  try {
    const link = pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [left, offerY - 2, left + font.widthOfTextAtSize(offerUrl, 7.5), offerY + 9],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(offerUrl) },
    })
    page.node.addAnnot(pdf.context.register(link))
  } catch {
    /* без кликабельной ссылки — остаётся текстовый адрес */
  }

  y = offerY - 16
  text(t.generated + ' ' + dateFmt(new Date()) + '.', 7, FAINT)
  page.drawRectangle({ x: 0, y: 0, width, height: 5, color: ACID })
  return pdf.save()
}
