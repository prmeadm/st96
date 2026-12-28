/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { loadDiscounts } from '../../crm/server/discounts.js'
import { discountedAmount, pickDiscount, type DiscountRow } from '../../crm/shared/discounts.js'

export const config = { runtime: 'edge' }

type CatalogButton = { label: string; action: 'cart' | 'discuss' | 'link'; href?: string }
type Advantage = { title: string; text: string }
type HowStep = { step: string; title: string; text: string }
/** Тариф (пакет) товара: код пакета в crm.packages + цена/лимиты для карточки. */
export type CatalogPackage = {
  code: string
  title: string
  /** Английские названия/лимиты тарифа (миграция 0042). Если нет — фронт берёт русские. */
  title_en: string | null
  description: string | null
  description_en: string | null
  price: number
  currency: string
  period: string | null
  /** Месячный объём кредитов пакета поддержки (packages.credits); null — пакет без кредитов. */
  credits: number | null
  limits: Record<string, string | number>
  limits_en: Record<string, string | number> | null
  /** Базовая цена до скидки; null — скидки нет. */
  old_price: number | null
}
export type CatalogItem = {
  id: string
  kind: 'service' | 'product'
  slug: string
  title: string
  description: string | null
  details: string | null
  price: number | null
  /** Базовая цена до скидки; null — скидки нет. */
  old_price: number | null
  currency: string
  buttons: CatalogButton[]
  media_type: 'photo' | 'video' | null
  media_url: string | null
  gallery: string[]
  video_url: string | null
  advantages: Advantage[]
  how_it_works: HowStep[]
  for_whom: string[]
  cta_title: string | null
  cta_text: string | null
  // Английские варианты контента (миграция 0042): фронт выбирает по языку с фолбэком на русский.
  title_en: string | null
  description_en: string | null
  details_en: string | null
  advantages_en: Advantage[]
  how_it_works_en: HowStep[]
  for_whom_en: string[]
  cta_title_en: string | null
  cta_text_en: string | null
  mascot: boolean
  page: string
  sort: number
  packages: CatalogPackage[]
}

// Поля карточки, добавленные миграцией 0038 (gallery/details/…).
const RICH = 'id, kind, slug, title, description, details, price, currency, buttons, media_type, media_url, gallery, video_url, advantages, how_it_works, for_whom, cta_title, cta_text, mascot, page, sort, packages'
// То же + английские поля (0042): если 0042 не применена, каталог не должен терять карточки.
const RICH_EN = RICH + ', title_en, description_en, details_en, advantages_en, how_it_works_en, for_whom_en, cta_title_en, cta_text_en'
// Поля до 0038 (0025): если миграция ещё не применена, каталог не должен ломаться.
const BASE = 'id, kind, slug, title, description, price, currency, buttons, media_type, media_url, page, sort'

/** Каталог услуг и продуктов компании: публичный список для страниц сайта. */
export default async function handler(req: Request) {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ items: [] }, 200)
  try {
    const params = new URL(req.url).searchParams
    const page = params.get('page') ?? ''
    const kind = params.get('kind') ?? ''
    const search = (params.get('search') ?? '').trim()
    const db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
    const data = await fetchRows(db, RICH_EN, page, kind, search)
    const raw = (data ?? []) as Record<string, unknown>[]
    const discounts = await loadDiscounts(db)
    const now = Date.now()
    await attachPackages(db, raw, discounts, now)
    const rows = raw.map((r) => normalize(r, discounts, now))
    return json({ items: rows }, 200)
  } catch {
    return json({ items: [] }, 200)
  }
}

// Тип клиента Supabase без generated-схемы — `any`, как и в остальном коде edge-обработчиков.
async function fetchRows(db: any, select: string, page: string, kind: string, search: string) {
  const run = (sel: string) => {
    let q = db.from('catalog_items')
      .select(sel)
      .eq('active', true)
      .order('sort', { ascending: true })
      .order('created_at', { ascending: true })
    if (page) q = q.eq('page', page)
    if (kind === 'service' || kind === 'product') q = q.eq('kind', kind)
    if (search) {
      // Поиск по обоим языкам: на /en/catalog клиент ищет «store», а поле называется description_en.
      const parts = [`title.ilike.%${search}%`, `description.ilike.%${search}%`, `slug.ilike.%${search}%`]
      if (sel.includes('title_en')) parts.push(`title_en.ilike.%${search}%`, `description_en.ilike.%${search}%`)
      q = q.or(parts.join(','))
    }
    return q
  }
  const { data } = await run(select)
  if (data) return data
  // 0042 ещё не применена — без английских полей, но с остальным контентом 0038.
  if (select === RICH_EN) {
    const { data: rich } = await run(RICH)
    if (rich) return rich
  }
  // 0038 ещё не применена — откат на поля 0025.
  const { data: base } = await run(BASE)
  return base
}

