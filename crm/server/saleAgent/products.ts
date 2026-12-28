// Модель чтения «Продукты» для кабинета клиента: агент + пакет + кредиты + заявки.
// Один агент на проект; всё, что здесь собирается, дублируется в карточке клиента в админке.

import type { CabinetProduct, CabinetProductDetail, AgentCredits } from '../../shared/saleAgent'
import { getBalance } from './balance'
import { loadCatalogStatus } from './catalog'
import { readLlmKey } from './delivery'
import {
  activeAgentPeriod,
  embedSnippet,
  hasTelegramSecret,
  hasWebhookSecret,
  installInstructions,
  loadProductSettings,
  maskTail,
  normalizeConfig,
  normalizeDelivery,
  normalizeLimits,
  platformOptions,
  productStatus,
  readiness,
} from './settings'

type Db = any

type AgentRow = {
  id: string
  client_id: string
  project_id: string | null
  name: string | null
  site_url: string | null
  status: string
  public_key: string
  config: unknown
  delivery: unknown
  secrets_enc: unknown
  limits: unknown
  knowledge_text: string | null
  last_seen_at: string | null
  auto_renew?: boolean
  created_at: string
}

type ProjectRow = { id: string; title: string | null; domain: string | null; package_id: string | null; auto_renew: boolean | null }
type PeriodRow = { project_id: string; package_id: string | null; period_end: string; credits_limit: number | null; credits_used: number | null; status: string }
type PackageRow = { id: string; code: string; title: string | null; title_en: string | null }
type TopupRow = { credits: number | null; credits_used: number | null; project_id: string | null }

const toInt = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

const isFuture = (iso: string | null | undefined): boolean => !!iso && Date.parse(iso) > Date.now()

function pickPeriods(periods: PeriodRow[]): { active: PeriodRow | null; latest: PeriodRow | null } {
  const active = periods.filter((p) => p.status === 'active' && isFuture(p.period_end)).sort((a, b) => Date.parse(b.period_end) - Date.parse(a.period_end))[0] ?? null
  const latest = [...periods].sort((a, b) => Date.parse(b.period_end) - Date.parse(a.period_end))[0] ?? null
  return { active, latest }
}

function topupLeft(topups: TopupRow[], projectId: string | null): number {
  return topups.reduce((sum, t) => {
    if (t.project_id && t.project_id !== projectId) return sum
    return sum + Math.max(0, toInt(t.credits) - toInt(t.credits_used))
  }, 0)
}

function creditsFor(period: PeriodRow | null, topups: TopupRow[], projectId: string | null): AgentCredits {
  const periodLeft = period ? Math.max(0, toInt(period.credits_limit) - toInt(period.credits_used)) : 0
  const topLeft = topupLeft(topups, projectId)
  return { period_left: periodLeft, topup_left: topLeft, total_left: periodLeft + topLeft, period_end: period?.period_end ?? null }
}

type Ctx = {
  projects: Map<string, ProjectRow>
  periods: Map<string, PeriodRow[]>
  packages: Map<string, PackageRow>
  topups: TopupRow[]
  usage: Map<string, { messages: number; leads: number }>
  leadCounts: Map<string, number>
  lastActivity: Map<string, string>
  knowledgeCounts: Map<string, number>
}

