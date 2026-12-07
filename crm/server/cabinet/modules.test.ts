import assert from 'node:assert/strict'
import test from 'node:test'
import { buildModules } from './modules'

// ───────── мини-мок supabase-клиента ─────────
// Достаточно ровно тех цепочек, которые использует buildModules:
// from(table).select(...).eq(...).in(...).order(...).limit(...) → await { data }.

type Row = Record<string, any>

class Query {
  private eqs: [string, unknown][] = []
  private ins: [string, unknown[]][] = []
  private orderBy: { col: string; ascending: boolean } | null = null
  private lim: number | null = null

  private rows: Row[]

  constructor(rows: Row[]) {
    this.rows = rows
  }

  select(): this { return this }
  eq(col: string, val: unknown): this { this.eqs.push([col, val]); return this }
  in(col: string, vals: unknown[]): this { this.ins.push([col, vals]); return this }
  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBy = { col, ascending: opts?.ascending !== false }
    return this
  }
  limit(n: number): this { this.lim = n; return this }

  private rowsOut(): Row[] {
    let out = this.rows.filter(
      (r) =>
        this.eqs.every(([c, v]) => r[c] === v) &&
        this.ins.every(([c, vs]) => vs.includes(r[c])),
    )
    if (this.orderBy) {
      const { col, ascending } = this.orderBy
      out = [...out].sort((a, b) => {
        const av = a[col] ?? ''
        const bv = b[col] ?? ''
        if (av === bv) return 0
        return (av < bv ? -1 : 1) * (ascending ? 1 : -1)
      })
    }
    if (this.lim !== null) out = out.slice(0, this.lim)
    return out
  }

  // thenable, чтобы `await db.from(...)...` работал как в supabase-js
  then(resolve: (v: { data: Row[] }) => unknown, reject?: (e: unknown) => unknown): unknown {
    return Promise.resolve({ data: this.rowsOut() }).then(resolve, reject)
  }
}

function fakeDb(tables: Record<string, Row[]>) {
  return { from: (name: string) => new Query(tables[name] ?? []) } as any
}

const P1 = 'p1'
const P2 = 'p2'
const PKG_SUPPORT = 'pkg-support'
const PKG_AGENT = 'pkg-agent'

const packages: Row[] = [
  { id: PKG_SUPPORT, code: 'base', title: 'Базовый', title_en: 'Basic', kind: 'support', credits: 1070 },
  { id: PKG_AGENT, code: 'agent-start', title: 'Sale AI-агент — Старт', title_en: null, kind: 'agent', credits: 100 },
]

function period(over: Row): Row {
  return {
    id: 'per-' + Math.random().toString(36).slice(2),
    project_id: P1,
    package_id: PKG_SUPPORT,
    period_end: '2026-12-21T00:00:00+00:00',
    status: 'active',
    credits_limit: 1070,
    credits_used: 0,
    ...over,
  }
}

test('проект с поддержкой и пробным агентом даёт два модуля, агент — свой', async () => {
  const db = fakeDb({
    client_projects: [
      { id: P1, client_id: 'c1', title: 'Карпов', package_id: null, auto_renew: false, status: 'active', settings: null },
    ],
    package_periods: [
      period({ package_id: PKG_SUPPORT, period_end: '2026-12-21T00:00:00+00:00', credits_limit: 1070 }),
      period({ package_id: PKG_AGENT, period_end: '2026-12-14T00:14:00+00:00', credits_limit: 100 }),
    ],
    packages,
    client_credit_topups: [],
    orders: [],
    order_items: [],
    billing_documents: [],
    catalog_items: [],
  })

  const modules = await buildModules(db, 'c1')
  const byId = new Map(modules.map((m) => [m.module_id, m]))

  assert.equal(modules.length, 2, 'ожидается модуль поддержки и модуль агента')
  assert.ok(byId.has('pkg:' + PKG_SUPPORT))
  const agent = byId.get('pkg:' + PKG_AGENT)
  assert.ok(agent, 'модуль Sale AI-агента не построен')
  assert.equal(agent!.product_type, 'sale_agent')
  assert.equal(agent!.project_id, P1)
  assert.equal(agent!.status, 'active')
  assert.equal(agent!.credits.period_left, 100)
  assert.equal(agent!.credits.included, 100)
  assert.equal(byId.get('pkg:' + PKG_SUPPORT)!.credits.period_left, 1070, 'кредиты поддержки не должны смешиваться с агентом')
})

test('один пакет на двух проектах — один модуль с двумя проектами', async () => {
  const db = fakeDb({
    client_projects: [
      { id: P1, client_id: 'c1', title: 'Карпов', package_id: null, auto_renew: false, status: 'active', settings: null },
      { id: P2, client_id: 'c1', title: 'Второй сайт', package_id: null, auto_renew: true, status: 'active', settings: null },
    ],
    package_periods: [
      period({ project_id: P1, package_id: PKG_SUPPORT }),
      period({ project_id: P2, package_id: PKG_SUPPORT }),
    ],
    packages,
    client_credit_topups: [],
    orders: [],
    order_items: [],
    billing_documents: [],
    catalog_items: [],
  })

  const modules = await buildModules(db, 'c1')
  const support = modules.filter((m) => m.module_id === 'pkg:' + PKG_SUPPORT)
  assert.equal(support.length, 1)
  assert.deepEqual(support[0].projects.map((p) => p.id).sort(), [P1, P2])
  assert.equal(support[0].credits.period_left, 2140)
})

test('истёкший период агента остаётся модулем со статусом expired', async () => {
  const db = fakeDb({
    client_projects: [
      { id: P1, client_id: 'c1', title: 'Карпов', package_id: null, auto_renew: false, status: 'active', settings: null },
    ],
    package_periods: [
      period({ package_id: PKG_SUPPORT }),
      period({ package_id: PKG_AGENT, period_end: '2026-01-01T00:00:00+00:00', credits_limit: 100 }),
    ],
    packages,
    client_credit_topups: [],
    orders: [],
    order_items: [],
    billing_documents: [],
    catalog_items: [],
  })

  const modules = await buildModules(db, 'c1')
  const agent = modules.find((m) => m.module_id === 'pkg:' + PKG_AGENT)
  assert.ok(agent)
  assert.equal(agent!.status, 'expired')
})
