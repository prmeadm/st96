// Наполнение каталога Sale AI-агента из трёх источников (docs/SALE-AGENT-MODULE.md):
//   1) парсинг страниц сайта клиента (JSON-LD / OpenGraph / заголовки),
//   2) XML/YML-фид (выгрузка из Tilda, WordPress, Битрикс24 и др.),
//   3) база данных сайта — синхронизирует техспециалист ST96 из Rust-панели.
//
// Все три источника пишут в `sale_agent_knowledge` (kind=product|service) через
// коннектор `sale_agent_connectors`: рантайм агента читает только эту таблицу.
// Панель (database) пишет туда же напрямую, поэтому формат строк общий.

import type { CatalogConfig, CatalogMode, CatalogStatus } from '../../shared/saleAgent.js'
import { loadProductSettings, normalizeConfig, type WidgetConfig } from './settings.js'

type Db = any

export type CatalogItem = {
  external_id: string
  kind: 'product' | 'service'
  title: string
  description: string | null
  price: number | null
  currency: string | null
  url: string | null
  availability: string | null
  category: string | null
  image_url: string | null
  attrs: Record<string, unknown>
}

const MAX_FEED_BYTES = 8 * 1024 * 1024
const MAX_FEED_ITEMS = 1500
const FETCH_TIMEOUT_MS = 15000
const SITE_BUDGET_MS = 18000
const SITE_CONCURRENCY = 4

const clip = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

const tag = (xml: string, name: string): string => {
  const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(xml)
  return m ? decodeEntities(m[1]).trim() : ''
}

const attr = (xml: string, name: string): string => {
  const m = new RegExp(name + '\\s*=\\s*"([^"]*)"', 'i').exec(xml)
  return m ? decodeEntities(m[1]).trim() : ''
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const s = v.replace(/\s/g, '').replace(',', '.')
    if (!s) return null
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Защита от SSRF: только http(s) и не внутренние адреса. */
export function safePublicUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || s.length > 1000) return null
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s)
  } catch {
    return null
  }
  if (!/^https?:$/.test(u.protocol)) return null
  const h = u.hostname.toLowerCase()
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return null
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return null
  if (h === '::1' || h.startsWith('[')) return null
  return u.toString()
}

/** Публичный JSON-эндпоинт Tilda Store: список товаров витрины. */
const TILDA_PRODUCTS_API = 'https://store.tildaapi.biz/api/getproductslist/'

type TildaPart = { recid: string; partuid: string }

