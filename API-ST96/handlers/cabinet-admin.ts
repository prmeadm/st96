/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { ensureAgentForOrder } from '../../crm/server/saleAgent/provision.js'
import { dbSchema } from '../../crm/server/env.js'
import { currentAdmin, json, adminUserId } from '../../crm/server/adminAuth.js'
import { paymentSummaryByOrder } from '../../crm/server/paymentSummary.js'
import { buildModules } from '../../crm/server/cabinet/modules.js'
import { CabinetError, productResponse, productSaveResponse } from '../../crm/server/saleAgent/cabinetActions.js'
import { agentAnalytics } from '../../crm/server/saleAgent/analytics.js'
import { getBalance } from '../../crm/server/saleAgent/balance.js'
import { normalizeLimits } from '../../crm/server/saleAgent/settings.js'
import { loadDiscounts } from '../../crm/server/discounts.js'
import { agentPackagePrice } from '../../crm/server/packagePricing.js'

export const config = { runtime: 'edge' }

// Операции кабинета: биллинг — только owner/billing, управление модулями/агентами — owner/manager.
const BILLING_ACTIONS = new Set([
  'orders', 'order', 'client_packages', 'attach_project', 'confirm_payment', 'void_order',
  'renew_agent', 'sale_agent_manual_grant', 'period_extend', 'credits_grant', 'document_requeue', 'document_void',
])
const MANAGER_ACTIONS = new Set([
  'modules', 'client_add_agent_site', 'sale_agents', 'sale_agent', 'project_rename',
  'module_pause', 'module_resume', 'sale_agent_save', 'sale_agent_status',
])

type Db = any
type RenewalOrder = { id: string; number: string; amount: number; currency: string; status: string }

export async function findOpenRenewal(db: Db, clientId: string, projectId: string): Promise<RenewalOrder | null> {
  const { data } = await db
    .from('orders')
    .select('id, number, amount, currency, status')
    .eq('client_id', clientId)
    .eq('project_id', projectId)
    .eq('kind', 'renewal')
    .in('status', ['pending_payment', 'paid'])
    .maybeSingle()
  return (data as RenewalOrder | null) ?? null
}

type OrderRow = {
  id: string
  number: string
  client_id: string
  project_id: string | null
  kind: string
  payer_type: string
  status: string
  amount: number
  currency: string
  buyer: Record<string, unknown> | null
  meta: Record<string, unknown> | null
  invoice_id: string | null
  period_id: string | null
  created_at: string
  expires_at: string
}

