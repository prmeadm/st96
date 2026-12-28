// Агрегатор модулей кабинета v2.
// Модуль = оплаченный продукт (пакет ИЛИ услуга). Проекты — внутри модуля (модуль может содержать несколько).
// Источник: client_projects + package_periods + packages + order_items(kind='service') + billing_documents.
// Не создаёт новых тяжёлых таблиц: модуль — производная сущность (см. docs/CABINET-V2-MODULES.md §2).

import type { CabinetModule, ModuleCredits, ModuleDocument, ModuleProject, ModuleStatus, ProductType } from '../../shared/cabinet.js'

type Db = any

type ProjectRow = {
  id: string
  title: string | null
  package_id: string | null
  auto_renew: boolean | null
  status: string
  settings: Record<string, unknown> | null
}

type PeriodRow = {
  id: string
  project_id: string
  package_id: string | null
  period_end: string | null
  status: string
  credits_limit: number | null
  credits_used: number | null
}

type PackageRow = {
  id: string
  code: string | null
  title: string
  title_en: string | null
  kind: string | null
  credits: number | null
}

type ItemRow = {
  id: string
  order_id: string
  project_id: string | null
  kind: string
  title: string
  catalog_item_id: string | null
  meta: Record<string, unknown> | null
}

function productTypeOf(kind: string | null | undefined): ProductType {
  if (kind === 'agent') return 'sale_agent'
  if (kind === 'support') return 'support'
  if (kind === 'light') return 'ai_agents'
  if (kind === 'web') return 'web_apps'
  if (kind === 'saas') return 'saas'
  return 'custom'
}

function moduleStatus(period: PeriodRow): ModuleStatus {
  if (period.status === 'pending_activation') return 'draft'
  if (period.period_end && new Date(period.period_end).getTime() < Date.now()) return 'expired'
  return 'active'
}

function zeroCredits(): ModuleCredits {
  return { period_left: 0, topup_left: 0, total_left: 0, included: 0, period_end: null }
}

function dedupDocs(groups: ModuleDocument[][]): ModuleDocument[] {
  const seen = new Set<string>()
  const out: ModuleDocument[] = []
  for (const g of groups) for (const d of g) {
    if (seen.has(d.id)) continue
    seen.add(d.id)
    out.push(d)
  }
  return out
}