/** Подтягивает тарифы (crm.packages) для карточек, у которых заданы коды пакетов. */
async function attachPackages(db: any, rows: Record<string, unknown>[], discounts: DiscountRow[], now: number) {
  const codes = new Set<string>()
  for (const r of rows) {
    if (!Array.isArray(r.packages)) continue
    for (const c of r.packages) if (typeof c === 'string' && c) codes.add(c)
  }
  if (!codes.size) return
  const codesList = Array.from(codes)
  const EN = 'id, code, title, title_en, description, description_en, price, currency, period, credits, limits, limits_en'
  const RU = 'id, code, title, description, price, currency, period, credits, limits'
  const rich = await db.from('packages').select(EN).in('code', codesList).eq('is_active', true)
  // 0042 ещё не применена — берём русские поля.
  const data = rich.error ? (await db.from('packages').select(RU).in('code', codesList).eq('is_active', true)).data : rich.data
  const byCode = new Map<string, CatalogPackage>()
  for (const p of ((data ?? []) as Record<string, unknown>[])) {
    const code = String(p.code ?? '')
    if (!code) continue
    const base = Number(p.price ?? 0)
    const d = pickDiscount(discounts, { kind: 'package', packageId: String(p.id ?? '') }, base, 1, now)
    const price = discountedAmount(base, 1, d)
    byCode.set(code, {
      code,
      title: String(p.title ?? ''),
      title_en: typeof p.title_en === 'string' ? p.title_en : null,
      description: typeof p.description === 'string' ? p.description : null,
      description_en: typeof p.description_en === 'string' ? p.description_en : null,
      price,
      old_price: d && price < base ? base : null,
      currency: typeof p.currency === 'string' && p.currency ? p.currency : 'BYN',
      period: typeof p.period === 'string' ? p.period : null,
      credits: p.credits == null ? null : Number(p.credits),
      limits: plainLimits(p.limits),
      limits_en: p.limits_en == null ? null : plainLimits(p.limits_en),
    })
  }
  for (const r of rows) {
    const list = Array.isArray(r.packages) ? r.packages : []
    r._packages = list
      .map((c) => (typeof c === 'string' ? byCode.get(c) : undefined))
      .filter((p): p is CatalogPackage => !!p)
  }
}

function plainLimits(raw: unknown): Record<string, string | number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    else if (typeof v === 'string' && v) out[k] = v
  }
  return out
}

function strArray(r: unknown): string[] {
  if (!Array.isArray(r)) return []
  return r.filter((x): x is string => typeof x === 'string' && !!x)
}

function objArray<T extends { title?: unknown; text?: unknown; step?: unknown }>(r: unknown): T[] {
  if (!Array.isArray(r)) return []
  const out: T[] = []
  for (const x of r) {
    if (typeof x !== 'object' || x === null) continue
    const o = x as Record<string, unknown>
    out.push({
      ...(typeof o.title === 'string' ? { title: o.title } : {}),
      ...(typeof o.text === 'string' ? { text: o.text } : {}),
      ...(typeof o.step === 'string' ? { step: o.step } : {}),
    } as T)
  }
  return out
}

function normalize(r: Record<string, unknown>, discounts: DiscountRow[] = [], now: number = Date.now()): CatalogItem {
  let buttons: CatalogButton[] = []
  if (Array.isArray(r.buttons)) {
    buttons = r.buttons
      .map((b) => {
        const o = b as Record<string, unknown>
        const raw = o.action
        const action: CatalogButton['action'] =
          raw === 'cart' || raw === 'discuss' || raw === 'link' ? raw : 'cart'
        return { label: typeof o.label === 'string' ? o.label : '', action, href: typeof o.href === 'string' ? o.href : undefined }
      })
      .filter((b) => b.label)
  }
  const id = String(r.id ?? '')
  const basePrice = r.price == null ? null : Number(r.price)
  const itemDiscount = basePrice == null ? null : pickDiscount(discounts, { kind: 'catalog', catalogItemId: id }, basePrice, 1, now)
  const price = basePrice == null ? null : discountedAmount(basePrice, 1, itemDiscount)
  return {
    id,
    kind: r.kind === 'product' ? 'product' : 'service',
    slug: String(r.slug ?? ''),
    title: String(r.title ?? ''),
    description: typeof r.description === 'string' ? r.description : null,
    details: typeof r.details === 'string' ? r.details : null,
    price,
    old_price: basePrice != null && price != null && price < basePrice ? basePrice : null,
    currency: typeof r.currency === 'string' && r.currency ? r.currency : 'BYN',
    buttons,
    media_type: r.media_type === 'photo' || r.media_type === 'video' ? r.media_type : null,
    media_url: typeof r.media_url === 'string' ? r.media_url : null,
    gallery: strArray(r.gallery),
    video_url: typeof r.video_url === 'string' ? r.video_url : null,
    advantages: objArray<Advantage>(r.advantages),
    how_it_works: objArray<HowStep>(r.how_it_works),
    for_whom: strArray(r.for_whom),
    cta_title: typeof r.cta_title === 'string' ? r.cta_title : null,
    cta_text: typeof r.cta_text === 'string' ? r.cta_text : null,
    title_en: typeof r.title_en === 'string' && r.title_en ? r.title_en : null,
    description_en: typeof r.description_en === 'string' && r.description_en ? r.description_en : null,
    details_en: typeof r.details_en === 'string' && r.details_en ? r.details_en : null,
    advantages_en: objArray<Advantage>(r.advantages_en),
    how_it_works_en: objArray<HowStep>(r.how_it_works_en),
    for_whom_en: strArray(r.for_whom_en),
    cta_title_en: typeof r.cta_title_en === 'string' && r.cta_title_en ? r.cta_title_en : null,
    cta_text_en: typeof r.cta_text_en === 'string' && r.cta_text_en ? r.cta_text_en : null,
    mascot: r.mascot === true,
    page: String(r.page ?? ''),
    sort: Number(r.sort ?? 0),
    packages: Array.isArray(r._packages) ? (r._packages as CatalogPackage[]) : [],
  }
}

function json(d: unknown, s: number) {
  return new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}
