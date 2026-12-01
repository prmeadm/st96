/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'

export const config = { runtime: 'edge' }

type CatalogButton = { label: string; action: 'cart' | 'discuss' | 'link'; href?: string }
type Advantage = { title: string; text: string }
type HowStep = { step: string; title: string; text: string }
/** Тариф (пакет) товара: код пакета в crm.packages + цена/лимиты для карточки. */
export type CatalogPackage = {
  code: string
  title: string
  description: string | null
  price: number
  currency: string
  period: string | null
  limits: Record<string, string | number>
}
export type CatalogItem = {
  id: string
  kind: 'service' | 'product'
  slug: string
  title: string
  description: string | null
  details: string | null
  price: number | null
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
  mascot: boolean
  page: string
  sort: number
  packages: CatalogPackage[]
}

// Поля карточки, добавленные миграцией 0038 (gallery/details/…).
const RICH = 'id, kind, slug, title, description, details, price, currency, buttons, media_type, media_url, gallery, video_url, advantages, how_it_works, for_whom, cta_title, cta_text, mascot, page, sort, packages'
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
    const data = await fetchRows(db, RICH, page, kind, search)
    const raw = (data ?? []) as Record<string, unknown>[]
    await attachPackages(db, raw)
    const rows = raw.map((r) => normalize(r))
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
    if (search) q = q.or(`title.ilike.%${search}%,description.ilike.%${search}%,slug.ilike.%${search}%`)
    return q
  }
  const { data } = await run(select)
  if (data) return data
  // 0038 ещё не применена — откат на поля 0025.
  const { data: base } = await run(BASE)
  return base
}

/** Подтягивает тарифы (crm.packages) для карточек, у которых заданы коды пакетов. */
async function attachPackages(db: any, rows: Record<string, unknown>[]) {
  const codes = new Set<string>()
  for (const r of rows) {
    if (!Array.isArray(r.packages)) continue
    for (const c of r.packages) if (typeof c === 'string' && c) codes.add(c)
  }
  if (!codes.size) return
  const { data } = await db
    .from('packages')
    .select('code, title, description, price, currency, period, limits')
    .in('code', Array.from(codes))
    .eq('is_active', true)
  const byCode = new Map<string, CatalogPackage>()
  for (const p of ((data ?? []) as Record<string, unknown>[])) {
    const code = String(p.code ?? '')
    if (!code) continue
    byCode.set(code, {
      code,
      title: String(p.title ?? ''),
      description: typeof p.description === 'string' ? p.description : null,
      price: Number(p.price ?? 0),
      currency: typeof p.currency === 'string' && p.currency ? p.currency : 'BYN',
      period: typeof p.period === 'string' ? p.period : null,
      limits: plainLimits(p.limits),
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

function normalize(r: Record<string, unknown>): CatalogItem {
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
  return {
    id: String(r.id ?? ''),
    kind: r.kind === 'product' ? 'product' : 'service',
    slug: String(r.slug ?? ''),
    title: String(r.title ?? ''),
    description: typeof r.description === 'string' ? r.description : null,
    details: typeof r.details === 'string' ? r.details : null,
    price: r.price == null ? null : Number(r.price),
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
    mascot: r.mascot === true,
    page: String(r.page ?? ''),
    sort: Number(r.sort ?? 0),
    packages: Array.isArray(r._packages) ? (r._packages as CatalogPackage[]) : [],
  }
}

function json(d: unknown, s: number) {
  return new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}