/** Находит блоки Tilda Store на странице: recid записи и storepart витрины. */
export function parseTildaStoreParts(html: string): TildaPart[] {
  const out: TildaPart[] = []
  const seen = new Set<string>()
  const add = (recid: string, partuid: string) => {
    if (!recid || !partuid) return
    const key = recid + ':' + partuid
    if (seen.has(key)) return
    seen.add(key)
    out.push({ recid, partuid })
  }
  const blocks = html.match(/var options\s*=\s*\{[\s\S]{0,6000}?\}/g) || []
  for (const block of blocks) {
    const recid = /recid\s*:\s*'(\d+)'/.exec(block)?.[1] ?? ''
    const partuid = /storepart\s*:\s*'(\d+)'/.exec(block)?.[1] ?? ''
    add(recid, partuid)
  }
  if (!out.length) {
    const recid = /store_init\('(\d+)'/.exec(html)?.[1] ?? ''
    for (const m of html.matchAll(/storepart\s*:\s*'(\d+)'/g)) add(recid, m[1])
  }
  return out
}

/** Разбирает ответ Tilda Store API в товары каталога. */
export function parseTildaProducts(data: unknown, siteOrigin: string, category: string | null, sectionUrl: string | null): CatalogItem[] {
  const list = data && typeof data === 'object' && Array.isArray((data as { products?: unknown }).products)
    ? ((data as { products: unknown[] }).products)
    : []
  const out: CatalogItem[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const p = raw as Record<string, unknown>
    const title = clip(stripTags(typeof p.title === 'string' ? p.title : ''), 300)
    if (!title) continue
    const urlRaw = typeof p.url === 'string' ? p.url : ''
    let url: string | null = null
    try {
      const u = new URL(urlRaw)
      if (u.origin === siteOrigin && /^https?:$/.test(u.protocol)) url = u.toString()
      else if (urlRaw) continue // чужой домен в витрине — не наш товар
    } catch { /* относительный/битый URL пропускаем */ }
    const uid = p.uid != null ? String(p.uid) : (url ? url.split('/').filter(Boolean).pop() ?? '' : '')
    if (!uid) continue
    let image: string | null = null
    if (typeof p.gallery === 'string') {
      try {
        const g = JSON.parse(p.gallery) as { img?: unknown }[]
        if (Array.isArray(g) && g[0] && typeof g[0].img === 'string' && /^https?:\/\//i.test(g[0].img)) image = g[0].img
      } catch { /* нет галереи */ }
    }
    const qty = typeof p.quantity === 'string' ? p.quantity.trim() : ''
    const availability = qty === '' || Number(qty) > 0 ? 'в наличии' : 'нет в наличии'
    out.push({
      external_id: 'tilda:' + uid,
      kind: 'product',
      title,
      description: clip(stripTags(typeof p.text === 'string' ? p.text : ''), 2500) || null,
      price: num(p.price),
      currency: 'BYN',
      url,
      availability,
      category,
      image_url: image,
      attrs: {
        uid,
        ...(typeof p.sku === 'string' && p.sku.trim() ? { sku: clip(p.sku, 80) } : {}),
        ...(sectionUrl ? { section: sectionUrl } : {}),
      },
    })
    if (out.length >= MAX_FEED_ITEMS) break
  }
  return out
}

async function fetchText(url: string, maxBytes = MAX_FEED_BYTES): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    let current = url
    // Редиректы проверяем вручную: публичный URL не должен увести на localhost/в приватную сеть.
    for (let hop = 0; hop < 5; hop += 1) {
      const res = await fetch(current, {
        signal: ctrl.signal,
        redirect: 'manual',
        headers: { 'User-Agent': 'ST96-SaleAgent/1.0 (+https://st96.by)', Accept: 'application/xml,text/xml,text/html;q=0.9,*/*;q=0.5' },
      })
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location')
        if (!loc) throw new Error('HTTP ' + res.status)
        const next = new URL(loc, current).toString()
        if (!safePublicUrl(next)) throw new Error('Редирект на недопустимый адрес')
        current = next
        continue
      }
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const len = Number(res.headers.get('content-length') || 0)
      if (len > maxBytes) throw new Error('файл больше ' + Math.round(maxBytes / 1024 / 1024) + ' МБ')
      const buf = await res.arrayBuffer()
      if (buf.byteLength > maxBytes) throw new Error('файл больше ' + Math.round(maxBytes / 1024 / 1024) + ' МБ')
      return new TextDecoder('utf-8', { fatal: false }).decode(buf)
    }
    throw new Error('Слишком много редиректов')
  } finally {
    clearTimeout(timer)
  }
}

// ── YML/XML ────────────────────────────────────────────────────────────────

/** Категории YML: id → имя. */
function ymlCategories(xml: string): Map<string, string> {
  const map = new Map<string, string>()
  const re = /<category\s+id\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/category>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) map.set(m[1], stripTags(m[2]))
  return map
}

export function parseYml(xml: string): CatalogItem[] {
  const cats = ymlCategories(xml)
  const items: CatalogItem[] = []
  const re = /<offer\b([^>]*)>([\s\S]*?)<\/offer>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) && items.length < MAX_FEED_ITEMS) {
    const head = m[1]
    const body = m[2]
    const id = attr(head, 'id') || String(items.length + 1)
    const title = stripTags(tag(body, 'name'))
    if (!title) continue
    const categoryId = stripTags(tag(body, 'categoryId'))
    const params: Record<string, string> = {}
    const pre = /<param\s+name\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/param>/gi
    let pm: RegExpExecArray | null
    while ((pm = pre.exec(body))) {
      const key = stripTags(pm[1])
      const val = stripTags(pm[2])
      if (key && val && Object.keys(params).length < 12) params[key] = val
    }
    items.push({
      external_id: 'feed:' + id,
      kind: 'product',
      title: clip(title, 300),
      description: clip(stripTags(tag(body, 'description')), 2500) || null,
      price: num(stripTags(tag(body, 'price'))),
      currency: clip(stripTags(tag(body, 'currencyId')), 8) || 'BYN',
      url: clip(stripTags(tag(body, 'url')), 700) || null,
      availability: attr(head, 'available') === 'false' ? 'нет в наличии' : (attr(head, 'available') === 'true' ? 'в наличии' : null),
      category: cats.get(categoryId) ?? null,
      image_url: clip(stripTags(tag(body, 'picture')), 700) || null,
      attrs: params,
    })
  }
  return items
}

