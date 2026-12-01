// Человекочитаемое содержимое документов кабинета для AI-агента.
// Текст строится из тех же данных, из которых рендерится PDF (billing_documents +
// orders + order_items), поэтому агент пересказывает ровно то, что видит клиент в файле.

export type DocKind = 'invoice' | 'act' | 'receipt'

export type DocFacts = {
  /** готовый текст документа, если сервер уже отрендерил его (приоритетнее повторного рендера) */
  text?: string
  id: string
  kind: DocKind
  number: string
  status: string
  amount: number
  currency: string
  issued_at: string | null
  order_number?: string | null
  expires_at?: string | null
  buyer?: string | null
  items?: { title: string; quantity: number; amount: number }[]
  legacy?: boolean
}

const KIND_RU: Record<DocKind, string> = {
  invoice: 'счёт',
  act: 'акт',
  receipt: 'чек',
}

const STATUS_RU: Record<string, string> = {
  draft: 'черновик',
  issued: 'выставлен',
  void: 'аннулирован',
}

const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

function money(v: number, currency: string): string {
  const n = Math.round(Number(v) || 0)
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ' + (currency || 'BYN')
}

export function docDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear()
}

// Текст одного документа: вид, номер, дата, статус, сумма, назначение, позиции.
export function renderDocumentText(d: DocFacts): string {
  const kind = KIND_RU[d.kind] || 'документ'
  const head = kind.charAt(0).toUpperCase() + kind.slice(1) + ' № ' + d.number
  const date = docDate(d.issued_at)
  const parts: string[] = [head + (date ? ' от ' + date : '')]
  const sum = 'Сумма: ' + money(Number(d.amount), d.currency)
  parts.push(sum + ', статус: ' + (STATUS_RU[d.status] || d.status))
  if (d.order_number) parts.push('Заявка: ' + d.order_number)
  if (d.expires_at) {
    const till = docDate(d.expires_at)
    if (till) parts.push('Действует до: ' + till)
  }
  const items = Array.isArray(d.items) ? d.items.slice(0, 6) : []
  if (items.length) {
    const list = items
      .map((i) => {
        const t = String(i.title || '').trim().slice(0, 80)
        return (t || 'услуга') + ' × ' + (Number(i.quantity) || 1) + ' — ' + money(Number(i.amount), d.currency)
      })
      .join('; ')
    parts.push('Позиции: ' + list)
  } else if (d.kind === 'receipt') {
    parts.push('Назначение: оплата услуг ST96')
  }
  if (d.legacy) parts.push('Файл загружен из прежней системы: содержимое хранится только в PDF в кабинете.')
  return parts.join('. ').trim().slice(0, 600)
}

const KIND_WORDS: [DocKind, RegExp][] = [
  ['invoice', /сч[её]т|invoice|оплат/i],
  ['act', /акт|act\b|сверк/i],
  ['receipt', /чек|receipt/i],
]

const MONTH_WORDS = MONTHS.map((m) => m.slice(0, 4))

function norm(v: string): string {
  return v.toLowerCase().replace(/[^0-9a-zа-яё]+/gi, ' ').trim()
}

// Насколько документ похож на то, о чём спрашивает клиент.
export function scoreDocument(query: string, d: DocFacts): number {
  const q = norm(query)
  if (!q) return 0
  const digits = (s: string) => (s.match(/\d+/g) || []).join('')
  let score = 0
  const num = norm(d.number)
  if (num && q.includes(num)) score += 100
  if (num && digits(num) && q.includes(digits(num))) score += 60
  for (const [kind, re] of KIND_WORDS) {
    if (re.test(query) && d.kind === kind) score += 40
  }
  const date = docDate(d.issued_at).toLowerCase()
  if (date && q.includes(date.split(' ')[0] + ' ' + date.split(' ')[1].slice(0, 4))) score += 30
  else if (date && MONTH_WORDS.some((m) => q.includes(m) && date.includes(m.slice(0, 4)))) score += 20
  if (d.order_number && q.includes(norm(d.order_number))) score += 30
  const amount = digits(String(Math.round(Number(d.amount) || 0)))
  if (amount && amount.length >= 2 && q.includes(amount)) score += 20
  if (d.kind === 'invoice' && /долг|оплат|погас|заплат/i.test(query)) score += 10
  return score
}

// Текст одного документа: если сервер уже отдал готовую строку — используем её
// (единственный источник правды), иначе рендерим из фактов.
export function docText(d: DocFacts): string {
  const ready = typeof d.text === 'string' ? d.text.trim() : ''
  return ready ? ready.slice(0, 600) : renderDocumentText(d)
}

// Отбор документов под конкретный запрос: не больше k штук и maxChars суммарного текста.
// Пустой запрос — самые свежие (документы приходят отсортированными по дате убывания).
export function pickRelevantDocuments(
  query: string,
  docs: DocFacts[],
  opts: { k?: number; maxChars?: number } = {},
): DocFacts[] {
  const k = Math.max(1, opts.k ?? 2)
  const maxChars = Math.max(200, opts.maxChars ?? 1200)
  const pool = Array.isArray(docs) ? docs.filter((d) => d && typeof d.number === 'string') : []
  if (!pool.length) return []
  const ranked = pool
    .map((d, i) => ({ d, i, s: scoreDocument(query, d) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
  const out: DocFacts[] = []
  let used = 0
  for (const row of ranked) {
    if (out.length >= k) break
    const len = docText(row.d).length + 2
    if (out.length && used + len > maxChars) continue
    out.push(row.d)
    used += len
  }
  return out
}

// Готовый блок для системного промпта: заголовок + тексты отобранных документов.
export function documentsBlock(query: string, docs: DocFacts[], opts: { k?: number; maxChars?: number } = {}): string {
  const picked = pickRelevantDocuments(query, docs, opts)
  if (!picked.length) return ''
  const body = picked.map((d) => '— ' + docText(d)).join('\n')
  return ('Документы клиента (по его запросу):\n' + body).slice(0, (opts.maxChars ?? 1200) + 200)
}