async function loadContext(db: Db, clientId: string, agentIds: string[], projectIds: string[], withKnowledge: boolean): Promise<Ctx> {
  const [projectsRes, periodsRes, usageRes, leadsRes, convsRes, knRes, topupsRes] = await Promise.all([
    projectIds.length ? db.from('client_projects').select('id, title, domain, package_id, auto_renew').in('id', projectIds) : { data: [] },
    projectIds.length ? db.from('package_periods').select('project_id, package_id, period_end, credits_limit, credits_used, status, packages!inner(kind)').in('project_id', projectIds).eq('packages.kind', 'agent').limit(200) : { data: [] },
    agentIds.length ? db.from('sale_agent_usage').select('agent_id, messages, leads').in('agent_id', agentIds).limit(500) : { data: [] },
    agentIds.length ? db.from('sale_agent_leads').select('agent_id').in('agent_id', agentIds).limit(2000) : { data: [] },
    agentIds.length ? db.from('sale_agent_conversations').select('agent_id, last_message_at').in('agent_id', agentIds).not('last_message_at', 'is', null).order('last_message_at', { ascending: false }).limit(100) : { data: [] },
    withKnowledge && agentIds.length ? db.from('sale_agent_knowledge').select('agent_id').in('agent_id', agentIds).eq('active', true).limit(500) : { data: [] },
    db.from('client_credit_topups').select('credits, credits_used, project_id').eq('client_id', clientId).limit(200),
  ])

  const packagesIds = new Set<string>()
  const periods = new Map<string, PeriodRow[]>()
  for (const p of (periodsRes.data ?? []) as PeriodRow[]) {
    const arr = periods.get(p.project_id) ?? []
    arr.push(p)
    periods.set(p.project_id, arr)
    if (p.package_id) packagesIds.add(p.package_id)
  }
  const projects = new Map<string, ProjectRow>()
  for (const p of (projectsRes.data ?? []) as ProjectRow[]) {
    projects.set(p.id, p)
    if (p.package_id) packagesIds.add(p.package_id)
  }
  const { data: pkgRows } = packagesIds.size
    ? await db.from('packages').select('id, code, title, title_en').in('id', Array.from(packagesIds))
    : { data: [] }
  const packages = new Map<string, PackageRow>(((pkgRows ?? []) as PackageRow[]).map((p) => [p.id, p]))

  const usage = new Map<string, { messages: number; leads: number }>()
  for (const u of (usageRes.data ?? []) as { agent_id: string; messages: number | null; leads: number | null }[]) {
    const cur = usage.get(u.agent_id) ?? { messages: 0, leads: 0 }
    cur.messages += toInt(u.messages)
    cur.leads += toInt(u.leads)
    usage.set(u.agent_id, cur)
  }
  const leadCounts = new Map<string, number>()
  for (const l of (leadsRes.data ?? []) as { agent_id: string }[]) leadCounts.set(l.agent_id, (leadCounts.get(l.agent_id) ?? 0) + 1)
  const lastActivity = new Map<string, string>()
  for (const c of (convsRes.data ?? []) as { agent_id: string; last_message_at: string | null }[]) {
    if (c.last_message_at && !lastActivity.has(c.agent_id)) lastActivity.set(c.agent_id, c.last_message_at)
  }
  const knowledgeCounts = new Map<string, number>()
  for (const k of (knRes.data ?? []) as { agent_id: string }[]) knowledgeCounts.set(k.agent_id, (knowledgeCounts.get(k.agent_id) ?? 0) + 1)

  return { projects, periods, packages, topups: (topupsRes.data ?? []) as TopupRow[], usage, leadCounts, lastActivity, knowledgeCounts }
}

function buildProduct(agent: AgentRow, ctx: Ctx): CabinetProduct {
  const project = agent.project_id ? ctx.projects.get(agent.project_id) ?? null : null
  const { active, latest } = pickPeriods(agent.project_id ? ctx.periods.get(agent.project_id) ?? [] : [])
  // Только пакеты агента: пакет поддержки в проекте не должен выдавать себя за тариф агента.
  const packageId = active?.package_id ?? latest?.package_id ?? null
  const pkg = packageId ? ctx.packages.get(packageId) ?? null : null
  const credits = creditsFor(active, ctx.topups, agent.project_id)
  const ready = readiness({ last_seen_at: agent.last_seen_at, delivery: agent.delivery, knowledge_text: agent.knowledge_text }, ctx.knowledgeCounts.get(agent.id) ?? 0)
  return {
    agent_id: agent.id,
    client_id: agent.client_id,
    project_id: agent.project_id,
    project_title: project?.title ?? null,
    package_code: pkg?.code ?? null,
    package_title: pkg?.title ?? null,
    package_title_en: pkg?.title_en ?? null,
    site_url: agent.site_url ?? project?.domain ?? null,
    status: productStatus(agent, Boolean(active), ready.knowledge && ready.delivery),
    period_end: active?.period_end ?? latest?.period_end ?? null,
    auto_renew: Boolean(project?.auto_renew ?? agent.auto_renew),
    credits,
    readiness: ready,
    leads_total: Math.max(ctx.leadCounts.get(agent.id) ?? 0, ctx.usage.get(agent.id)?.leads ?? 0),
    messages_total: ctx.usage.get(agent.id)?.messages ?? 0,
    last_activity_at: ctx.lastActivity.get(agent.id) ?? agent.last_seen_at ?? null,
    created_at: agent.created_at,
  }
}