/** Универсальный XML: <product>/<item> с дочерними name/price/description/url. */
export function parseXml(xml: string): CatalogItem[] {
  const items: CatalogItem[] = []
  const re = /<(product|item)\b([^>]*)>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) && items.length < MAX_FEED_ITEMS) {
    const head = m[2]
    const body = m[3]
    const title = stripTags(tag(body, 'name') || tag(body, 'title'))
    if (!title) continue
    const id = attr(head, 'id') || stripTags(tag(body, 'id')) || String(items.length + 1)
    const url = stripTags(tag(body, 'url') || tag(body, 'link'))
    items.push({
      external_id: 'feed:' + id,
      kind: /service|услуг/i.test(attr(head, 'type') || '') ? 'service' : 'product',
      title: clip(title, 300),
      description: clip(stripTags(tag(body, 'description') || tag(body, 'summary')), 2500) || null,
      price: num(stripTags(tag(body, 'price'))),
      currency: clip(stripTags(tag(body, 'currency') || tag(body, 'currencyId')), 8) || 'BYN',
      url: clip(url, 700) || null,
      availability: clip(stripTags(tag(body, 'availability')), 60) || null,
      category: clip(stripTags(tag(body, 'category')), 120) || null,
      image_url: clip(stripTags(tag(body, 'picture') || tag(body, 'image')), 700) || null,
      attrs: {},
    })
  }
  return items
}

// ── Страницы сайта ─────────────────────────────────────────────────────────

function jsonLdItems(html: string, base: URL): CatalogItem[] {
  const out: CatalogItem[] = []
  const re = /<script[^>]+type\s*=\s*"application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) && out.length < 200) {
    let data: unknown
    try {
      data = JSON.parse(decodeEntities(m[1]).trim())
    } catch {
      continue
    }
    const visit = (node: unknown, depth: number) => {
      if (!node || depth > 4 || out.length >= 200) return
      if (Array.isArray(node)) { for (const x of node) visit(x, depth + 1); return }
      if (typeof node !== 'object') return
      const o = node as Record<string, unknown>
      if (Array.isArray(o['@graph'])) { for (const x of o['@graph']) visit(x, depth + 1); return }
      const type = String(o['@type'] ?? '')
      if (/^(Product|Service|Offer)$/i.test(type)) {
        const offers = (Array.isArray(o.offers) ? o.offers[0] : o.offers) as Record<string, unknown> | undefined
        const price = num(o.price ?? offers?.price ?? offers?.lowPrice)
        const url = typeof o.url === 'string' ? o.url : (typeof offers?.url === 'string' ? offers.url : '')
        const name = clip(o.name, 300)
        const attrs: Record<string, string> = {}
        if (Array.isArray(o.additionalProperty)) {
          for (const prop of o.additionalProperty.slice(0, 12)) {
            if (prop && typeof prop === 'object') {
              const p = prop as Record<string, unknown>
              const key = clip(p.name, 60)
              const val = typeof p.value === 'string' || typeof p.value === 'number' ? clip(String(p.value), 80) : ''
              if (key && val) attrs[key] = val
            }
          }
        }
        if (name) {
          out.push({
            external_id: 'site:' + (url || name),
            kind: /Service/i.test(type) ? 'service' : 'product',
            title: name,
            description: clip(o.description, 2500) || null,
            price,
            currency: clip(offers?.priceCurrency ?? o.priceCurrency, 8) || 'BYN',
            url: url ? new URL(url, base).toString() : null,
            availability: clip(offers?.availability ?? o.availability, 80).replace(/^https:\/\/schema\.org\//, '') || null,
            category: clip(o.category, 120) || null,
            image_url: typeof o.image === 'string' ? new URL(o.image, base).toString() : null,
            attrs,
          })
        }
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v, depth + 1)
    }
    visit(data, 0)
  }
  return out
}