export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 503)
  const actor = await currentAdmin(req, url, key)
  if (actor instanceof Response) return actor
  const role = actor.role
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const action = new URL(req.url).searchParams.get('action') || 'orders'
  if (action !== 'notifications') {
    const ok = role === 'owner' || (role === 'billing' && BILLING_ACTIONS.has(action)) || (role === 'manager' && MANAGER_ACTIONS.has(action))
    if (!ok) return json({ error: 'Forbidden' }, 403)
  }

  if (action === 'orders') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const { data, error } = await db
      .from('orders')
      .select('id, number, client_id, project_id, kind, payer_type, status, amount, currency, created_at, expires_at, clients(name, email, company), client_projects(title, domain)')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) return json({ error: 'orders_failed' }, 500)
    const rows = (data ?? []) as { id: string }[]
    const pays = await paymentSummaryByOrder(db, rows.map((o) => o.id))
    return json({ items: rows.map((o) => ({ ...o, payment: pays.get(o.id) ?? null })) })
  }

  if (action === 'notifications') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const [{ data: orders }, { data: payments }] = await Promise.all([
      db.from('orders').select('id, number, kind, status, amount, currency, payer_type, created_at').order('created_at', { ascending: false }).limit(15),
      db.from('payments').select('id, status, amount_minor, currency, paid_at, created_at, order_id').eq('status', 'paid').order('paid_at', { ascending: false }).limit(15),
    ])
    return json({ orders: orders ?? [], payments: payments ?? [] })
  }

  if (action === 'order') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!id) return json({ error: 'id is required' }, 400)
    const { data: order } = await db.from('orders').select('*, clients(name, email, company, legal_name, unp), client_projects(title, domain)').eq('id', id).maybeSingle()
    if (!order) return json({ error: 'Not found' }, 404)
    const [{ data: items }, { data: docs }, { data: invoice }, { data: payments }] = await Promise.all([
      db.from('order_items').select('*').eq('order_id', id),
      db.from('billing_documents').select('*').eq('order_id', id).order('created_at'),
      order.invoice_id ? db.from('invoices').select('*').eq('id', order.invoice_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from('payments').select('id, status, amount_minor, currency, provider, paid_at, created_at, md_order_id, bank_status, error_code, error_message').eq('order_id', id).order('created_at', { ascending: false }),
    ])
    return json({ order, items: items ?? [], documents: docs ?? [], invoice: invoice ?? null, payments: payments ?? [] })
  }

  if (action === 'modules') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const clientId = new URL(req.url).searchParams.get('client_id') || ''
    if (!clientId) return json({ error: 'client_id is required' }, 400)
    return json({ modules: await buildModules(db, clientId) })
  }

  // Пакеты и проекты для ручной выдачи из карточки клиента.
  if (action === 'client_packages') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const clientId = new URL(req.url).searchParams.get('client_id') || ''
    if (!clientId) return json({ error: 'client_id is required' }, 400)
    const [{ data: packages, error: packageError }, { data: projects, error: projectError }] = await Promise.all([
      db.from('packages').select('id, code, title, kind, period, credits, is_active').order('sort_order').order('title'),
      db.from('client_projects').select('id, title, package_id, status').eq('client_id', clientId).order('created_at'),
    ])
    if (packageError || projectError) return json({ error: 'packages_failed' }, 500)
    return json({ packages: packages ?? [], projects: projects ?? [] })
  }

  // Добавить второй сайт клиенту из админки: новый проект + заказ/счёт на агентский пакет
  // с той же скидкой второго сайта, что и в кабинете клиента (25% для Профессионального и Бизнеса).
  if (action === 'client_add_agent_site') {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const clientId = typeof body.client_id === 'string' ? body.client_id : ''
    const packageId = typeof body.package_id === 'string' ? body.package_id : ''
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
    const domain = typeof body.domain === 'string' ? body.domain.trim().slice(0, 300) : ''
    const months = Number(body.months) === 12 ? 12 : 1
    if (!clientId || !packageId || !title) return json({ error: 'client_id, package_id and title are required' }, 400)
    const { data: clientRow } = await db.from('clients').select('id, client_kind').eq('id', clientId).maybeSingle()
    if (!clientRow) return json({ error: 'client_not_found' }, 404)
    const { data: pkg } = await db.from('packages').select('id, code, title, price, currency, kind, is_active').eq('id', packageId).maybeSingle()
    if (!pkg || !pkg.is_active || pkg.kind !== 'agent') return json({ error: 'package_not_found' }, 422)
    if (pkg.price == null) return json({ error: 'price_missing' }, 409)
    const { data: createdProject, error: projectErr } = await db.from('client_projects').insert({
      client_id: clientId, title, domain: domain || null, status: 'active',
    }).select('id, title').single()
    if (projectErr || !createdProject) return json({ error: 'project_create_failed' }, 500)
    const projectId = (createdProject as { id: string }).id
    const price = await agentPackagePrice(db, clientId, { id: pkg.id, code: pkg.code, price: Number(pkg.price) }, projectId, months, await loadDiscounts(db), Date.now())
    const currency = (pkg.currency as string | null) ?? 'BYN'
    const { data: inv, error: invErr } = await db.from('invoices').insert({
      client_id: clientId, project_id: projectId, kind: 'period', amount: price, currency, status: 'sent', link_or_file: 'admin:add-site',
    }).select('id').single()
    if (invErr || !inv) {
      await db.from('client_projects').delete().eq('id', projectId)
      return json({ error: 'invoice_failed' }, 500)
    }
    const clientKind = (clientRow as { client_kind?: string | null }).client_kind
    const { data: order, error: orderErr } = await db.from('orders').insert({
      client_id: clientId, project_id: projectId, kind: 'package', payer_type: clientKind === 'legal' ? 'legal' : 'individual',
      status: 'pending_payment', amount: price, currency, invoice_id: (inv as { id: string }).id, buyer: {},
      meta: { source: 'admin_add_site', package_code: pkg.code, months },
    }).select('id, number, amount, currency, status').single()
    if (orderErr || !order) {
      await db.from('invoices').delete().eq('id', (inv as { id: string }).id)
      await db.from('client_projects').delete().eq('id', projectId)
      return json({ error: 'order_failed' }, 500)
    }
    const orderRow = order as { id: string; number: string; amount: number; currency: string; status: string }
    const itemTitle = months === 12 ? String(pkg.title) + ' · год' : String(pkg.title)
    const { error: itemErr } = await db.from('order_items').insert({
      order_id: orderRow.id, kind: 'package', package_id: pkg.id, title: itemTitle,
      unit_price: price, quantity: 1, amount: price, months, project_id: projectId,
      meta: { project_id: projectId, months },
    })
    if (itemErr) {
      await db.from('orders').delete().eq('id', orderRow.id)
      await db.from('invoices').delete().eq('id', (inv as { id: string }).id)
      await db.from('client_projects').delete().eq('id', projectId)
      return json({ error: 'items_failed' }, 500)
    }
    return json({ ok: true, project: createdProject, order: orderRow })
  }

  // ── Sale AI-агент: установленные виджеты клиентов ────────────────────────
  // Список: по строке на клиента/виджет (сайт, остаток кредитов, статус).
  if (action === 'sale_agents') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const { data: agents, error } = await db
      .from('sale_agents')
      .select('id, client_id, project_id, name, site_url, status, public_key, last_seen_at, created_at, config, clients(name, company, email, tg_username, phone, client_kind), client_projects(title, domain)')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return json({ error: 'agents_failed' }, 500)
    const rows = (agents ?? []) as Record<string, any>[]
    const balances = await Promise.all(rows.map((a) => getBalance(db, a.id).catch(() => null)))
    return json({
      agents: rows.map((a, i) => ({
        ...a,
        config: {
          name: (a.config as Record<string, unknown> | null)?.name ?? null,
          greeting: (a.config as Record<string, unknown> | null)?.greeting ?? null,
          tone: (a.config as Record<string, unknown> | null)?.tone ?? null,
          lang: (a.config as Record<string, unknown> | null)?.lang ?? 'ru',
          platform: (a.config as Record<string, unknown> | null)?.platform ?? 'custom',
        },
        credits: balances[i],
      })),
    })
  }

  // Карточка виджета: все настройки из кабинета клиента + аналитика + ошибки только этого агента.
  if (action === 'sale_agent') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
    const sp = new URL(req.url).searchParams
    const id = sp.get('id') || ''
    if (!id) return json({ error: 'id is required' }, 400)
    const { data: agent } = await db
      .from('sale_agents')
      .select('id, client_id, project_id, name, site_url, status, public_key, last_seen_at, created_at, paused_reason, clients(name, company, email, tg_username, phone, client_kind), client_projects(title, domain)')
      .eq('id', id)
      .maybeSingle()
    if (!agent) return json({ error: 'not_found' }, 404)
    try {
      const { product } = await productResponse(db, agent.client_id, id)
      const days = Number(sp.get('days') || 30)
      const analytics = await agentAnalytics(db, id, Number.isFinite(days) ? days : 30)
      const { data: errors } = await db
        .from('sale_agent_errors')
        .select('id, created_at, level, scope, code, message, meta')
        .eq('agent_id', id)
        .order('created_at', { ascending: false })
        .limit(100)
      return json({ agent, product, analytics, errors: errors ?? [] })
    } catch (e) {
      if (e instanceof CabinetError) return json({ error: e.code, message: e.message }, e.status)
      return json({ error: 'agent_failed' }, 500)
    }
  }

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  if (action === 'attach_project') {
    const orderId = typeof body.order_id === 'string' ? body.order_id : ''
    const projectId = typeof body.project_id === 'string' ? body.project_id : ''
    const projectTitle = typeof body.project_title === 'string' ? body.project_title.trim().slice(0, 200) : ''
    const domain = typeof body.domain === 'string' ? body.domain.trim().slice(0, 300) : ''
    if (!orderId || (!projectId && !projectTitle)) return json({ error: 'order_id and project_id or project_title are required' }, 400)
    const { data: orderRaw } = await db.from('orders').select('*').eq('id', orderId).maybeSingle()
    const order = orderRaw as OrderRow | null
    if (!order) return json({ error: 'Not found' }, 404)
    if (!['pending_payment', 'paid'].includes(order.status)) return json({ error: 'Only pending or paid orders can be linked' }, 409)

    let targetId = projectId
    let createdProjectId: string | null = null
    if (!targetId) {
      const { data: items } = await db.from('order_items').select('package_id').eq('order_id', order.id).eq('kind', 'package').maybeSingle()
      const packageId = (items as { package_id: string | null } | null)?.package_id ?? null
      const created = await db
        .from('client_projects')
        .insert({ client_id: order.client_id, title: projectTitle, domain: domain || null, package_id: packageId, status: 'active' })
        .select('id')
        .single()
      if (created.error || !created.data) return json({ error: 'Could not create project' }, 500)
      targetId = (created.data as { id: string }).id
      createdProjectId = targetId
    } else {
      const { data: project } = await db.from('client_projects').select('id, client_id').eq('id', targetId).maybeSingle()
      if (!project || (project as { client_id: string }).client_id !== order.client_id) {
        return json({ error: 'Project does not belong to the client' }, 422)
      }
    }
    const upd = await db.from('orders').update({ project_id: targetId }).eq('id', orderId).in('status', ['pending_payment', 'paid']).select('id').maybeSingle()
    if (upd.error || !upd.data) {
      if (createdProjectId) await db.from('client_projects').delete().eq('id', createdProjectId)
      return json({ error: 'Could not attach project' }, 409)
    }
    if (order.invoice_id) {
      const inv = await db.from('invoices').update({ project_id: targetId }).eq('id', order.invoice_id)
      if (inv.error) return json({ error: 'Could not attach project to invoice' }, 500)
    }
    return json({ ok: true, project_id: targetId })
  }

  if (action === 'confirm_payment' || action === 'void_order') {
    const orderId = typeof body.order_id === 'string' ? body.order_id : ''
    if (!orderId) return json({ error: 'order_id is required' }, 400)
    const adminId = await adminUserId(req, url, key)
    // Ручное подтверждение всегда идёт от имени администратора: p_admin должен быть задан,
    // иначе RPC примет вызов за банковский автопуть (со сверкой суммы и запретом юрлиц).
    if (!adminId) return json({ error: 'Unauthorized' }, 401)
    const fn = action === 'confirm_payment' ? 'cabinet_confirm_payment' : 'cabinet_void_order'
    const { data, error } = await db.rpc(fn, { p_order_id: orderId, p_admin: adminId })
    if (error) return json({ error: 'transaction_failed' }, 500)
    const result = (data ?? {}) as { ok?: boolean; error?: string; idempotent?: boolean }
    if (result.error) {
      const status =
        result.error === 'not_found' ? 404
          : result.error === 'project_required' || result.error === 'package_not_found' ? 422
            : 409
      return json({ error: result.error }, status)
    }
    if (action === 'confirm_payment') await ensureAgentForOrder(db, orderId)
    return json(result)
  }

  // Ручное продление пакета Sale AI-агента: создаём заказ и счёт, оплату админ подтверждает
  // обычным «Подтвердить оплату» (cabinet_confirm_payment активирует период и кредиты).
  if (action === 'renew_agent') {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const body = (await req.json().catch(() => ({}))) as { agent_id?: string }
    const agentId = typeof body.agent_id === 'string' ? body.agent_id : ''
    if (!agentId) return json({ error: 'agent_id is required' }, 400)
    const { data: agent } = await db.from('sale_agents').select('id, client_id, project_id, name').eq('id', agentId).maybeSingle()
    if (!agent) return json({ error: 'agent_not_found' }, 404)
    const projectId = (agent.project_id as string | null) ?? null
    if (!projectId) return json({ error: 'project_required' }, 422)
    // Пакет продления — последний пакет агента у проекта (активный или истёкший).
    // Пакет поддержки из карточки проекта сюда попадать не должен.
    const { data: period } = await db.from('package_periods').select('package_id, packages!inner(kind)')
      .eq('project_id', projectId).eq('packages.kind', 'agent')
      .order('period_end', { ascending: false }).limit(1).maybeSingle()
    const packageId = period?.package_id ?? null
    if (!packageId) return json({ error: 'package_not_found' }, 422)
    const existing = await findOpenRenewal(db, agent.client_id as string, projectId)
    if (existing) return json({ ok: true, order: existing, idempotent: true })
    const { data: pkg } = await db.from('packages')
      .select('id, code, title, price, currency, period, credits').eq('id', packageId).maybeSingle()
    if (!pkg) return json({ error: 'package_not_found' }, 422)
    // order_items.months допускает только 1 или 12 (CHECK 0049_annual_packages)
    const months = pkg.period === 'year' ? 12 : 1
    const basePrice = Number(pkg.price ?? 0)
    const amount = await agentPackagePrice(db, agent.client_id as string, { id: pkg.id, code: pkg.code as string, price: basePrice }, projectId, months, await loadDiscounts(db), Date.now())
    const currency = (pkg.currency as string | null) ?? 'BYN'
    const { data: inv, error: invErr } = await db.from('invoices').insert({
      client_id: agent.client_id, project_id: projectId, kind: 'period',
      amount, currency, status: 'sent', link_or_file: 'admin:renew',
    }).select('id').single()
    if (invErr || !inv) return json({ error: 'invoice_failed' }, 500)
    const { data: order, error: orderErr } = await db.from('orders').insert({
      client_id: agent.client_id, project_id: projectId, kind: 'renewal', payer_type: 'individual',
      status: 'pending_payment', amount, currency, invoice_id: (inv as { id: string }).id,
      buyer: {}, meta: { source: 'admin_manual_renewal', agent_id: agent.id },
    }).select('id, number, amount, currency, status').single()
    if (orderErr || !order) {
      await db.from('invoices').delete().eq('id', (inv as { id: string }).id)
      return json({ error: 'order_failed' }, 500)
    }
    const orderRow = order as { id: string; number: string; amount: number; currency: string; status: string }
    const { error: itemErr } = await db.from('order_items').insert({
      order_id: orderRow.id, kind: 'package', package_id: pkg.id, title: pkg.title,
      unit_price: amount, quantity: 1, amount, months, meta: { project_id: projectId, months },
    })
    if (itemErr) {
      await db.from('orders').delete().eq('id', orderRow.id)
      await db.from('invoices').delete().eq('id', (inv as { id: string }).id)
      return json({ error: 'items_failed' }, 500)
    }
    return json({ ok: true, order: orderRow })
  }

  // Ручное продление Sale AI-агента из раздела «Sale AI-агент»: можно заменить/продлить
  // пакет, начислить произвольное количество кредитов и снять ручную паузу.
  if (action === 'sale_agent_manual_grant') {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const agentId = typeof body.agent_id === 'string' ? body.agent_id : ''
    const packageId = typeof body.package_id === 'string' && body.package_id ? body.package_id : null
    const addCredits = body.credits === undefined || body.credits === null || body.credits === '' ? 0 : Number(body.credits)
    const months = body.months === undefined || body.months === null || body.months === '' ? 1 : Number(body.months)
    const resume = body.resume !== false
    if (!agentId) return json({ error: 'agent_id is required' }, 400)
    if (!Number.isInteger(addCredits) || addCredits < 0 || addCredits > 1_000_000_000) {
      return json({ error: 'credits must be 0..1000000000' }, 400)
    }
    if (packageId && (!Number.isInteger(months) || months < 1 || months > 24)) {
      return json({ error: 'months must be 1..24' }, 400)
    }
    const { data: agent } = await db.from('sale_agents').select('id, client_id, project_id, status').eq('id', agentId).maybeSingle()
    if (!agent) return json({ error: 'agent_not_found' }, 404)
    const projectId = (agent.project_id as string | null) ?? null
    if (!projectId) return json({ error: 'project_required' }, 422)
    const willResume = resume && (agent.status as string) === 'paused'
    if (!packageId && addCredits === 0 && !willResume) return json({ error: 'nothing_to_apply' }, 400)

    const now = new Date()
    const { data: periodRows, error: periodsError } = await db
      .from('package_periods')
      .select('id, package_id, period_end, credits_limit, credits_used, status, packages!inner(kind)')
      .eq('project_id', projectId)
      .in('status', ['active', 'pending_activation'])
      .eq('packages.kind', 'agent')
    if (periodsError) return json({ error: 'periods_failed' }, 500)
    const periods = (periodRows ?? []) as Array<{
      id: string
      package_id: string | null
      period_end: string
      credits_limit: number | null
      credits_used: number | null
      status: string
    }>
    const activePeriod = periods
      .filter((p) => p.status === 'active' && Date.parse(p.period_end) > now.getTime())
      .sort((a, b) => Date.parse(b.period_end) - Date.parse(a.period_end))[0] ?? null
    if (!packageId && !activePeriod) return json({ error: 'period_required' }, 422)

    let periodResult: { id: string; period_end: string; credits_limit: number } | null = null
    if (packageId) {
      const { data: pkg } = await db.from('packages')
        .select('id, credits, corrections_limit, features_limit, requests_limit, kind, is_active')
        .eq('id', packageId).maybeSingle()
      if (!pkg || !pkg.is_active || pkg.kind !== 'agent') return json({ error: 'package_not_found' }, 422)
      const pkgCredits = Number(pkg.credits ?? 0)
      if (activePeriod && activePeriod.package_id === packageId) {
        const base = Math.max(now.getTime(), Date.parse(activePeriod.period_end))
        const end = new Date(base)
        end.setMonth(end.getMonth() + months)
        const limit = Number(activePeriod.credits_limit ?? 0) + pkgCredits
        const { error } = await db.from('package_periods')
          .update({ period_end: end.toISOString(), credits_limit: limit, status: 'active' })
          .eq('id', activePeriod.id)
        if (error) return json({ error: 'period_update_failed' }, 500)
        periodResult = { id: activePeriod.id, period_end: end.toISOString(), credits_limit: limit }
      } else {
        const idsToExpire = periods.map((p) => p.id)
        if (idsToExpire.length) {
          const { error } = await db.from('package_periods').update({ status: 'expired' }).in('id', idsToExpire)
          if (error) return json({ error: 'period_expire_failed' }, 500)
        }
        const end = new Date(now)
        end.setMonth(end.getMonth() + months)
        const { data: created, error } = await db.from('package_periods').insert({
          project_id: projectId, package_id: packageId, period_start: now.toISOString(), period_end: end.toISOString(),
          status: 'active', credits_limit: pkgCredits,
          corrections_limit: pkg.corrections_limit, features_limit: pkg.features_limit, requests_limit: pkg.requests_limit,
        }).select('id, period_end, credits_limit').single()
        if (error || !created) return json({ error: 'period_create_failed' }, 500)
        periodResult = created as { id: string; period_end: string; credits_limit: number }
        const { error: projectError } = await db.from('client_projects').update({ package_id: packageId }).eq('id', projectId)
        if (projectError) return json({ error: 'project_update_failed' }, 500)
      }
    }

    let topupId: string | null = null
    if (addCredits > 0) {
      const { data: topup, error } = await db.from('client_credit_topups')
        .insert({ client_id: agent.client_id, project_id: projectId, order_id: null, credits: addCredits })
        .select('id').single()
      if (error || !topup) return json({ error: 'credits_failed' }, 500)
      topupId = (topup as { id: string }).id
    }

    let resumed = false
    if (willResume) {
      const { error } = await db.from('sale_agents').update({ status: 'active', paused_reason: null }).eq('id', agentId)
      if (error) return json({ error: 'resume_failed' }, 500)
      resumed = true
    }

    return json({ ok: true, period: periodResult, credits_added: addCredits, topup_id: topupId, resumed })
  }

  if (action === 'project_rename') {
    const projectId = typeof body.project_id === 'string' ? body.project_id : ''
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
    if (!projectId || !title) return json({ error: 'project_id and title are required' }, 400)
    const { data, error } = await db.from('client_projects').update({ title }).eq('id', projectId).select('id, title').maybeSingle()
    if (error) return json({ error: 'rename_failed' }, 500)
    if (!data) return json({ error: 'not_found' }, 404)
    return json({ project: data })
  }

  if (action === 'period_extend') {
    const periodId = typeof body.period_id === 'string' ? body.period_id : ''
    const months = Number(body.months)
    if (!periodId || !Number.isInteger(months) || months < 1 || months > 24) {
      return json({ error: 'period_id and months (1..24) are required' }, 400)
    }
    const { data: p } = await db.from('package_periods').select('id, period_end').eq('id', periodId).maybeSingle()
    if (!p) return json({ error: 'not_found' }, 404)
    const next = new Date(String((p as { period_end: string }).period_end))
    next.setMonth(next.getMonth() + months)
    const { error } = await db.from('package_periods').update({ period_end: next.toISOString() }).eq('id', periodId)
    if (error) return json({ error: 'extend_failed' }, 500)
    return json({ ok: true, period_end: next.toISOString() })
  }

  if (action === 'credits_grant') {
    const clientId = typeof body.client_id === 'string' ? body.client_id : ''
    const projectId = typeof body.project_id === 'string' && body.project_id ? body.project_id : null
    const credits = Number(body.credits)
    if (!clientId || !Number.isInteger(credits) || credits <= 0 || credits > 100000) {
      return json({ error: 'client_id and credits (>0) are required' }, 400)
    }
    const { data, error } = await db
      .from('client_credit_topups')
      .insert({ client_id: clientId, project_id: projectId, order_id: null, credits })
      .select('id')
      .single()
    if (error) return json({ error: 'grant_failed' }, 500)
    return json({ ok: true, id: (data as { id: string }).id })
  }

  if (action === 'module_pause' || action === 'module_resume') {
    const projectId = typeof body.project_id === 'string' ? body.project_id : ''
    if (!projectId) return json({ error: 'project_id is required' }, 400)
    const { data: cur } = await db.from('client_projects').select('settings').eq('id', projectId).maybeSingle()
    if (!cur) return json({ error: 'not_found' }, 404)
    const prev = ((cur as { settings?: Record<string, unknown> } | null)?.settings ?? {}) as Record<string, unknown>
    const next = { ...prev }
    if (action === 'module_pause') next.paused = true
    else delete next.paused
    const { error } = await db.from('client_projects').update({ settings: next }).eq('id', projectId)
    if (error) return json({ error: 'pause_failed' }, 500)
    return json({ ok: true, paused: action === 'module_pause' })
  }

  if (action === 'document_requeue') {
    const documentId = typeof body.document_id === 'string' ? body.document_id : ''
    if (!documentId) return json({ error: 'document_id is required' }, 400)
    const { data: doc } = await db.from('billing_documents').select('id, status').eq('id', documentId).maybeSingle()
    if (!doc) return json({ error: 'not_found' }, 404)
    if ((doc as { status: string }).status === 'void') return json({ error: 'document_void' }, 409)
    const { error } = await db
      .from('document_outbox')
      .upsert({ document_id: documentId, status: 'queued', attempts: 0, last_error: null }, { onConflict: 'document_id' })
    if (error) return json({ error: 'requeue_failed' }, 500)
    return json({ ok: true })
  }

  if (action === 'document_void') {
    const documentId = typeof body.document_id === 'string' ? body.document_id : ''
    if (!documentId) return json({ error: 'document_id is required' }, 400)
    const { error } = await db.from('billing_documents').update({ status: 'void' }).eq('id', documentId)
    if (error) return json({ error: 'void_failed' }, 500)
    await db.from('document_outbox').update({ status: 'failed', last_error: 'document_void' }).eq('document_id', documentId)
    return json({ ok: true })
  }

  // ── Sale AI-агент: правка настроек и пауза/запуск виджета ──────────────────
  if (action === 'sale_agent_save') {
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) return json({ error: 'id is required' }, 400)
    const { data: agent } = await db.from('sale_agents').select('id, client_id').eq('id', id).maybeSingle()
    if (!agent) return json({ error: 'not_found' }, 404)
    if (body.limits !== undefined) {
      const { data: row } = await db.from('sale_agents').select('limits').eq('id', id).maybeSingle()
      const next = normalizeLimits(body.limits, (row as { limits?: unknown } | null)?.limits ?? null)
      const { error } = await db.from('sale_agents').update({ limits: next }).eq('id', id)
      if (error) return json({ error: 'limits_failed' }, 500)
    }
    try {
      const res = await productSaveResponse(db, (agent as { client_id: string }).client_id, body as never)
      return json(res)
    } catch (e) {
      if (e instanceof CabinetError) return json({ error: e.code, message: e.message }, e.status)
      return json({ error: 'save_failed' }, 500)
    }
  }

  // Запустить/остановить виджет: остановленный виджет не показывается на сайте клиента
  // (публичный конфиг отдаёт status='paused', скрипт не монтируется).
  if (action === 'sale_agent_status') {
    const id = typeof body.id === 'string' ? body.id : ''
    const status = body.status === 'paused' ? 'paused' : body.status === 'active' ? 'active' : ''
    if (!id || !status) return json({ error: 'id and status are required' }, 400)
    const reason = typeof body.reason === 'string' ? body.reason.slice(0, 200) : 'admin'
    const { error } = await db
      .from('sale_agents')
      .update({ status, paused_reason: status === 'paused' ? reason : null })
      .eq('id', id)
    if (error) return json({ error: 'status_failed' }, 500)
    return json({ ok: true, status })
  }

  return json({ error: 'Unknown action' }, 404)
}