/** Список продуктов клиента (вкладка «Продукты»). */
export async function listProducts(db: Db, clientId: string): Promise<CabinetProduct[]> {
  const { data: agents } = await db
    .from('sale_agents')
    .select('id, client_id, project_id, name, site_url, status, public_key, config, delivery, secrets_enc, limits, knowledge_text, last_seen_at, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
    .limit(50)
  const rows = (agents ?? []) as AgentRow[]
  if (!rows.length) return []
  const projectIds = Array.from(new Set(rows.map((a) => a.project_id).filter((id): id is string => !!id)))
  const ctx = await loadContext(db, clientId, rows.map((a) => a.id), projectIds, false)
  return rows.map((a) => buildProduct(a, ctx))
}

/** Детальная карточка продукта: настройки, доставка, заявки, статистика. */
export async function getProduct(db: Db, clientId: string, agentId: string): Promise<CabinetProductDetail | null> {
  const { data: agent } = await db
    .from('sale_agents')
    .select('id, client_id, project_id, name, site_url, status, public_key, config, delivery, secrets_enc, limits, knowledge_text, last_seen_at, created_at')
    .eq('id', agentId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (!agent) return null
  const row = agent as AgentRow
  const projectIds = row.project_id ? [row.project_id] : []
  const ctx = await loadContext(db, clientId, [row.id], projectIds, true)
  const base = buildProduct(row, ctx)

  const product = await loadProductSettings(db)
  const config = normalizeConfig(row.config, null, product.appearance, product.defaults, product.features)
  const catalogStatus = await loadCatalogStatus(db, row.id, config)
  const delivery = normalizeDelivery(row.delivery, null)
  const limits = normalizeLimits(row.limits, null)
  const llmKey = await readLlmKey((row.secrets_enc as Record<string, unknown> | null) ?? null)
  const balance = await getBalance(db, row.id).catch(() => base.credits)

  const since = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10)
  const [{ data: usageRows }, { data: leadRows }] = await Promise.all([
    db.from('sale_agent_usage').select('period_start, messages, leads').eq('agent_id', row.id).gte('period_start', since).limit(30),
    db.from('sale_agent_leads').select('id, name, contact_text, context, status, source_page, created_at').eq('agent_id', row.id).order('created_at', { ascending: false }).limit(10),
  ])

  const dayMap = new Map<string, { messages: number; leads: number }>()
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10)
    dayMap.set(d, { messages: 0, leads: 0 })
  }
  for (const u of (usageRows ?? []) as { period_start: string; messages: number | null; leads: number | null }[]) {
    const cur = dayMap.get(u.period_start)
    if (cur) { cur.messages += toInt(u.messages); cur.leads += toInt(u.leads) }
  }
  const leads = (leadRows ?? []) as { id: string; name: string | null; contact_text: string | null; context: string | null; status: string; source_page: string | null; created_at: string }[]
  const leadIds = leads.map((l) => l.id)
  const { data: deliveryRows } = leadIds.length
    ? await db.from('sale_agent_deliveries').select('lead_id, channel, status').in('lead_id', leadIds).limit(200)
    : { data: [] }
  const byLead = new Map<string, { delivered: string[]; failed: string[] }>()
  for (const d of (deliveryRows ?? []) as { lead_id: string; channel: string; status: string }[]) {
    const cur = byLead.get(d.lead_id) ?? { delivered: [], failed: [] }
    if (d.status === 'sent' || d.status === 'pending') { if (!cur.delivered.includes(d.channel)) cur.delivered.push(d.channel) }
    if (d.status === 'failed' && !cur.failed.includes(d.channel)) cur.failed.push(d.channel)
    byLead.set(d.lead_id, cur)
  }

  const messagesToday = dayMap.get(new Date().toISOString().slice(0, 10))?.messages ?? 0

  return {
    ...base,
    credits: balance,
    public_key: row.public_key,
    embed_snippet: embedSnippet(row.public_key, config.lang),
    config,
    llm: { model: config.llm_model, has_client_key: !!llmKey, key_mask: llmKey ? maskTail(llmKey) : null },
    appearance_options: product.appearance,
    features: product.features,
    catalog_status: catalogStatus,
    install: {
      platform: config.platform,
      platforms: platformOptions(config.lang),
      steps: installInstructions(config.platform, config.lang),
    },
    knowledge_text: row.knowledge_text ?? '',
    delivery: {
      email: { enabled: delivery.email.enabled, addresses: delivery.email.addresses },
      telegram: {
        enabled: delivery.telegram.enabled,
        chat_id: delivery.telegram.chat_id,
        thread_id: delivery.telegram.thread_id,
        has_token: hasTelegramSecret(row.secrets_enc),
        bot_username: null,
      },
      webhook: { enabled: delivery.webhook.enabled, url: delivery.webhook.url, has_secret: hasWebhookSecret(row.secrets_enc) },
      summary: { enabled: delivery.summary.enabled, interval: delivery.summary.interval },
    },
    limits,
    usage: {
      messages_today: messagesToday,
      messages_total: base.messages_total,
      leads_total: base.leads_total,
      last_7d: Array.from(dayMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([day, v]) => ({ day, messages: v.messages, leads: v.leads })),
    },
    leads_recent: leads.map((l) => ({
      id: l.id,
      name: l.name,
      contact: l.contact_text,
      context: l.context,
      status: l.status,
      source_page: l.source_page,
      created_at: l.created_at,
      delivered: byLead.get(l.id)?.delivered ?? [],
      failed: byLead.get(l.id)?.failed ?? [],
    })),
  }
}

/** Активный период агента (для тарифа и проверки статуса). */
export async function productPeriod(db: Db, projectId: string | null) {
  return activeAgentPeriod(db, projectId)
}