function meta(html: string, name: string): string {
  const re = new RegExp('<meta[^>]+(?:name|property)\\s*=\\s*"' + name + '"[^>]+content\\s*=\\s*"([^"]*)"', 'i')
  const m = re.exec(html)
  return m ? decodeEntities(m[1]).trim() : ''
}

function pageTitle(html: string): string {
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)
  if (h1) return stripTags(h1[1]).slice(0, 300)
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  return t ? stripTags(t[1]).slice(0, 300) : ''
}

function pageText(html: string): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
  return stripTags(cleaned).slice(0, 1600)
}

function pageItem(html: string, pageUrl: string, includeServices: boolean): CatalogItem | null {
  const title = pageTitle(html)
  if (!title) return null
  const description = meta(html, 'description') || meta(html, 'og:description') || pageText(html)
  const priceRaw = meta(html, 'product:price:amount') || meta(html, 'og:price:amount')
  const price = num(priceRaw)
  const ogType = meta(html, 'og:type')
  const kind: 'product' | 'service' = /product/i.test(ogType) || price != null
    ? 'product'
    : (includeServices ? 'service' : 'product')
  return {
    external_id: 'site:' + pageUrl,
    kind,
    title,
    description: clip(description, 2500) || null,
    price,
    currency: meta(html, 'product:price:currency') || null,
    url: pageUrl,
    availability: null,
    category: null,
    image_url: meta(html, 'og:image') || null,
    attrs: {},
  }
}

async function collectSitemap(url: string, base: URL, depth = 0): Promise<string[]> {
  if (depth > 2) return []
  const xml = await fetchText(url, 2 * 1024 * 1024)
  const links = sitemapLinks(xml, base)
  if (/<sitemapindex\b/i.test(xml)) {
    const out: string[] = []
    for (const sub of links.slice(0, 5)) {
      if (!/\.xml(?:\?|$)/i.test(sub)) continue
      try {
        for (const u of await collectSitemap(sub, base, depth + 1)) out.push(u)
      } catch { /* один дочерний sitemap пропускаем */ }
    }
    return out
  }
  return links.filter((u) => !/\.xml(?:\?|$)/i.test(u))
}

function sameOriginLinks(html: string, base: URL): string[] {
  const out: string[] = []
  const re = /<a[^>]+href\s*=\s*"([^"#]+)"/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    try {
      const u = new URL(decodeEntities(m[1]), base)
      if (u.origin !== base.origin) continue
      if (/\.(png|jpe?g|webp|svg|pdf|zip|mp4|css|js)$/i.test(u.pathname)) continue
      if (u.pathname === '/' || u.pathname.startsWith('/')) out.push(u.toString())
    } catch { /* skip */ }
  }
  return Array.from(new Set(out))
}

function sitemapLinks(xml: string, base: URL): string[] {
  const out: string[] = []
  const re = /<loc>\s*([^<]+?)\s*<\/loc>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    try {
      const u = new URL(decodeEntities(m[1]), base)
      if (u.origin === base.origin) out.push(u.toString())
    } catch { /* skip */ }
  }
  return out
}

async function mapLimit<T, R>(list: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let i = 0
  const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (i < list.length) {
      const idx = i++
      out[idx] = await fn(list[idx])
    }
  })
  await Promise.all(workers)
  return out
}

