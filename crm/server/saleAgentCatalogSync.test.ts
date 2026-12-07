// Синхронизация каталога из фида: оркестрация коннектора и записей knowledge
// на фейковом Supabase-клиенте (без сети и БД).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncCatalog } from './saleAgent/catalog.js'
import { normalizeConfig } from './saleAgent/settings.js'

const YML = `<?xml version="1.0"?><yml_catalog><shop><offers>
<offer id="1" available="true"><name>Кроссовки</name><price>199.90</price><currencyId>BYN</currencyId><description>Беговые</description><url>https://shop.by/p/1</url></offer>
<offer id="2" available="false"><name>Носки</name><price>12,50</price><currencyId>BYN</currencyId></offer>
</offers></shop></yml_catalog>`

type Row = Record<string, any>

class Builder {
  op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  filters: [string, any][] = []
  payload: any
  countMode = false
  db: FakeDb
  table: string
  constructor(db: FakeDb, table: string) {
    this.db = db
    this.table = table
  }
  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') this.countMode = opts?.count === 'exact'
    return this
  }
  insert(rows: Row | Row[]) { this.op = 'insert'; this.payload = rows; return this }
  update(patch: Row) { this.op = 'update'; this.payload = patch; return this }
  delete() { this.op = 'delete'; return this }
  eq(col: string, val: any) { this.filters.push([col, val]); return this }
  in(col: string, vals: any[]) { this.filters.push([col, vals]); return this }
  order() { return this }
  limit() { return this }
  maybeSingle() { return this.exec(true) }
  then(res: any, rej: any) { return this.exec(false).then(res, rej) }
  private match(row: Row) {
    return this.filters.every(([col, val]) =>
      Array.isArray(val) ? val.includes(row[col]) : row[col] === val,
    )
  }
  async exec(_single: boolean): Promise<{ data: any; error: null; count?: number }> {
    const rows = this.db.tables[this.table] ?? (this.db.tables[this.table] = [])
    if (this.op === 'insert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload]
      for (const r of list) rows.push({ id: r.id ?? 'id-' + (rows.length + 1), ...r })
      return { data: list, error: null }
    }
    if (this.op === 'update') {
      for (const r of rows) if (this.match(r)) Object.assign(r, this.payload)
      return { data: null, error: null }
    }
    if (this.op === 'delete') {
      this.db.tables[this.table] = rows.filter((r) => !this.match(r))
      return { data: null, error: null }
    }
    const found = rows.filter((r) => this.match(r))
    if (this.countMode) return { data: null, error: null, count: found.length }
    return { data: _single ? found[0] ?? null : found, error: null }
  }
}

class FakeDb {
  tables: Record<string, Row[]> = {}
  from(table: string) { return new Builder(this, table) }
}

test('catalog sync: фид сохраняется в knowledge через коннектор', async () => {
  const db = new FakeDb()
  const cfg = normalizeConfig({
    catalog: { mode: 'feed', feed: { url: 'https://shop.by/feed.yml', format: 'yml' } },
  })
  const realFetch = globalThis.fetch
  globalThis.fetch = (async () =>
    new Response(YML, { status: 200, headers: { 'content-type': 'application/xml', 'content-length': String(YML.length) } })) as any
  try {
    const res = await syncCatalog(db as any, { id: 'agent-1', site_url: null, config: {} }, cfg)
    assert.equal(res.ok, true)
    if (!res.ok) return
    assert.equal(res.items, 2)
    assert.equal(db.tables['sale_agent_connectors']?.length, 1)
    assert.equal(db.tables['sale_agent_connectors'][0].sync_status, 'ok')
    assert.equal(db.tables['sale_agent_knowledge']?.length, 2)
    assert.equal(db.tables['sale_agent_knowledge'][0].title, 'Кроссовки')
    assert.equal(db.tables['sale_agent_knowledge'][0].attrs.source, 'feed')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('catalog sync: database — только заявка техспециалисту', async () => {
  const db = new FakeDb()
  const cfg = normalizeConfig({ catalog: { mode: 'database' } })
  const res = await syncCatalog(db as any, { id: 'agent-1', site_url: null, config: {} }, cfg)
  assert.equal(res.ok, false)
  if (res.ok) return
  assert.equal(res.code, 'managed_by_tech')
  assert.equal(db.tables['sale_agent_connectors'][0].config.tech_pending, true)
  assert.equal((db.tables['sale_agent_knowledge'] ?? []).length, 0)
})

test('catalog sync: sitemap и JSON-LD товара', async () => {
  const db = new FakeDb()
  const cfg = normalizeConfig({ catalog: { mode: 'site', site: { max_pages: 5, include_services: true } } })
  const realFetch = globalThis.fetch
  const page = `<!doctype html><html><head><title>Куртка</title>
    <script type="application/ld+json">{"@type":"Product","name":"Куртка","description":"Тёплая","offers":{"price":"299.00","priceCurrency":"BYN"},"url":"https://shop.by/p/2"}</script>
    </head></html>`
  globalThis.fetch = (async (input: any) => {
    const url = String(input)
    const body = url.includes('sitemap') ? '<urlset><url><loc>https://shop.by/p/2</loc></url></urlset>' : page
    return new Response(body, { status: 200, headers: { 'content-type': url.includes('sitemap') ? 'application/xml' : 'text/html' } })
  }) as any
  try {
    const res = await syncCatalog(db as any, { id: 'agent-1', site_url: 'https://shop.by', config: {} }, cfg)
    assert.equal(res.ok, true)
    if (!res.ok) return
    assert.equal(res.items, 1)
    assert.equal(db.tables['sale_agent_knowledge'][0].title, 'Куртка')
    assert.equal(db.tables['sale_agent_knowledge'][0].price, 299)
    assert.equal(db.tables['sale_agent_knowledge'][0].kind, 'product')
  } finally {
    globalThis.fetch = realFetch
  }
})