export async function buildModules(db: Db, clientId: string): Promise<CabinetModule[]> {
  const { data: projectsRaw } = await db
    .from('client_projects')
    .select('id, title, package_id, auto_renew, status, settings')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
  const projects = (projectsRaw ?? []) as ProjectRow[]

  const projectIds = projects.map((p) => p.id)

  const periodsRaw = projectIds.length
    ? (
        await db
          .from('package_periods')
          .select('id, project_id, package_id, period_end, status, credits_limit, credits_used')
          .in('project_id', projectIds)
          .in('status', ['active', 'pending_activation'])
          .order('period_end', { ascending: false })
      ).data
    : []
  const periods = (periodsRaw ?? []) as PeriodRow[]

  const packageIds = Array.from(
    new Set([
      ...projects.map((p) => p.package_id).filter((x): x is string => !!x),
      ...periods.map((p) => p.package_id).filter((x): x is string => !!x),
    ]),
  )
  const { data: packagesRaw } = packageIds.length
    ? await db.from('packages').select('id, code, title, title_en, kind, credits').in('id', packageIds)
    : { data: [] as PackageRow[] }
  const packages = new Map(((packagesRaw ?? []) as PackageRow[]).map((p) => [p.id, p]))

  const { data: topupsRaw } = await db
    .from('client_credit_topups')
    .select('project_id, credits, credits_used')
    .eq('client_id', clientId)
  const topupByProject = new Map<string, number>()
  for (const t of (topupsRaw ?? []) as { project_id: string | null; credits: number; credits_used: number }[]) {
    if (!t.project_id) continue
    const left = Math.max(0, Number(t.credits) - Number(t.credits_used))
    topupByProject.set(t.project_id, (topupByProject.get(t.project_id) || 0) + left)
  }

  const { data: ordersRaw } = await db
    .from('orders')
    .select('id')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(300)
  const orderIds = ((ordersRaw ?? []) as { id: string }[]).map((o) => o.id)

  const { data: itemsRaw } = orderIds.length
    ? await db.from('order_items').select('id, order_id, project_id, kind, title, catalog_item_id, meta').in('order_id', orderIds)
    : { data: [] as ItemRow[] }
  const items = (itemsRaw ?? []) as ItemRow[]

  const { data: docsRaw } = orderIds.length
    ? await db
        .from('billing_documents')
        .select('id, order_id, kind, number, status')
        .in('order_id', orderIds)
        .order('created_at', { ascending: false })
    : { data: [] as { id: string; order_id: string | null; kind: string; number: string; status: string }[] }
  const docsByOrder = new Map<string, ModuleDocument[]>()
  for (const d of (docsRaw ?? []) as { id: string; order_id: string | null; kind: string; number: string; status: string }[]) {
    if (!d.order_id) continue
    if (d.kind !== 'invoice' && d.kind !== 'act' && d.kind !== 'receipt') continue
    if (d.status === 'void') continue
    const list = docsByOrder.get(d.order_id) ?? []
    list.push({ id: d.id, kind: d.kind, number: d.number, status: d.status === 'issued' ? 'issued' : d.status === 'void' ? 'void' : 'draft' })
    docsByOrder.set(d.order_id, list)
  }

  const projectsByOrder = new Map<string, Set<string>>()
  for (const it of items) {
    if (it.project_id) {
      const set = projectsByOrder.get(it.order_id) ?? new Set<string>()
      set.add(it.project_id)
      projectsByOrder.set(it.order_id, set)
    }
  }
  const docsByProject = new Map<string, ModuleDocument[]>()
  for (const [orderId, docs] of docsByOrder) {
    for (const pid of projectsByOrder.get(orderId) ?? []) {
      docsByProject.set(pid, [...(docsByProject.get(pid) ?? []), ...docs])
    }
  }

  const nowTs = Date.now()

  type Entry = {
    period: PeriodRow | null
    pkgId: string | null
    periodCredits: number
    topupLeft: number
    paused: boolean
  }
  const makeEntry = (project: ProjectRow, period: PeriodRow | null): Entry => {
    const pkgId = period?.package_id || project.package_id || null
    const periodCredits = period
      ? Math.max(0, Number(period.credits_limit ?? 0) - Number(period.credits_used ?? 0))
      : 0
    const topupLeft = topupByProject.get(project.id) ?? 0
    const paused = project.settings?.paused === true
    return { period, pkgId, periodCredits, topupLeft, paused }
  }
  // Лучший период из однотипных: действующий, иначе самый поздний (список уже отсортирован по period_end).
  const bestPeriod = (list: PeriodRow[]): PeriodRow | null =>
    list.find((p) => p.status === 'active' && (!p.period_end || new Date(p.period_end).getTime() >= nowTs)) ??
    list[0] ??
    null
  const toModuleProject = (project: ProjectRow, e: Entry): ModuleProject => ({
    id: project.id,
    title: project.title,
    auto_renew: !!project.auto_renew,
    period_end: e.period?.period_end ?? null,
    credits_left: e.periodCredits + e.topupLeft,
    status: e.paused ? 'paused' : e.period ? moduleStatus(e.period) : 'active',
  })

  // Группировка активных проектов по пакету (или «только кредиты»).
  // У одного проекта бывает несколько продуктов: пакет поддержки и пакет Sale AI-агента и т. п.,
  // у каждого свой период, поэтому модуль строится по паре «проект + пакет», а не по проекту целиком.
  const pkgGroups = new Map<string, { project: ProjectRow; entry: Entry }[]>()
  const entryByProject = new Map<string, Entry>()
  const topupOnly: ProjectRow[] = []
  for (const project of projects) {
    if (project.status !== 'active') continue
    const projectPeriods = periods.filter((p) => p.project_id === project.id)
    const mainEntry = makeEntry(project, bestPeriod(projectPeriods))
    entryByProject.set(project.id, mainEntry)

    const periodsByPkg = new Map<string, PeriodRow[]>()
    for (const p of projectPeriods) {
      const key = p.package_id ?? ''
      periodsByPkg.set(key, [...(periodsByPkg.get(key) ?? []), p])
    }
    let grouped = false
    for (const [key, list] of periodsByPkg) {
      const pkgId = key || project.package_id || null
      const period = bestPeriod(list)
      if (!pkgId || !(packages.get(pkgId) || period)) continue
      pkgGroups.set(pkgId, [...(pkgGroups.get(pkgId) ?? []), { project, entry: makeEntry(project, period) }])
      grouped = true
    }
    if (!grouped && mainEntry.topupLeft > 0) topupOnly.push(project)
  }

  const modules: CabinetModule[] = []

  for (const [pkgId, rows] of pkgGroups) {
    const pkg = packages.get(pkgId)
    const mp = rows.map((r) => toModuleProject(r.project, r.entry))
    const primary = rows[0].project
    const primaryE = rows[0].entry
    const periodLeft = rows.reduce((s, r) => s + r.entry.periodCredits, 0)
    const topupLeftSum = rows.reduce((s, r) => s + r.entry.topupLeft, 0)
    modules.push({
      module_id: 'pkg:' + pkgId,
      product_type: productTypeOf(pkg?.kind),
      product_title: pkg?.title ?? 'Пакет',
      product_title_en: pkg?.title_en ?? null,
      package_code: pkg?.code ?? null,
      project_id: primary.id,
      project_title: primary.title,
      projects: mp,
      status: primaryE.paused ? 'paused' : primaryE.period ? moduleStatus(primaryE.period) : 'active',
      period_end: primaryE.period?.period_end ?? null,
      deadline: null,
      auto_renew: mp[0]?.auto_renew ?? false,
      credits: {
        period_left: periodLeft,
        topup_left: topupLeftSum,
        total_left: periodLeft + topupLeftSum,
        included: Number(pkg?.credits ?? 0),
        period_end: primaryE.period?.period_end ?? null,
      },
      documents: dedupDocs(rows.map((r) => docsByProject.get(r.project.id) ?? [])),
      stats: {},
    })
  }

  if (topupOnly.length) {
    const mp = topupOnly.map((p) => toModuleProject(p, entryByProject.get(p.id)!))
    const topupLeftSum = topupOnly.reduce((s, p) => s + entryByProject.get(p.id)!.topupLeft, 0)
    modules.push({
      module_id: 'topup:aggregate',
      product_type: 'custom',
      product_title: 'Докупаемые кредиты',
      product_title_en: 'Credit top-up',
      project_id: topupOnly[0].id,
      project_title: topupOnly[0].title,
      projects: mp,
      status: 'active',
      period_end: null,
      deadline: null,
      auto_renew: false,
      credits: { period_left: 0, topup_left: topupLeftSum, total_left: topupLeftSum, included: 0, period_end: null },
      documents: dedupDocs(topupOnly.map((p) => docsByProject.get(p.id) ?? [])),
      stats: {},
    })
  }

  // Услуги: группируем по catalog_item_id (иначе по названию), проекты — внутри модуля.
  type SvcGroup = {
    title: string
    title_en: string | null
    deadline: string | null
    projectIds: string[]
    itemIds: string[]
    orderIds: string[]
  }
  const svcGroups = new Map<string, SvcGroup>()
  const svcTitleEn = new Map<string, string | null>()
  for (const it of items) {
    if (it.kind !== 'service') continue
    const key = it.catalog_item_id ?? 'title:' + it.title
    const g = svcGroups.get(key) ?? { title: it.title, title_en: null, deadline: null, projectIds: [], itemIds: [], orderIds: [] }
    if (!g.itemIds.includes(it.id)) g.itemIds.push(it.id)
    if (!g.orderIds.includes(it.order_id)) g.orderIds.push(it.order_id)
    if (it.project_id && !g.projectIds.includes(it.project_id)) g.projectIds.push(it.project_id)
    const dl = typeof it.meta?.deadline === 'string' ? it.meta.deadline : null
    if (dl && !g.deadline) g.deadline = dl
    svcGroups.set(key, g)
  }
  // Английские названия услуг из каталога.
  const svcCatalogIds = Array.from(new Set(items.filter((i) => i.kind === 'service' && i.catalog_item_id).map((i) => i.catalog_item_id as string)))
  if (svcCatalogIds.length) {
    const { data: catRows } = await db.from('catalog_items').select('id, title, title_en').in('id', svcCatalogIds)
    for (const c of (catRows ?? []) as { id: string; title: string | null; title_en: string | null }[]) svcTitleEn.set(c.id, c.title_en ?? null)
  }

  for (const [key, g] of svcGroups) {
    const catId = key.startsWith('title:') ? null : key
    const titleEn = catId ? (svcTitleEn.get(catId) ?? null) : null
    const projs = g.projectIds
      .map((id) => projects.find((p) => p.id === id))
      .filter((p): p is ProjectRow => !!p && p.status === 'active')
      .map((p) => toModuleProject(p, entryByProject.get(p.id)!))
    const primaryProject = projs[0] ?? null
    modules.push({
      module_id: 'svc:' + key,
      product_type: 'service',
      product_title: g.title,
      product_title_en: titleEn,
      project_id: primaryProject?.id ?? null,
      project_title: primaryProject?.title ?? null,
      projects: projs,
      status: 'active',
      period_end: null,
      deadline: g.deadline,
      auto_renew: false,
      credits: zeroCredits(),
      documents: dedupDocs(g.orderIds.map((oid) => docsByOrder.get(oid) ?? [])),
      stats: {},
    })
  }

  return modules
}