export async function crawlSite(siteUrl: string, cfg: CatalogConfig): Promise<CatalogItem[]> {
  const site = safePublicUrl(siteUrl)
  if (!site) throw new Error('Укажите корректный адрес сайта')
  const base = new URL(site)
  const started = Date.now()
  const urls: string[] = []

  // sitemap.xml (в т.ч. индекс) — основной источник; ссылки с главной — запасной.
  for (const path of ['/sitemap.xml', '/sitemap_index.xml']) {
    try {
      for (const u of await collectSitemap(base.origin + path, base)) if (!urls.includes(u)) urls.push(u)
      if (urls.length) break
    } catch { /* нет sitemap */ }
  }
  if (!urls.length) {
    try {
      const home = await fetchText(base.origin + '/', 2 * 1024 * 1024)
      for (const u of sameOriginLinks(home, base)) if (!urls.includes(u)) urls.push(u)
    } catch (e) {
      throw new Error('Сайт недоступен: ' + (e instanceof Error ? e.message : 'ошибка сети'))
    }
  }
  // Отбрасываем служебные разделы и ограничиваем глубину.
  const filtered = urls
    .filter((u) => !/\/(?:cart|basket|checkout|login|auth|admin|account|search|tag|tags|page\/\d+)(?:\/|$)/i.test(new URL(u).pathname))
    // Основной язык сайта — первым: /en-версии не должны забирать дедупликацию.
    .sort((a, b) => (/(?:^|\/)en(?:\/|$)/.test(new URL(a).pathname) ? 1 : 0) - (/(?:^|\/)en(?:\/|$)/.test(new URL(b).pathname) ? 1 : 0))
    .slice(0, Math.min(100, Math.max(5, cfg.site.max_pages)))
  if (!filtered.length) return []

  const results: CatalogItem[] = []
  // Блоки Tilda Store: товары витрины берём из публичного API, а не из DOM,
  // потому что карточки рендерятся скриптом и в HTML их нет.
  const storeParts = new Map<string, { recid: string; partuid: string; category: string | null; sectionUrl: string }>()
  let stop = false
  await mapLimit(filtered, SITE_CONCURRENCY, async (u) => {
    if (stop) return
    if (Date.now() - started > SITE_BUDGET_MS) { stop = true; return }
    try {
      const html = await fetchText(u, 2 * 1024 * 1024)
      for (const part of parseTildaStoreParts(html)) {
        if (!storeParts.has(part.partuid)) {
          storeParts.set(part.partuid, { ...part, category: clip(pageTitle(html), 120) || null, sectionUrl: u })
        }
      }
      const ld = jsonLdItems(html, new URL(u))
      if (ld.length) {
        for (const item of ld) if (results.length < 600) results.push(item)
      } else if (cfg.site.include_services) {
        const item = pageItem(html, u, cfg.site.include_services)
        if (item) results.push(item)
      }
    } catch { /* одну страницу пропускаем */ }
  })
  // Витрина Tilda: товары + цены + прямые ссылки на карточки.
  const tildaParts = Array.from(storeParts.values()).slice(0, 30)
  if (tildaParts.length) {
    const lists = await mapLimit(tildaParts, 4, async (part) => {
      try {
        const endpoint = TILDA_PRODUCTS_API +
          '?storepartuid=' + encodeURIComponent(part.partuid) +
          '&recid=' + encodeURIComponent(part.recid) +
          '&getparts=true&getoptions=true&slice=1&size=100&flag_root=withroot&c=' + Date.now()
        const body = await fetchText(endpoint, 4 * 1024 * 1024)
        return parseTildaProducts(JSON.parse(body), base.origin, part.category, part.sectionUrl)
      } catch {
        return [] as CatalogItem[]
      }
    })
    for (const list of lists) {
      for (const item of list) {
        if (results.length >= 1200) break
        results.push(item)
      }
    }
  }
  // Дедупликация: услуги часто повторяются на языковых версиях и главной —
  // для них ключ только название; товары различаем по URL.
  const seen = new Set<string>()
  return results.filter((r) => {
    const key = r.kind === 'service'
      ? 's:' + r.title.toLowerCase()
      : (r.url || '') + '|' + r.title.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// ── Синхронизация ──────────────────────────────────────────────────────────

async function connectorFor(db: Db, agentId: string): Promise<Record<string, any> | null> {
  const { data } = await db
    .from('sale_agent_connectors')
    .select('id, agent_id, type, config, last_sync_at, sync_status, sync_error')
    .eq('agent_id', agentId)
    .in('type', ['parse', 'feed', 'db'])
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (data as Record<string, any> | null) ?? null
}

async function saveConnector(
  db: Db,
  agentId: string,
  type: 'parse' | 'feed' | 'db',
  patch: { config?: unknown; sync_status?: string; sync_error?: string | null; last_sync_at?: string | null },
): Promise<void> {
  const found = await connectorFor(db, agentId)
  if (found) {
    await db.from('sale_agent_connectors').update({ type, ...patch }).eq('id', found.id)
  } else {
    await db.from('sale_agent_connectors').insert({ agent_id: agentId, type, config: patch.config ?? {}, ...patch })
  }
}

async function replaceItems(db: Db, agentId: string, items: CatalogItem[], source: string): Promise<number> {
  const conn = await connectorFor(db, agentId)
  await db.from('sale_agent_knowledge').delete().eq('agent_id', agentId).eq('connector_id', conn?.id ?? '00000000-0000-0000-0000-000000000000')
  if (!items.length) return 0
  const rows = items.slice(0, MAX_FEED_ITEMS).map((it) => ({
    agent_id: agentId,
    connector_id: conn?.id ?? null,
    kind: it.kind,
    external_id: it.external_id,
    title: it.title,
    description: it.description,
    price: it.price,
    currency: it.currency || 'BYN',
    image_url: it.image_url,
    url: it.url,
    availability: it.availability,
    category: it.category,
    attrs: { ...it.attrs, source },
    active: true,
    changed_at: new Date().toISOString(),
  }))
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await db.from('sale_agent_knowledge').insert(rows.slice(i, i + 100))
    if (error) throw new Error(error.message)
  }
  return rows.length
}

export async function loadCatalogStatus(db: Db, agentId: string, cfg: WidgetConfig): Promise<CatalogStatus> {
  const conn = await connectorFor(db, agentId).catch(() => null)
  let items = 0
  try {
    const { count } = await db
      .from('sale_agent_knowledge')
      .select('id', { count: 'exact', head: true })
      .eq('agent_id', agentId)
      .eq('active', true)
    items = Number(count || 0)
  } catch { /* таблица ещё не применена */ }
  return {
    mode: cfg.catalog.mode,
    sync: conn?.sync_status === 'running' || conn?.sync_status === 'ok' || conn?.sync_status === 'error' ? conn.sync_status : 'idle',
    items,
    last_sync_at: conn?.last_sync_at ?? null,
    error: conn?.sync_error ?? null,
    tech_pending: conn?.config?.tech_pending === true,
  }
}

export type SyncAgent = { id: string; site_url: string | null; config: unknown }

/** Синхронизация site/feed; database — только техспециалист ST96 в панели. */
export async function syncCatalog(db: Db, agent: SyncAgent, cfg: WidgetConfig): Promise<{ ok: true; items: number; mode: CatalogMode } | { ok: false; code: string; status: number; message: string }> {
  const mode = cfg.catalog.mode
  if (mode === 'off') return { ok: false, code: 'catalog_off', status: 409, message: 'Каталог выключен' }
  if (mode === 'database') {
    await saveConnector(db, agent.id, 'db', {
      config: { tech_pending: true },
      sync_status: 'idle',
      sync_error: null,
    })
    return { ok: false, code: 'managed_by_tech', status: 409, message: 'Подключение к базе данных выполняет технический специалист ST96' }
  }

  const type = mode === 'site' ? 'parse' : 'feed'
  await saveConnector(db, agent.id, type, { config: cfg.catalog, sync_status: 'running', sync_error: null })
  try {
    let items: CatalogItem[] = []
    if (mode === 'site') {
      if (!agent.site_url) throw new Error('Сначала укажите адрес сайта в карточке продукта')
      items = await crawlSite(agent.site_url, cfg.catalog)
    } else {
      const feedUrl = safePublicUrl(cfg.catalog.feed.url)
      if (!feedUrl) throw new Error('Укажите ссылку на XML/YML-фид')
      const body = await fetchText(feedUrl)
      items = cfg.catalog.feed.format === 'xml' ? parseXml(body) : parseYml(body)
      if (!items.length) items = cfg.catalog.feed.format === 'xml' ? parseYml(body) : parseXml(body)
    }
    const n = await replaceItems(db, agent.id, items, mode)
    await saveConnector(db, agent.id, type, {
      config: cfg.catalog,
      sync_status: 'ok',
      sync_error: null,
      last_sync_at: new Date().toISOString(),
    })
    return { ok: true, items: n, mode }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Не удалось синхронизировать каталог'
    await saveConnector(db, agent.id, type, {
      config: cfg.catalog,
      sync_status: 'error',
      sync_error: message.slice(0, 500),
    })
    return { ok: false, code: 'catalog_sync_failed', status: 502, message }
  }
}

/** Нормализует конфиг агента с учётом глобальных настроек (для действий кабинета). */
export function agentConfig(agent: { config: unknown }, features: Parameters<typeof normalizeConfig>[4]): WidgetConfig {
  return normalizeConfig(agent.config, null, undefined, undefined, features)
}

/** Действие кабинета: синхронизировать каталог (site/feed) и вернуть состояние. */
export async function catalogSyncResponse(db: Db, clientId: string, agentId: string) {
  const { data: agent } = await db
    .from('sale_agents')
    .select('id, client_id, site_url, config')
    .eq('id', agentId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (!agent) return { ok: false as const, code: 'product_not_found', status: 404, message: 'Продукт не найден' }
  const product = await loadProductSettings(db)
  const cfg = normalizeConfig(agent.config, null, product.appearance, product.defaults, product.features)
  const res = await syncCatalog(db, agent as SyncAgent, cfg)
  const status = await loadCatalogStatus(db, agent.id, cfg)
  if (!res.ok) return { ok: false as const, code: res.code, status: res.status, message: res.message, catalog_status: status }
  return { ok: true as const, items: res.items, mode: res.mode, catalog_status: status }
}

/** Загрузка XML/YML-файла из кабинета (без внешнего URL). Лимит — 2 МБ. */
export async function catalogImportResponse(
  db: Db,
  clientId: string,
  agentId: string,
  filename: string,
  content: string,
) {
  const { data: agent } = await db
    .from('sale_agents')
    .select('id, client_id, site_url, config')
    .eq('id', agentId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (!agent) return { ok: false as const, code: 'product_not_found', status: 404, message: 'Продукт не найден' }
  if (typeof content !== 'string' || !content.trim()) {
    return { ok: false as const, code: 'empty_file', status: 422, message: 'Файл пуст' }
  }
  if (content.length > 2 * 1024 * 1024) {
    return { ok: false as const, code: 'file_too_large', status: 413, message: 'Файл больше 2 МБ — используйте ссылку на фид' }
  }
  const isYml = /<yml_catalog|<offers|<offer\b/i.test(content.slice(0, 20000))
  const items = isYml ? parseYml(content) : parseXml(content)
  const detected = items.length ? (isYml ? 'yml' : 'xml') : null
  if (!items.length) {
    return { ok: false as const, code: 'no_items', status: 422, message: 'В файле не найдено товаров: нужны offer (YML) или product/item (XML)' }
  }
  const product = await loadProductSettings(db)
  if (!product.features.catalog_feed) {
    return { ok: false as const, code: 'catalog_feed_disabled', status: 403, message: 'Загрузка фида недоступна в настройках продукта' }
  }
  const cfg = normalizeConfig(agent.config, null, product.appearance, product.defaults, product.features)
  const nextCfg: CatalogConfig = {
    ...cfg.catalog,
    mode: 'feed',
    feed: { url: null, format: detected === 'xml' ? 'xml' : 'yml' },
  }
  await saveConnector(db, agent.id, 'feed', {
    config: { ...nextCfg, upload: { filename: filename.slice(0, 200), uploaded_at: new Date().toISOString() } },
    sync_status: 'running',
    sync_error: null,
  })
  try {
    const n = await replaceItems(db, agent.id, items, 'feed')
    await db.from('sale_agents').update({ config: { ...(agent.config as Record<string, unknown>), catalog: nextCfg } }).eq('id', agent.id)
    await saveConnector(db, agent.id, 'feed', {
      config: { ...nextCfg, upload: { filename: filename.slice(0, 200), uploaded_at: new Date().toISOString() } },
      sync_status: 'ok',
      sync_error: null,
      last_sync_at: new Date().toISOString(),
    })
    return { ok: true as const, items: n, mode: 'feed' as const, catalog_status: await loadCatalogStatus(db, agent.id, { ...cfg, catalog: nextCfg }) }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Не удалось разобрать файл'
    await saveConnector(db, agent.id, 'feed', { config: nextCfg, sync_status: 'error', sync_error: message.slice(0, 500) })
    return { ok: false as const, code: 'catalog_import_failed', status: 422, message }
  }
}
