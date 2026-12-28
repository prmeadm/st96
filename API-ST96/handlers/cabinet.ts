/// <reference types="node" />
import { catalogImportResponse, catalogSyncResponse } from '../../crm/server/saleAgent/catalog.js'
import { agentAnalytics } from '../../crm/server/saleAgent/analytics.js'
import { activeAgentPeriod } from '../../crm/server/saleAgent/settings.js'
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { readSession } from '../../crm/server/authSession.js'
import { paymentSummaryByOrder, type PaymentSummary } from '../../crm/server/paymentSummary.js'
import { confirmOrderPaid } from '../../crm/server/paymentConfirm.js'
import { notifyOrderCreated } from '../../crm/server/notifyAdmins.js'
import { buildModules } from '../../crm/server/cabinet/modules.js'
import { resolveOrderLines, lineDisplayTitle } from '../../crm/server/cabinet/orderLines.js'
import { renderDocumentText, type DocFacts, type DocKind } from '../../crm/shared/cabinet/docText'
import { OFFER_VERSION } from '../../crm/shared/offer.js'
import { loadDiscounts } from '../../crm/server/discounts.js'
import { discountedAmount, pickDiscount, type ActiveDiscount } from '../../crm/shared/discounts.js'
import {
  CabinetError,
  listProductsResponse,
  productResponse,
  productSaveResponse,
  productKeyRotateResponse,
  productTestLeadResponse,
  productStatusResponse,
} from '../../crm/server/saleAgent/cabinetActions.js'
import type {
  CabinetBootstrap,
  CabinetDocument,
  CabinetOrder,
  CabinetProfile,
  CabinetProject,
  CabinetSummary,
  CabinetTask,
} from '../../crm/shared/cabinet.js'

export const config = { runtime: 'edge' }

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

// Supabase-клиент без сгенерированных типов БД: проект использует untyped-схему.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const adminDb = (): Db | null => {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    db: { schema: dbSchema() },
    auth: { persistSession: false, autoRefreshToken: false },
  } as any)
}

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown> }

// Страховка от рассинхронизации: банк подтвердил оплату, а заказ остался в pending_payment
// или paid (например, старый деплой без автоподтверждения или сбой confirmOrderPaid).
// Для физлиц повторяем автоподтверждение (выдаём доступ), юрлиц не трогаем — только админ.
async function reconcilePaidOrders<T extends { id: string; status: string; payer_type?: string }>(
  db: Db,
  rows: T[],
  payments: Map<string, PaymentSummary>,
): Promise<void> {
  const toFix = rows.filter(
    (o) => o.payer_type === 'individual' && (o.status === 'pending_payment' || o.status === 'paid') && payments.get(o.id)?.status === 'paid',
  )
  if (!toFix.length) return
  for (const o of toFix) {
    await confirmOrderPaid(db, o.id)
    // Показываем клиенту актуальный статус после попытки активации.
    const { data } = await db.from('orders').select('status').eq('id', o.id).maybeSingle()
    if (data && typeof (data as { status?: string }).status === 'string') o.status = (data as { status: string }).status
  }
}

async function getUser(req: Request): Promise<AuthUser | null> {
  // 1) новая cookie-сессия: браузер не видит Supabase (supabase.co, anon-ключ, sb- токен).
  const payload = await readSession(req)
  if (payload) {
    // Только проверяем access-токен. Обновление (refresh) делает /api/auth?action=refresh —
    // он же перезаписывает cookie. Истёкший токен → null, клиент обновится и повторит запрос.
    const url = process.env.SUPABASE_URL
    const anon =
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY
    if (url && anon) {
      const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
      const { data } = await client.auth.getUser(payload.access_token)
      if (data.user) return { id: data.user.id, email: data.user.email ?? undefined }
    }
    return null
  }
  // 2) обратная совместимость: Bearer-токен (старый клиент, админка).
  const auth = req.headers.get('authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return null
  const url = process.env.SUPABASE_URL
  const anon =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon) return null
  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data } = await client.auth.getUser(token)
  return (data.user as AuthUser | null) ?? null
}

type AccountRow = {
  user_id: string
  client_id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  telegram_username: string | null
  telegram_linked_at: string | null
  onboarding_status: 'telegram_required' | 'complete'
}

type ClientRow = {
  id: string
  name: string | null
  phone: string | null
  company: string | null
  email: string | null
  language: 'ru' | 'en'
}

const toProfile = (acc: AccountRow, client: ClientRow): CabinetProfile => ({
  client_id: client.id,
  email: acc.email || client.email,
  full_name: acc.full_name,
  avatar_url: acc.avatar_url,
  name: client.name,
  phone: client.phone,
  company: client.company,
  language: client.language,
  telegram_username: acc.telegram_username,
  telegram_linked_at: acc.telegram_linked_at,
  onboarding_status: acc.onboarding_status,
})

async function loadAccount(db: Db, userId: string): Promise<AccountRow | null> {
  const { data } = await db.from('client_accounts').select('*').eq('user_id', userId).maybeSingle()
  return (data as AccountRow | null) ?? null
}

async function loadClient(db: Db, clientId: string): Promise<ClientRow | null> {
  const { data } = await db
    .from('clients')
    .select('id, name, phone, company, email, language')
    .eq('id', clientId)
    .maybeSingle()
  return (data as ClientRow | null) ?? null
}

// Ищет карточку клиента по точному lower(email); при нескольких — выбирает с активными проектами,
// остальные фиксирует в client_merges (для разбора админом). Возвращает выбранную карточку или null.
async function findClientByEmail(db: Db, email: string): Promise<{ client: ClientRow | null; linkedExisting: boolean }> {
  const pattern = email.replace(/[\\%_]/g, '\\$&')
  const { data: found } = await db
    .from('clients')
    .select('id, name, phone, company, email, language, created_at')
    .ilike('email', pattern)
  const candidates = ((found ?? []) as (ClientRow & { created_at?: string })[]).filter(
    (c) => (c.email ?? '').toLowerCase() === email,
  )
  if (!candidates.length) return { client: null, linkedExisting: false }

  const ids = candidates.map((c) => c.id)
  const { data: projectsRaw } = await db
    .from('client_projects')
    .select('client_id')
    .in('client_id', ids)
    .eq('status', 'active')
  const active = new Map<string, number>()
  for (const p of (projectsRaw ?? []) as { client_id: string }[]) {
    active.set(p.client_id, (active.get(p.client_id) || 0) + 1)
  }
  candidates.sort((a, b) => {
    const byProjects = (active.get(b.id) || 0) - (active.get(a.id) || 0)
    if (byProjects) return byProjects
    return String(a.created_at || '').localeCompare(String(b.created_at || ''))
  })
  if (candidates.length > 1) {
    const merges = candidates.slice(1).map((c) => ({
      from_client_id: c.id,
      to_client_id: candidates[0].id,
      reason: 'email_duplicate',
      payload: { email, source: 'cabinet_bootstrap' },
    }))
    await db.from('client_merges').insert(merges)
  }
  return { client: candidates[0], linkedExisting: true }
}

// Telegram-аккаунты создаются с техническим email (реальная почта не нужна) — в кабинете его не показываем.
const TELEGRAM_EMAIL_DOMAIN = '@telegram.st96.by'
const visibleEmail = (email: string | null | undefined): string | null =>
  email && !email.toLowerCase().endsWith(TELEGRAM_EMAIL_DOMAIN) ? email : null

async function bootstrap(db: Db, user: AuthUser): Promise<CabinetBootstrap> {
  const meta = user.user_metadata || {}
  const email = visibleEmail((user.email || '').toLowerCase())
  const fullName = (typeof meta.full_name === 'string' && meta.full_name) || (typeof meta.name === 'string' && meta.name) || null
  const avatar = typeof meta.avatar_url === 'string' ? meta.avatar_url : null

  let acc = await loadAccount(db, user.id)
  let created = false
  let linkedExisting = false

  if (!acc) {
    let client: ClientRow | null = null
    if (email) {
      const found = await findClientByEmail(db, email)
      client = found.client
      linkedExisting = found.linkedExisting
    }
    if (!client) {
      const { data: inserted, error } = await db
        .from('clients')
        .insert({
          name: fullName || email,
          email,
          source: 'cabinet',
          language: 'ru',
          consent_at: new Date().toISOString(),
        })
        .select('id, name, phone, company, email, language')
        .single()
      if (error && error.code === '23505' && email) {
        // Гонка: параллельный bootstrap уже создал карточку с этим email — подхватываем её.
        const found = await findClientByEmail(db, email)
        if (!found.client) throw new Error('client_create_failed')
        client = found.client
        linkedExisting = true
      } else if (error || !inserted) {
        throw new Error('client_create_failed')
      } else {
        client = inserted as ClientRow
        created = true
      }
    }
    const { error: accError } = await db.from('client_accounts').insert({
      user_id: user.id,
      client_id: client.id,
      email,
      full_name: fullName || (typeof meta.telegram_username === 'string' ? '@' + meta.telegram_username : null),
      avatar_url: avatar,
      // Telegram больше не обязателен для покупок: привязка — необязательный бонус,
      // который происходит незаметно при переходе в бота.
      onboarding_status: 'complete',
    })
    if (accError) throw new Error('account_create_failed')
    await db.from('clients').update({ last_seen_at: new Date().toISOString() }).eq('id', client.id)
    acc = (await loadAccount(db, user.id)) as AccountRow
    return {
      profile: toProfile(acc, client),
      created,
      linked_existing: linkedExisting,
    }
  }

  await db
    .from('client_accounts')
    .update({
      email: email || acc.email,
      full_name: fullName || acc.full_name,
      avatar_url: avatar || acc.avatar_url,
      // Старые аккаунты с telegram_required нормализуем: Telegram не блокирует покупки.
      onboarding_status: 'complete',
      last_login_at: new Date().toISOString(),
    })
    .eq('user_id', user.id)
  acc.onboarding_status = 'complete'
  await db.from('clients').update({ last_seen_at: new Date().toISOString() }).eq('id', acc.client_id)
  const client = await loadClient(db, acc.client_id)
  if (!client) throw new Error('client_not_found')
  return { profile: toProfile(acc, client), created, linked_existing: linkedExisting }
}

// Позиции заказа (названия оплаченных услуг) и id чека (квитанции) по каждому заказу.
// items — исторические снимки из order_items (источник правды, по-русски);
// items_en — параллельный массив актуальных английских названий пакета/услуги
// (packages.title_en / catalog_items.title_en) для /en/cabinet. null — перевода нет,
// клиент возьмёт локализацию из снимка (например, «Докупка N кредитов»).
async function orderExtras(
  db: Db,
  orderIds: string[],
): Promise<{ items: Map<string, string[]>; itemsEn: Map<string, (string | null)[]>; receipt: Map<string, string> }> {
  const items = new Map<string, string[]>()
  const itemsEn = new Map<string, (string | null)[]>()
  const receipt = new Map<string, string>()
  if (!orderIds.length) return { items, itemsEn, receipt }
  const [{ data: itemRows }, { data: receiptRows }] = await Promise.all([
    db.from('order_items').select('order_id, title, package_id, catalog_item_id').in('order_id', orderIds),
    db.from('billing_documents').select('id, order_id').eq('kind', 'receipt').in('order_id', orderIds),
  ])
  const rows = (itemRows ?? []) as {
    order_id: string
    title: string | null
    package_id: string | null
    catalog_item_id: string | null
  }[]
  const packageIds = Array.from(new Set(rows.map((r) => r.package_id).filter((id): id is string => !!id)))
  const catalogIds = Array.from(new Set(rows.map((r) => r.catalog_item_id).filter((id): id is string => !!id)))
  const { data: pkgRows } = packageIds.length
    ? await db.from('packages').select('id, title_en').in('id', packageIds)
    : { data: [] as { id: string; title_en: string | null }[] }
  const { data: catRows } = catalogIds.length
    ? await db.from('catalog_items').select('id, title_en').in('id', catalogIds)
    : { data: [] as { id: string; title_en: string | null }[] }
  const packageEn = new Map(
    ((pkgRows ?? []) as { id: string; title_en: string | null }[]).map((p) => [p.id, p.title_en]),
  )
  const catalogEn = new Map(
    ((catRows ?? []) as { id: string; title_en: string | null }[]).map((c) => [c.id, c.title_en]),
  )
  for (const r of rows) {
    if (!r.title) continue
    const titleEn = r.package_id
      ? packageEn.get(r.package_id) ?? null
      : r.catalog_item_id
        ? catalogEn.get(r.catalog_item_id) ?? null
        : null
    const arr = items.get(r.order_id) || []
    arr.push(r.title)
    items.set(r.order_id, arr)
    const arrEn = itemsEn.get(r.order_id) || []
    arrEn.push(titleEn)
    itemsEn.set(r.order_id, arrEn)
  }
  for (const r of ((receiptRows ?? []) as { id: string; order_id: string }[])) {
    if (!receipt.has(r.order_id)) receipt.set(r.order_id, r.id)
  }
  return { items, itemsEn, receipt }
}

async function loadProfile(db: Db, userId: string): Promise<CabinetProfile | null> {
  const acc = await loadAccount(db, userId)
  if (!acc) return null
  const client = await loadClient(db, acc.client_id)
  return client ? toProfile(acc, client) : null
}

type ProjectRow = {
  id: string
  title: string | null
  domain: string | null
  platform: string | null
  public_url: string | null
  package_id: string | null
}

type PeriodRow = {
  project_id: string
  package_id: string | null
  period_end: string
  credits_limit: number | null
  credits_used: number | null
}

async function summary(db: Db, profile: CabinetProfile): Promise<CabinetSummary> {
  const clientId = profile.client_id

  const { data: projectsRaw } = await db
    .from('client_projects')
    .select('id, title, domain, platform, public_url, package_id')
    .eq('client_id', clientId)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
  const projects = (projectsRaw ?? []) as ProjectRow[]

  const { data: periodsRaw } = projects.length
    ? await db
        .from('package_periods')
        .select('project_id, package_id, period_end, credits_limit, credits_used')
        .in('project_id', projects.map((p) => p.id))
        .eq('status', 'active')
        .order('period_end', { ascending: false, nullsFirst: false })
    : { data: [] as PeriodRow[] }
  const periods = (periodsRaw ?? []) as PeriodRow[]
  const periodByProject = new Map<string, PeriodRow>()
  for (const p of periods) if (!periodByProject.has(p.project_id)) periodByProject.set(p.project_id, p)

  const packageIds = Array.from(
    new Set([
      ...projects.map((p) => p.package_id).filter(Boolean),
      ...periods.map((p) => p.package_id).filter(Boolean),
    ] as string[]),
  )
  const { data: packagesRaw } = packageIds.length
    ? await db.from('packages').select('id, code, title, title_en').in('id', packageIds)
    : { data: [] as { id: string; code: string; title: string; title_en: string | null }[] }
  const packages = new Map(
    ((packagesRaw ?? []) as { id: string; code: string; title: string; title_en: string | null }[]).map((p) => [p.id, p]),
  )

  const projectItems: CabinetProject[] = projects.map((p) => {
    const period = periodByProject.get(p.id)
    const pkg = packages.get((period?.package_id || p.package_id) || '')
    return {
      id: p.id,
      title: p.title,
      domain: p.domain,
      platform: p.platform,
      public_url: p.public_url,
      package_code: pkg?.code ?? null,
      package_title: pkg?.title ?? null,
      package_title_en: pkg?.title_en ?? null,
      period_end: period?.period_end ?? null,
      credits_left: Math.max(0, Number(period?.credits_limit ?? 0) - Number(period?.credits_used ?? 0)),
    }
  })

  const { data: topupsRaw } = await db
    .from('client_credit_topups')
    .select('credits, credits_used')
    .eq('client_id', clientId)
  const topupLeft = ((topupsRaw ?? []) as { credits: number; credits_used: number }[]).reduce(
    (sum, t) => sum + Math.max(0, Number(t.credits) - Number(t.credits_used)),
    0,
  )
  const periodLimit = periods.reduce((sum, p) => sum + Number(p.credits_limit ?? 0), 0)
  const periodLeft = projectItems.reduce((sum, p) => sum + p.credits_left, 0)
  const nearestEnd = projectItems
    .map((p) => p.period_end)
    .filter((d): d is string => !!d)
    .sort()[0] ?? null

  const { data: tasksRaw } = await db
    .from('support_jobs')
    .select('id, project_id, request_text, status, st_credits, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(5)
  const titleById = new Map(projects.map((p) => [p.id, p.title]))
  const tasks: CabinetTask[] = ((tasksRaw ?? []) as {
    id: string
    project_id: string | null
    request_text: string
    status: string
    st_credits: number | null
    created_at: string
  }[]).map((t) => ({
    id: t.id,
    project_id: t.project_id,
    project_title: t.project_id ? titleById.get(t.project_id) ?? null : null,
    request_text: t.request_text,
    status: t.status,
    st_credits: Number(t.st_credits ?? 0),
    created_at: t.created_at,
  }))

  const { data: ordersRaw } = await db
    .from('orders')
    .select('id, number, kind, status, amount, currency, payer_type, created_at, project_id')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(5)
  const orderRows = (ordersRaw ?? []) as {
    id: string
    number: string
    kind: string
    status: string
    amount: number
    currency: string
    payer_type: string
    created_at: string
    project_id: string | null
  }[]
  const orderIds = orderRows.map((o) => o.id)
  const { data: docCountsRaw } = orderIds.length
    ? await db.from('billing_documents').select('order_id').in('order_id', orderIds)
    : { data: [] as { order_id: string | null }[] }
  const docCounts = new Map<string, number>()
  for (const d of (docCountsRaw ?? []) as { order_id: string | null }[]) {
    if (d.order_id) docCounts.set(d.order_id, (docCounts.get(d.order_id) || 0) + 1)
  }
  const projectTitleById = new Map(projects.map((p) => [p.id, p.title]))
  const payments = await paymentSummaryByOrder(db, orderIds)
  await reconcilePaidOrders(db, orderRows, payments)
  const { items: orderItems, itemsEn: orderItemsEn, receipt: receiptByOrder } = await orderExtras(db, orderIds)
  const orders: CabinetOrder[] = orderRows.map((o) => ({
    id: o.id,
    number: o.number,
    kind: o.kind,
    status: o.status,
    amount: Number(o.amount),
    currency: o.currency,
    payer_type: o.payer_type,
    created_at: o.created_at,
    project_title: o.project_id ? projectTitleById.get(o.project_id) ?? null : null,
    documents_count: docCounts.get(o.id) || 0,
    items: orderItems.get(o.id) ?? [],
    items_en: orderItemsEn.get(o.id) ?? [],
    receipt_id: receiptByOrder.get(o.id) ?? null,
    payment: payments.get(o.id) ?? null,
  }))

  const { data: docsRaw } = await db
    .from('billing_documents')
    .select('id, kind, number, status, amount, currency, issued_at, order_id, file_path, meta')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(5)
  const docs: CabinetDocument[] = ((docsRaw ?? []) as {
    id: string
    kind: CabinetDocument['kind']
    number: string
    status: CabinetDocument['status']
    amount: number
    currency: string
    issued_at: string | null
    order_id: string | null
    file_path: string | null
    meta: Record<string, unknown> | null
  }[]).map((d) => ({
    id: d.id,
    kind: d.kind,
    number: d.number,
    status: d.status,
    amount: Number(d.amount),
    currency: d.currency,
    issued_at: d.issued_at,
    order_id: d.order_id,
    order_number: orderRows.find((o) => o.id === d.order_id)?.number ?? null,
    file_available: d.status !== 'void',
    source: d.meta?.legacy ? 'legacy' : 'document',
  }))

  const { count: cartCount } = await db
    .from('cart_items')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)

  const alerts: string[] = []
  if (!projectItems.some((p) => !!p.period_end)) alerts.push('no_package')
  if (periodLimit > 0 && periodLeft < periodLimit * 0.2) alerts.push('low_credits')
  if (orders.some((o) => o.status === 'pending_payment')) alerts.push('pending_payment')

  return {
    profile,
    projects: projectItems,
    credits: {
      period_left: periodLeft,
      topup_left: topupLeft,
      total_left: periodLeft + topupLeft,
      period_end: nearestEnd,
    },
    tasks_recent: tasks,
    orders_recent: orders,
    documents_recent: docs,
    cart_count: cartCount ?? 0,
    alerts,
  }
}


type CartRow = {
  id: string
  kind: 'package' | 'topup' | 'service'
  package_id: string | null
  catalog_item_id: string | null
  credits: number | null
  /** период пакета в месяцах: 1 — месяц, 12 — год (скидка 20%) */
  months: number
  project_id: string | null
  title: string
  unit_price: number
  currency: string
  quantity: number
}

type CartView = {
  items: (CartRow & { amount: number; project_title: string | null; title_en: string | null })[]
  total: number
  currency: string
}

async function cartView(db: Db, clientId: string): Promise<CartView> {
  const { data } = await db
    .from('cart_items')
    .select('id, kind, package_id, catalog_item_id, credits, months, project_id, title, unit_price, currency, quantity')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
  const rows = (data ?? []) as CartRow[]
  const projectIds = Array.from(new Set(rows.map((r) => r.project_id).filter((id): id is string => !!id)))
  const { data: projects } = projectIds.length
    ? await db.from('client_projects').select('id, title').in('id', projectIds)
    : { data: [] as { id: string; title: string | null }[] }
  const titles = new Map(((projects ?? []) as { id: string; title: string | null }[]).map((p) => [p.id, p.title]))
  // Единый источник: название и кредиты из Каталога (packages / catalog_items), snapshot — fallback.
  const packageIds = Array.from(new Set(rows.map((r) => r.package_id).filter((id): id is string => !!id)))
  const catalogIds = Array.from(new Set(rows.map((r) => r.catalog_item_id).filter((id): id is string => !!id)))
  const [{ data: pkgRows }, { data: catRows }] = await Promise.all([
    packageIds.length ? db.from('packages').select('id, title, title_en, credits').in('id', packageIds) : Promise.resolve({ data: [] }),
    catalogIds.length ? db.from('catalog_items').select('id, title, title_en').in('id', catalogIds) : Promise.resolve({ data: [] }),
  ])
  const pkgMap = new Map<string, { title: string; title_en: string | null; credits: number | null }>(
    ((pkgRows ?? []) as any[]).map((p) => [p.id, p]),
  )
  const catMap = new Map<string, { title: string; title_en: string | null }>(
    ((catRows ?? []) as any[]).map((c) => [c.id, c]),
  )
  const items = rows.map((r) => {
    const pkg = r.package_id ? pkgMap.get(r.package_id) : null
    const cat = r.catalog_item_id ? catMap.get(r.catalog_item_id) : null
    const title = r.kind === 'package' ? (pkg?.title ?? r.title) : r.kind === 'service' ? (cat?.title ?? r.title) : r.title
    const titleEn = r.kind === 'package' ? (pkg?.title_en ?? null) : r.kind === 'service' ? (cat?.title_en ?? null) : null
    const credits = r.kind === 'package' ? (pkg?.credits != null ? Number(pkg.credits) : r.credits) : r.credits
    return {
      ...r,
      title,
      unit_price: Number(r.unit_price),
      amount: Number(r.unit_price) * Number(r.quantity),
      project_title: r.project_id ? titles.get(r.project_id) ?? null : null,
      title_en: titleEn,
      credits,
    }
  })
  return { items, total: items.reduce((s, i) => s + i.amount, 0), currency: items[0]?.currency || 'BYN' }
}


async function syncCartPrices(db: Db, clientId: string): Promise<CartView> {
  const view = await cartView(db, clientId)
  const rate = await topupRate(db)
  const discounts = await loadDiscounts(db)
  const now = Date.now()
  for (const item of view.items) {
    let expected = item.unit_price
    if (item.kind === 'package' && item.package_id) {
      const { data: pkg } = await db.from('packages').select('price').eq('id', item.package_id).maybeSingle()
      const price = Number((pkg as { price?: number | null } | null)?.price)
      if (Number.isFinite(price)) {
        const d = pickDiscount(discounts, { kind: 'package', packageId: item.package_id }, price, item.months, now)
        expected = packageAmount(price, item.months, d)
      }
    } else if (item.kind === 'topup' && item.credits) {
      expected = Math.round(Number(item.credits) * rate * 100) / 100
    } else if (item.kind === 'service' && item.catalog_item_id) {
      const { data: cat } = await db.from('catalog_items').select('price').eq('id', item.catalog_item_id).maybeSingle()
      const price = Number((cat as { price?: number | null } | null)?.price)
      if (Number.isFinite(price)) {
        const d = pickDiscount(discounts, { kind: 'catalog', catalogItemId: item.catalog_item_id }, price, 1, now)
        expected = serviceAmount(price, d)
      }
    }
    if (expected !== item.unit_price) {
      await db.from('cart_items').update({ unit_price: expected }).eq('id', item.id)
    }
  }
  return cartView(db, clientId)
}

/** Цена пакета за период: месяц — как в crm.packages, год — 12 месяцев со скидкой 20%; скидки применяются сверху. */
function packageAmount(monthly: number, months: number, discount: ActiveDiscount | null = null): number {
  return discountedAmount(monthly, months, discount)
}

/** Цена услуги/товара каталога с учётом скидки. */
function serviceAmount(price: number, discount: ActiveDiscount | null = null): number {
  return discountedAmount(price, 1, discount)
}

async function topupRate(db: Db): Promise<number> {
  const { data } = await db.from('app_settings').select('value').eq('key', 'support.topup_rate').maybeSingle()
  const raw = (data as { value?: unknown } | null)?.value
  const n = Number(typeof raw === 'string' ? raw.replace(/"/g, '') : raw)
  return Number.isFinite(n) && n > 0 ? n : 0.3
}

async function clientHasProjects(db: Db, clientId: string): Promise<boolean> {
  const { count } = await db
    .from('client_projects')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)
    .eq('status', 'active')
  return (count ?? 0) > 0
}

async function assertProject(db: Db, clientId: string, projectId: string): Promise<boolean> {
  const { data } = await db
    .from('client_projects')
    .select('id')
    .eq('id', projectId)
    .eq('client_id', clientId)
    .maybeSingle()
  return !!data
}

// ───────── Вход через Telegram (публичные экшены, без JWT) ─────────
type AuthTokenRow = {
  token: string
  status: 'pending' | 'confirmed' | 'used'
  language: 'ru' | 'en'
  tg_user_id: number | null
  tg_username: string | null
  tg_first_name: string | null
  user_id: string | null
  client_id: string | null
  expires_at: string
  confirmed_at: string | null
}

type TelegramClient = { id: string; name: string | null; email: string | null; tg_user_id: number | null }

async function clientHasAccount(db: Db, clientId: string): Promise<boolean> {
  const { data } = await db.from('client_accounts').select('user_id').eq('client_id', clientId).maybeSingle()
  return !!data
}

const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

async function telegramLoginStart(db: Db, req: Request) {
  const body = (await req.json().catch(() => ({}))) as { lang?: string }
  const language = body.lang === 'en' ? 'en' : 'ru'
  const token = randomToken()
  // Чистим старые токены, чтобы таблица не росла.
  await db.from('client_auth_tokens').delete().lt('created_at', new Date(Date.now() - 86_400_000).toISOString())
  const { error } = await db.from('client_auth_tokens').insert({ token, kind: 'telegram_auth', status: 'pending', language })
  if (error) return json({ error: { code: 'token_failed', message: 'Could not start Telegram sign-in' } }, 500)
  return json({
    login_token: token,
    deep_link: 'https://t.me/st96_leads_bot?start=tga_' + token,
    expires_in: 900,
  })
}

async function resolveTelegramClient(db: Db, row: AuthTokenRow): Promise<TelegramClient | null> {
  const tgId = row.tg_user_id
  if (!tgId) return null
  const fields = 'id, name, email, tg_user_id'

  if (row.client_id) {
    const { data } = await db.from('clients').select(fields).eq('id', row.client_id).maybeSingle()
    if (data) return data as TelegramClient
  }

  const { data: byTg } = await db.from('clients').select(fields).eq('tg_user_id', tgId).maybeSingle()
  if (byTg) return byTg as TelegramClient

  if (row.tg_username) {
    const pattern = row.tg_username.replace(/[\\%_]/g, '\\$&')
    const { data: byName } = await db.from('clients').select(fields).ilike('tg_username', pattern).limit(1)
    const candidate = (byName?.[0] as TelegramClient | undefined) ?? null
    // Ник в Telegram — изменяемый и не подтверждённый атрибут: доверяем ему только для карточки,
    // у которой ещё нет кабинета и не задан tg_user_id. Иначе не выдаём чужой аккаунт —
    // безопаснее создать отдельную карточку (как при первом входе).
    if (candidate && candidate.tg_user_id == null && !(await clientHasAccount(db, candidate.id))) return candidate
  }

  const name = row.tg_first_name || (row.tg_username ? '@' + row.tg_username : null) || 'Telegram'
  const { data: created, error } = await db
    .from('clients')
    .insert({
      name,
      tg_user_id: tgId,
      tg_username: row.tg_username,
      source: 'cabinet',
      language: row.language,
      consent_at: new Date().toISOString(),
    })
    .select(fields)
    .single()
  if (!error && created) return created as TelegramClient
  if (error?.code === '23505') {
    const { data: again } = await db.from('clients').select(fields).eq('tg_user_id', tgId).maybeSingle()
    if (again) return again as TelegramClient
  }
  return null
}

// Создаёт (или находит) аккаунт Supabase для Telegram-пользователя и возвращает одноразовый token_hash
// для supabase.auth.verifyOtp({ type: 'magiclink' }). Письмо не отправляется: ссылку мы не используем.
async function telegramSession(
  db: Db,
  row: AuthTokenRow,
): Promise<{ token_hash: string } | { error: string }> {
  const client = await resolveTelegramClient(db, row)
  if (!client) return { error: 'client_failed' }
  const now = new Date().toISOString()
  const fullName = row.tg_first_name || (row.tg_username ? '@' + row.tg_username : null)

  const { data: account } = await db
    .from('client_accounts')
    .select('user_id, email, telegram_user_id')
    .eq('client_id', client.id)
    .maybeSingle()

  const accountRow = account as { user_id?: string; email?: string | null; telegram_user_id?: number | null } | null
  let userId: string | null = accountRow?.user_id ?? null
  let tokenHash: string | null = null

  if (userId) {
    // У клиента уже есть аккаунт (Google/email) — привязываем Telegram к нему и входим в него же.
    // Нельзя войти, если аккаунт уже привязан к другому Telegram.
    const boundTg = accountRow?.telegram_user_id ?? null
    if (boundTg && boundTg !== row.tg_user_id) return { error: 'telegram_mismatch' }
    if (!boundTg && row.tg_user_id) {
      const { data: other } = await db
        .from('client_accounts')
        .select('user_id')
        .eq('telegram_user_id', row.tg_user_id)
        .maybeSingle()
      if (other && (other as { user_id?: string }).user_id !== userId) return { error: 'telegram_taken' }
    }
    const { data: got } = await db.auth.admin.getUserById(userId)
    const email = (got?.user?.email as string | undefined) ?? accountRow?.email ?? null
    if (!email) return { error: 'email_missing' }
    const { data: link, error } = await db.auth.admin.generateLink({ type: 'magiclink', email })
    if (error || !link?.properties?.hashed_token) return { error: 'link_failed' }
    tokenHash = link.properties.hashed_token as string
    const upd = await db
      .from('client_accounts')
      .update({
        telegram_user_id: row.tg_user_id,
        telegram_username: row.tg_username,
        telegram_linked_at: now,
        onboarding_status: 'complete',
        last_login_at: now,
      })
      .eq('user_id', userId)
    if (upd.error) return { error: 'link_failed' }
  } else {
    const email = 'tg' + row.tg_user_id + TELEGRAM_EMAIL_DOMAIN
    const meta = {
      full_name: fullName,
      telegram_username: row.tg_username,
      telegram_user_id: row.tg_user_id,
    }
    const makeLink = () => db.auth.admin.generateLink({ type: 'magiclink', email, options: { data: meta } })
    let { data: link, error } = await makeLink()
    if (error || !link?.properties?.hashed_token || !link?.user?.id) {
      // Страховка для версий GoTrue, где magiclink не создаёт нового пользователя:
      // создаём его явно и повторяем выпуск ссылки.
      const created = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta })
      if (created.error && created.error.code !== 'email_exists') return { error: 'user_failed' }
      const retry = await makeLink()
      link = retry.data
      error = retry.error
    }
    if (error || !link?.properties?.hashed_token || !link?.user?.id) return { error: 'user_failed' }
    userId = link.user.id as string
    tokenHash = link.properties.hashed_token as string
    const ins = await db.from('client_accounts').insert({
      user_id: userId,
      client_id: client.id,
      email: null,
      full_name: fullName,
      telegram_user_id: row.tg_user_id,
      telegram_username: row.tg_username,
      telegram_linked_at: now,
      onboarding_status: 'complete',
      last_login_at: now,
    })
    if (ins.error) return { error: ins.error.code === '23505' ? 'telegram_taken' : 'account_failed' }
  }

  await db
    .from('clients')
    .update({
      tg_user_id: row.tg_user_id,
      tg_username: row.tg_username,
      last_seen_at: now,
      ...(client.name ? {} : { name: fullName }),
    })
    .eq('id', client.id)
  await db.from('client_auth_tokens').update({ user_id: userId, client_id: client.id }).eq('token', row.token)
  return { token_hash: tokenHash }
}

async function telegramLoginStatus(db: Db, req: Request) {
  // Токен передаём в теле POST, чтобы он не попадал в логи и query-строки.
  const body = (await req.json().catch(() => ({}))) as { token?: string }
  const token = String(body.token ?? '').trim()
  if (!/^[a-f0-9]{32,64}$/i.test(token)) {
    return json({ error: { code: 'bad_token', message: 'Invalid sign-in token' } }, 400)
  }

  // Одноразовое погашение: только один запрос может «сжечь» подтверждённый токен.
  // Повторный опрос (в том числе параллельный) сессию уже не получит.
  const { data: burned, error: burnError } = await db
    .from('client_auth_tokens')
    .update({ status: 'used' })
    .eq('token', token)
    .eq('status', 'confirmed')
    .gt('expires_at', new Date().toISOString())
    .select('*')
    .maybeSingle()
  if (burnError) return json({ error: { code: 'lookup_failed', message: 'Could not check sign-in' } }, 500)

  if (burned) {
    const session = await telegramSession(db, burned as AuthTokenRow)
    if ('error' in session) {
      return json({ error: { code: session.error, message: 'Could not sign in with Telegram' } }, 500)
    }
    return json({ status: 'confirmed', token_hash: session.token_hash })
  }

  const { data, error } = await db.from('client_auth_tokens').select('*').eq('token', token).maybeSingle()
  if (error) return json({ error: { code: 'lookup_failed', message: 'Could not check sign-in' } }, 500)
  if (!data) return json({ status: 'not_found' })
  const row = data as AuthTokenRow
  const expired = Date.parse(row.expires_at) <= Date.now()
  if (row.status === 'pending') return json({ status: expired ? 'expired' : 'pending' })
  return json({ status: 'expired' })
}

export default async function handler(req: Request) {
  const url = new URL(req.url)
  const action = url.searchParams.get('action') || 'bootstrap'
  const readActions = new Set([
    'bootstrap',
    'summary',
    'profile',
    'tasks',
    'projects',
    'orders',
    'order',
    'documents',
    'documents_for_agent',
    'document_url',
    'cart',
    'telegram_status',
    'products',
    'product',
    'modules',
    'cabinet_modules',
  ])
  if (readActions.has(action)) {
    if (req.method !== 'GET' && req.method !== 'POST') return json({ error: { code: 'method_not_allowed', message: 'Method not allowed' } }, 405)
  } else if (req.method !== 'POST') {
    return json({ error: { code: 'method_not_allowed', message: 'Method not allowed' } }, 405)
  }

  const db = adminDb()
  if (!db) return json({ error: { code: 'not_configured', message: 'Supabase is not configured' } }, 503)

  try {
    if (action === 'telegram_login_start') return await telegramLoginStart(db, req)
    if (action === 'telegram_login_status') return await telegramLoginStatus(db, req)

    const user = await getUser(req)
    if (!user) return json({ error: { code: 'auth_required', message: 'Sign in required' } }, 401)

    if (action === 'bootstrap') return json(await bootstrap(db, user))

    if (action === 'summary') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json(await summary(db, profile))
    }

    if (action === 'modules' || action === 'cabinet_modules') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json({ modules: await buildModules(db, profile.client_id) })
    }

    if (action === 'profile') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json({ profile })
    }



    if (action === 'tasks') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const projectId = url.searchParams.get('project_id')
      const status = url.searchParams.get('status')
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 20)))
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))
      let q = db
        .from('support_jobs')
        .select('id, project_id, request_text, status, st_credits, created_at, finished_at', { count: 'exact' })
        .eq('client_id', profile.client_id)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)
      if (projectId) q = q.eq('project_id', projectId)
      if (status) q = q.eq('status', status)
      const { data, count } = await q
      const rows = (data ?? []) as { id: string; project_id: string | null; request_text: string; status: string; st_credits: number; created_at: string; finished_at: string | null }[]
      const ids = Array.from(new Set(rows.map((r) => r.project_id).filter((id): id is string => !!id)))
      const { data: projects } = ids.length ? await db.from('client_projects').select('id, title').in('id', ids) : { data: [] as { id: string; title: string | null }[] }
      const titles = new Map(((projects ?? []) as { id: string; title: string | null }[]).map((p) => [p.id, p.title]))
      return json({
        items: rows.map((r) => ({
          ...r,
          st_credits: Number(r.st_credits ?? 0),
          project_title: r.project_id ? titles.get(r.project_id) ?? null : null,
        })),
        total: count ?? rows.length,
      })
    }

    if (action === 'projects') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const { data: rows } = await db
        .from('client_projects')
        .select('id, title, domain, platform, public_url, status, package_id, auto_renew, created_at')
        .eq('client_id', profile.client_id)
        .order('created_at', { ascending: true })
      const projects = (rows ?? []) as { id: string; title: string | null; domain: string | null; platform: string | null; public_url: string | null; status: string; package_id: string | null; auto_renew: boolean; created_at: string }[]
      const projectIds = projects.map((p) => p.id)
      const { data: periods } = projectIds.length
        ? await db.from('package_periods').select('project_id, period_end, credits_limit, credits_used, status, package_id').in('project_id', projectIds).eq('status', 'active').order('period_end', { ascending: false, nullsFirst: false })
        : { data: [] as { project_id: string; period_end: string; credits_limit: number | null; credits_used: number | null; status: string; package_id: string | null }[] }
      const periodRows = (periods ?? []) as { project_id: string; period_end: string; credits_limit: number | null; credits_used: number | null; status: string; package_id: string | null }[]
      const packageIds = Array.from(new Set([...projects.map((p) => p.package_id), ...periodRows.map((p) => p.package_id)].filter((id): id is string => !!id)))
      const { data: pkgs } = packageIds.length ? await db.from('packages').select('id, code, title, title_en').in('id', packageIds) : { data: [] as { id: string; code: string; title: string; title_en: string | null }[] }
      const pkgMap = new Map(((pkgs ?? []) as { id: string; code: string; title: string; title_en: string | null }[]).map((p) => [p.id, p]))
      const periodMap = new Map<string, { project_id: string; period_end: string; credits_limit: number | null; credits_used: number | null; status: string; package_id: string | null }>()
      for (const p of periodRows) if (!periodMap.has(p.project_id)) periodMap.set(p.project_id, p)
      return json({
        items: projects.map((p) => {
          const period = periodMap.get(p.id)
          const pkg = pkgMap.get(period?.package_id || p.package_id || '')
          return {
            ...p,
            package_code: pkg?.code ?? null,
            package_title: pkg?.title ?? null,
            package_title_en: pkg?.title_en ?? null,
            period_end: period?.period_end ?? null,
            credits_left: Math.max(0, Number(period?.credits_limit ?? 0) - Number(period?.credits_used ?? 0)),
            credits_limit: Number(period?.credits_limit ?? 0),
          }
        }),
      })
    }

    if (action === 'orders') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const status = url.searchParams.get('status')
      let q = db
        .from('orders')
        .select('id, number, kind, status, amount, currency, payer_type, created_at, expires_at, project_id')
        .eq('client_id', profile.client_id)
        .order('created_at', { ascending: false })
      if (status) q = q.eq('status', status)
      const { data } = await q
      const rows = (data ?? []) as { id: string; number: string; kind: string; status: string; amount: number; currency: string; payer_type: string; created_at: string; expires_at: string; project_id: string | null }[]
      const ids = rows.map((o) => o.id)
      const pays = await paymentSummaryByOrder(db, ids)
      await reconcilePaidOrders(db, rows, pays)
      const { items: orderItems, itemsEn: orderItemsEn, receipt: receiptByOrder } = await orderExtras(db, ids)
      const { data: docs } = ids.length ? await db.from('billing_documents').select('order_id').in('order_id', ids) : { data: [] as { order_id: string | null }[] }
      const counts = new Map<string, number>()
      for (const d of (docs ?? []) as { order_id: string | null }[]) if (d.order_id) counts.set(d.order_id, (counts.get(d.order_id) || 0) + 1)
      const projectIds = Array.from(new Set(rows.map((o) => o.project_id).filter((id): id is string => !!id)))
      const { data: projects } = projectIds.length ? await db.from('client_projects').select('id, title').in('id', projectIds) : { data: [] as { id: string; title: string | null }[] }
      const titles = new Map(((projects ?? []) as { id: string; title: string | null }[]).map((p) => [p.id, p.title]))
      return json({
        items: rows.map((o) => ({
          ...o,
          amount: Number(o.amount),
          project_title: o.project_id ? titles.get(o.project_id) ?? null : null,
          documents_count: counts.get(o.id) || 0,
          items: orderItems.get(o.id) ?? [],
          items_en: orderItemsEn.get(o.id) ?? [],
          receipt_id: receiptByOrder.get(o.id) ?? null,
          payment: pays.get(o.id) ?? null,
        })),
      })
    }

    if (action === 'order') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const id = url.searchParams.get('id') || ''
      const { data: order } = await db
        .from('orders')
        .select('id, number, kind, status, amount, currency, payer_type, buyer, created_at, expires_at, paid_at, project_id')
        .eq('id', id)
        .eq('client_id', profile.client_id)
        .maybeSingle()
      if (!order) return json({ error: { code: 'not_found', message: 'Order not found' } }, 404)
      const { data: items } = await db.from('order_items').select('id, kind, title, unit_price, quantity, amount, credits').eq('order_id', id)
      const { data: documents } = await db.from('billing_documents').select('id, kind, number, status, amount, currency, issued_at').eq('order_id', id)
      const { data: payments } = await db.from('payments').select('id, status, amount_minor, currency, provider, paid_at, created_at, md_order_id, bank_status, error_code, error_message').eq('order_id', id).order('created_at', { ascending: false })
      return json({ order, items: items ?? [], documents: documents ?? [], payments: payments ?? [] })
    }

    if (action === 'documents') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const kind = url.searchParams.get('kind')
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)))
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))
      let q = db
        .from('billing_documents')
        .select('id, kind, number, status, amount, currency, issued_at, order_id, file_path, meta, created_at', { count: 'exact' })
        .eq('client_id', profile.client_id)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)
      if (kind) q = q.eq('kind', kind)
      const { data, count } = await q
      const rows = (data ?? []) as { id: string; kind: 'invoice' | 'act' | 'receipt'; number: string; status: 'draft' | 'issued' | 'void'; amount: number; currency: string; issued_at: string | null; order_id: string | null; file_path: string | null; meta: Record<string, unknown> | null; created_at: string }[]
      const orderIds = Array.from(new Set(rows.map((d) => d.order_id).filter((id): id is string => !!id)))
      const { data: orders } = orderIds.length ? await db.from('orders').select('id, number').in('id', orderIds) : { data: [] as { id: string; number: string }[] }
      const orderNumbers = new Map(((orders ?? []) as { id: string; number: string }[]).map((o) => [o.id, o.number]))
      return json({
        items: rows.map((d) => ({
          id: d.id,
          kind: d.kind,
          number: d.number,
          status: d.status,
          amount: Number(d.amount),
          currency: d.currency,
          issued_at: d.issued_at,
          order_id: d.order_id,
          order_number: d.order_id ? orderNumbers.get(d.order_id) ?? null : null,
          file_available: d.status !== 'void',
          source: d.meta?.legacy ? 'legacy' : 'document',
        })),
        total: count ?? rows.length,
      })
    }

    // Документы для AI-агента: те же данные, что в PDF, но текстом (без файлов и id-ов storage).
    if (action === 'documents_for_agent') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const { data } = await db
        .from('billing_documents')
        .select('id, kind, number, status, amount, currency, issued_at, order_id, meta')
        .eq('client_id', profile.client_id)
        // только реально выставленные: черновик и аннулированный клиенту как документ не показываем
        .eq('status', 'issued')
        .order('created_at', { ascending: false })
        .limit(60)
      const rows = (data ?? []) as {
        id: string
        kind: DocKind
        number: string
        status: string
        amount: number
        currency: string
        issued_at: string | null
        order_id: string | null
        meta: Record<string, unknown> | null
      }[]
      const orderIds = Array.from(new Set(rows.map((d) => d.order_id).filter((id): id is string => !!id)))
      const empty = { data: [] as unknown[] }
      const [ordersRes, itemsRes] = orderIds.length
        ? await Promise.all([
            db.from('orders').select('id, number, expires_at').in('id', orderIds),
            db.from('order_items').select('order_id, title, quantity, amount').in('order_id', orderIds),
          ])
        : [empty, empty]
      const orders = new Map(
        ((ordersRes.data ?? []) as { id: string; number: string; expires_at: string | null }[]).map((o) => [o.id, o]),
      )
      const items = new Map<string, { title: string; quantity: number; amount: number }[]>()
      for (const i of (itemsRes.data ?? []) as { order_id: string; title: string; quantity: number; amount: number }[]) {
        const list = items.get(i.order_id) ?? []
        list.push({ title: String(i.title || '').slice(0, 120), quantity: Number(i.quantity) || 1, amount: Number(i.amount) || 0 })
        items.set(i.order_id, list)
      }
      const mapped = rows.map((d) => {
        const order = d.order_id ? orders.get(d.order_id) : undefined
        const facts: DocFacts = {
          id: d.id,
          kind: d.kind,
          number: d.number,
          status: d.status,
          amount: Number(d.amount),
          currency: d.currency || 'BYN',
          issued_at: d.issued_at,
          order_number: order?.number ?? null,
          expires_at: order?.expires_at ?? null,
          items: d.order_id ? items.get(d.order_id) ?? [] : [],
          legacy: !!d.meta?.legacy,
        }
        return { ...facts, text: renderDocumentText(facts) }
      })
      return json({ items: mapped, total: mapped.length })
    }

    if (action === 'document_url') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const id = url.searchParams.get('id') || ''
      const { data: doc } = await db
        .from('billing_documents')
        .select('id, file_path, meta')
        .eq('id', id)
        .eq('client_id', profile.client_id)
        .maybeSingle()
      if (!doc) return json({ error: { code: 'not_found', message: 'Document not found' } }, 404)
      const d = doc as { file_path: string | null; meta: Record<string, unknown> | null }
      if (d.file_path) {
        const { data: signed, error } = await db.storage.from('documents').createSignedUrl(d.file_path, 60)
        if (error || !signed) return json({ error: { code: 'storage_failed', message: 'Could not sign document' } }, 500)
        return json({ url: signed.signedUrl, expires_in: 60 })
      }
      const legacy = typeof d.meta?.legacy_url === 'string' ? d.meta.legacy_url : null
      if (legacy) return json({ url: legacy, expires_in: 0 })
      return json({ error: { code: 'file_pending', message: 'Document file is not ready yet' } }, 409)
    }

    if (action === 'cart') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json(await syncCartPrices(db, profile.client_id))
    }

    if (action === 'cart_add' || action === 'cart_update' || action === 'cart_remove') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const clientId = profile.client_id

      if (action === 'cart_remove') {
        const id = typeof body.id === 'string' ? body.id : ''
        if (!id) return json({ error: { code: 'bad_request', message: 'id is required' } }, 400)
        await db.from('cart_items').delete().eq('id', id).eq('client_id', clientId)
        return json(await cartView(db, clientId))
      }

      if (action === 'cart_update') {
        const id = typeof body.id === 'string' ? body.id : ''
        const quantity = Number(body.quantity)
        if (!id || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
          return json({ error: { code: 'bad_request', message: 'id and quantity 1..10 are required' } }, 400)
        }
        const { data: item } = await db
          .from('cart_items')
          .select('id, kind')
          .eq('id', id)
          .eq('client_id', clientId)
          .maybeSingle()
        if (!item) return json({ error: { code: 'not_found', message: 'Cart item not found' } }, 404)
        const next = (item as { kind: string }).kind === 'package' ? 1 : quantity
        await db.from('cart_items').update({ quantity: next }).eq('id', id).eq('client_id', clientId)
        return json(await cartView(db, clientId))
      }

      // cart_add
      const kind = body.kind === 'topup' ? 'topup' : body.kind === 'package' ? 'package' : body.kind === 'service' ? 'service' : null
      if (!kind) return json({ error: { code: 'bad_request', message: 'kind must be package, topup or service' } }, 400)
      const projectId = typeof body.project_id === 'string' && body.project_id ? body.project_id : null
      if (projectId && !(await assertProject(db, clientId, projectId))) {
        return json({ error: { code: 'project_forbidden', message: 'Project does not belong to the client' } }, 403)
      }

      if (kind === 'package') {
        const code = typeof body.package_code === 'string' ? body.package_code : ''
        const { data: pkg } = await db
          .from('packages')
          .select('id, code, title, credits, price, currency, is_active')
          .eq('code', code)
          .maybeSingle()
        const p = pkg as { id: string; title: string; price: number | null; currency: string; is_active: boolean } | null
        if (!p || !p.is_active) return json({ error: { code: 'not_found', message: 'Package not found' } }, 404)
        if (p.price == null) return json({ error: { code: 'price_missing', message: 'Package has no price' } }, 409)
        if ((await clientHasProjects(db, clientId)) && !projectId) {
          return json({ error: { code: 'project_required', message: 'Choose a project for the package' } }, 409)
        }
        const months = Number(body.months) === 12 ? 12 : 1
        // Несколько пакетов допустимы (разные проекты). Дедуп по (package_id, project_id, months).
        const pkgBase = db.from('cart_items').select('id')
          .eq('client_id', clientId).eq('kind', 'package')
          .eq('package_id', p.id).eq('months', months)
        const { data: existingPkg } = projectId
          ? await pkgBase.eq('project_id', projectId).maybeSingle()
          : await pkgBase.is('project_id', null).maybeSingle()
        const pkgTitle = months === 12 ? p.title + ' · год' : p.title
        const basePrice = Number(p.price)
        const pkgDiscount = pickDiscount(await loadDiscounts(db), { kind: 'package', packageId: p.id }, basePrice, months, Date.now())
        const pkgPrice = packageAmount(basePrice, months, pkgDiscount)
        if (existingPkg) {
          await db.from('cart_items').update({ title: pkgTitle, unit_price: pkgPrice }).eq('id', (existingPkg as { id: string }).id)
          return json(await cartView(db, clientId))
        }
        const { error } = await db.from('cart_items').insert({
          client_id: clientId,
          kind: 'package',
          package_id: p.id,
          project_id: projectId,
          title: pkgTitle,
          unit_price: pkgPrice,
          currency: p.currency || 'BYN',
          quantity: 1,
          months,
        })
        if (error) return json({ error: { code: 'cart_failed', message: 'Could not add package' } }, 500)
        return json(await cartView(db, clientId))
      }

      if (kind === 'service') {
        const slug = typeof body.slug === 'string' ? body.slug.trim().slice(0, 100) : ''
        const fallbackTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : ''
        let title = fallbackTitle
        let price = 0
        let catalogItemId: string | null = null
        if (slug) {
          const { data: cat } = await db
            .from('catalog_items')
            .select('id, title, price, currency')
            .eq('slug', slug)
            .eq('active', true)
            .maybeSingle()
          if (cat) {
            const c = cat as { id: string; title: string | null; price: number | null; currency: string | null }
            catalogItemId = c.id
            title = c.title || fallbackTitle
            price = c.price == null ? 0 : Number(c.price)
            const catDiscount = pickDiscount(await loadDiscounts(db), { kind: 'catalog', catalogItemId: c.id }, price, 1, Date.now())
            price = serviceAmount(price, catDiscount)
          }
        }
        if (!title) return json({ error: { code: 'bad_request', message: 'slug or title is required' } }, 400)
        // Услуги можно покупать несколько раз под разные проекты. Дедуп по (catalog_item_id|title, project_id).
        const svcBase = db.from('cart_items').select('id')
          .eq('client_id', clientId).eq('kind', 'service')
        const svcQ = catalogItemId
          ? svcBase.eq('catalog_item_id', catalogItemId)
          : svcBase.eq('title', title).is('catalog_item_id', null)
        const { data: existingSvc } = projectId
          ? await svcQ.eq('project_id', projectId).maybeSingle()
          : await svcQ.is('project_id', null).maybeSingle()
        if (existingSvc) {
          await db.from('cart_items').update({ title, unit_price: price }).eq('id', (existingSvc as { id: string }).id)
          return json(await cartView(db, clientId))
        }
        const { error } = await db.from('cart_items').insert({
          client_id: clientId,
          kind: 'service',
          catalog_item_id: catalogItemId,
          project_id: projectId,
          title,
          unit_price: price,
          currency: 'BYN',
          quantity: 1,
        })
        if (error) return json({ error: { code: 'cart_failed', message: 'Could not add service' } }, 500)
        return json(await cartView(db, clientId))
      }

      const creditsCount = Number(body.credits)
      if (!Number.isInteger(creditsCount) || creditsCount < 100 || creditsCount > 10000) {
        return json({ error: { code: 'bad_request', message: 'credits must be an integer between 100 and 10000' } }, 400)
      }
      const rate = await topupRate(db)
      // Дедуп по (credits, project_id): повторное добавление увеличивает количество.
      const tlBase = db.from('cart_items').select('id, quantity')
        .eq('client_id', clientId).eq('kind', 'topup').eq('credits', creditsCount)
      const { data: existingTl } = projectId
        ? await tlBase.eq('project_id', projectId).maybeSingle()
        : await tlBase.is('project_id', null).maybeSingle()
      if (existingTl) {
        const qty = Math.min(10, Number((existingTl as { quantity: number }).quantity || 1) + 1)
        await db.from('cart_items').update({ quantity: qty }).eq('id', (existingTl as { id: string }).id)
        return json(await cartView(db, clientId))
      }
      const { error } = await db.from('cart_items').insert({
        client_id: clientId,
        kind: 'topup',
        credits: creditsCount,
        project_id: projectId,
        title: 'Докупка ' + creditsCount + ' кредитов',
        unit_price: Math.round(creditsCount * rate * 100) / 100,
        currency: 'BYN',
        quantity: 1,
      })
      if (error) return json({ error: { code: 'cart_failed', message: 'Could not add credits' } }, 500)
      return json(await cartView(db, clientId))
    }


    if (action === 'checkout') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const rawKey = typeof body.idempotency_key === 'string' ? body.idempotency_key.trim().slice(0, 100) : ''
      // Повтор после успешного заказа: корзина уже пуста, поэтому ключ проверяем до всех проверок корзины.
      if (rawKey) {
        const { data: existingOrder } = await db
          .from('orders')
          .select('id, number, amount, currency, status, expires_at, created_at')
          .eq('client_id', profile.client_id)
          .eq('idempotency_key', rawKey)
          .maybeSingle()
        if (existingOrder) return json({ order: existingOrder, idempotent: true })
      }
      const payerType = body.payer_type === 'legal' ? 'legal' : body.payer_type === 'individual' ? 'individual' : null
      if (!payerType) return json({ error: { code: 'bad_request', message: 'payer_type must be individual or legal' } }, 400)
      const cart = await cartView(db, profile.client_id)
      if (!cart.items.length) return json({ error: { code: 'cart_empty', message: 'Cart is empty' } }, 409)
      if (cart.items.length > 10) {
        return json({ error: { code: 'too_many_items', message: 'A document supports at most 10 order items' } }, 409)
      }

      const packageItem = cart.items.find((i) => i.kind === 'package')
      const topupItems = cart.items.filter((i) => i.kind === 'topup')
      const serviceItems = cart.items.filter((i) => i.kind === 'service')
      const projectId = packageItem?.project_id || (typeof body.project_id === 'string' ? body.project_id : null)

      if (projectId && !(await assertProject(db, profile.client_id, projectId))) {
        return json({ error: { code: 'project_forbidden', message: 'Project does not belong to the client' } }, 403)
      }
      if (packageItem && !projectId && (await clientHasProjects(db, profile.client_id))) {
        return json({ error: { code: 'project_required', message: 'Choose a project for the package' } }, 409)
      }
      // Заказ может содержать несколько проектов. orders.project_id заполняем,
      // только если все позиции относятся к одному проекту (для совместимости).
      const projectIds = Array.from(new Set(cart.items.map((i) => i.project_id).filter((id): id is string => !!id)))
      const orderProjectId = projectIds.length === 1 ? projectIds[0] : null

      // Пересчёт по актуальным ценам: старые цены в корзине не оплачиваем.
      const priceChanges: { title: string; old_price: number; new_price: number }[] = []
      const discounts = await loadDiscounts(db)
      const nowMs = Date.now()
      for (const item of cart.items) {
        let expected = item.unit_price
        if (item.kind === 'package' && item.package_id) {
          const { data: pkg } = await db.from('packages').select('price').eq('id', item.package_id).maybeSingle()
          const price = Number((pkg as { price?: number | null } | null)?.price)
          if (Number.isFinite(price)) {
            const d = pickDiscount(discounts, { kind: 'package', packageId: item.package_id }, price, item.months, nowMs)
            const next = packageAmount(price, item.months, d)
            if (next !== item.unit_price) expected = next
          }
        } else if (item.kind === 'topup' && item.credits) {
          expected = Math.round(Number(item.credits) * (await topupRate(db)) * 100) / 100
        } else if (item.kind === 'service' && item.catalog_item_id) {
          const { data: cat } = await db.from('catalog_items').select('price').eq('id', item.catalog_item_id).maybeSingle()
          const price = Number((cat as { price?: number | null } | null)?.price)
          if (Number.isFinite(price)) {
            const d = pickDiscount(discounts, { kind: 'catalog', catalogItemId: item.catalog_item_id }, price, 1, nowMs)
            expected = serviceAmount(price, d)
          }
        }
        if (expected !== item.unit_price) {
          priceChanges.push({ title: item.title, old_price: item.unit_price, new_price: expected })
        }
      }
      if (priceChanges.length) {
        return json({ error: { code: 'price_changed', message: 'Prices changed, refresh the cart', items: priceChanges } }, 409)
      }

      const total = cart.items.reduce((s, i) => s + Number(i.unit_price) * Number(i.quantity), 0)

      const buyer = (typeof body.buyer === 'object' && body.buyer ? body.buyer : {}) as Record<string, unknown>
      const maxLen = (v: unknown, n: number) => typeof v === 'string' ? v.trim().slice(0, n) : ''
      if (payerType === 'legal') {
        const { data: clientRaw } = await db
          .from('clients')
          .select('legal_name, unp, legal_address, bank_details, iban, bic, bank_name, contact_position, contact_name')
          .eq('id', profile.client_id)
          .maybeSingle()
        const c = (clientRaw || {}) as Record<string, unknown>
        const legalName = maxLen(buyer.legal_name || c.legal_name, 200)
        const unp = maxLen(buyer.unp || c.unp, 9)
        const address = maxLen(buyer.legal_address || c.legal_address, 500)
        // Структурированные банковские реквизиты (для счёта/акта) + свободный текст как fallback.
        const iban = maxLen(buyer.iban || c.iban, 34).replace(/\s+/g, '').toUpperCase()
        const bic = maxLen(buyer.bic || c.bic, 11).replace(/\s+/g, '').toUpperCase()
        const bankName = maxLen(buyer.bank_name || c.bank_name, 200)
        const bank = maxLen(buyer.bank_details || c.bank_details, 500)
        const contactPosition = maxLen(buyer.contact_position || c.contact_position, 120)
        const contactName = maxLen(buyer.contact_name || c.contact_name, 120)
        const hasStructured = /^BY[0-9A-Z]{2}[0-9A-Z]{4}[0-9A-Z]{4}[0-9A-Z]{4}[0-9A-Z]{4}[0-9A-Z]{4}[0-9A-Z]{4}[0-9A-Z]{4}$/.test(iban)
          && /^[A-Z0-9]{8,11}$/.test(bic) && !!bankName
        if (!legalName || !/^\d{9}$/.test(unp) || !address || (!bank && !hasStructured) || !contactPosition || !contactName) {
          return json({ error: { code: 'legal_requisites_required', message: 'Fill legal name, UNP, address, bank details and the responsible person (position, full name)' } }, 422)
        }
        buyer.legal_name = legalName
        buyer.unp = unp
        buyer.legal_address = address
        buyer.bank_details = bank || [bankName, bic, iban].filter(Boolean).join(', ')
        if (iban) buyer.iban = iban
        if (bic) buyer.bic = bic
        if (bankName) buyer.bank_name = bankName
        buyer.contact_position = contactPosition
        buyer.contact_name = contactName
        const legalPatch: Record<string, unknown> = {
          client_kind: 'legal',
          legal_name: legalName,
          unp,
          legal_address: address,
          bank_details: buyer.bank_details,
        }
        if (iban) legalPatch.iban = iban
        if (bic) legalPatch.bic = bic
        if (bankName) legalPatch.bank_name = bankName
        legalPatch.contact_position = contactPosition
        legalPatch.contact_name = contactName
        const legalRes = await db.from('clients').update(legalPatch).eq('id', profile.client_id)
        if (legalRes.error) return json({ error: { code: 'profile_save_failed', message: 'Could not save legal requisites' } }, 500)
      }

      const kind = packageItem && (topupItems.length || serviceItems.length) ? 'mixed' : packageItem ? 'package' : topupItems.length && serviceItems.length ? 'mixed' : topupItems.length ? 'topup' : 'service'
      const idempotencyKey = rawKey || crypto.randomUUID()
      const { data: deadlineRaw } = await db.from('app_settings').select('value').eq('key', 'support.payment_deadline_days').maybeSingle()
      const deadlineValue = Number(String((deadlineRaw as { value?: unknown } | null)?.value || '5').replace(/"/g, ''))
      const deadlineDays = Number.isFinite(deadlineValue) ? Math.min(30, Math.max(1, deadlineValue)) : 5
      const expiresAt = new Date(Date.now() + deadlineDays * 24 * 3600 * 1000).toISOString()

      const { data: created, error: orderError } = await db
        .from('orders')
        .insert({
          client_id: profile.client_id,
          project_id: orderProjectId,
          kind,
          payer_type: payerType,
          offer_version: OFFER_VERSION,
          status: 'pending_payment',
          amount: total,
          currency: cart.currency,
          buyer,
          meta: {
            source: 'cabinet',
            cart: cart.items.map((i) => ({
              kind: i.kind,
              title: i.title,
              amount: i.amount,
              credits: i.credits,
              package_id: i.package_id,
              project_id: i.project_id,
              months: i.months,
            })),
          },
          idempotency_key: idempotencyKey,
          expires_at: expiresAt,
        })
        .select('id, number, amount, currency, status, expires_at, created_at')
        .single()

      if (orderError) {
        if (orderError.code === '23505') {
          const { data: existing } = await db
            .from('orders')
            .select('id, number, amount, currency, status, expires_at, created_at')
            .eq('client_id', profile.client_id)
            .eq('idempotency_key', idempotencyKey)
            .maybeSingle()
          if (existing) return json({ order: existing, idempotent: true })
        }
        return json({ error: { code: 'order_exists', message: 'There is already an open order for this project' } }, 409)
      }

      const order = created as { id: string; number: string; amount: number; currency: string; status: string; expires_at: string; created_at: string }

      // Аудит акцепта оферты: фиксируем версию, которую клиент принял при оформлении заказа.
      // Оплата фиксируется отдельно триггером orders_log_offer_acceptance (source='payment').
      try {
        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 80) || null
        const ua = req.headers.get('user-agent')?.slice(0, 300) || null
        await db.from('offer_acceptances').insert({
          client_id: profile.client_id,
          order_id: order.id,
          offer_version: OFFER_VERSION,
          payer_type: payerType,
          source: 'checkout',
          ip,
          user_agent: ua,
        })
      } catch {
        // аудит не должен блокировать оформление
      }
      let invoiceId: string | null = null
      let leadId: string | null = null
      let emailId: string | null = null
      let oldAutoRenew: boolean | null = null
      if (orderProjectId) {
        const { data: pr } = await db.from('client_projects').select('auto_renew').eq('id', orderProjectId).eq('client_id', profile.client_id).maybeSingle()
        oldAutoRenew = (pr as { auto_renew?: boolean } | null)?.auto_renew ?? null
      }

      // Компенсация: Supabase Edge не даёт транзакцию через REST, поэтому каждый шаг проверяем и откатываем заказ.
      const rollback = async () => {
        await db.from('billing_documents').delete().eq('order_id', order.id)
        if (emailId) await db.from('email_outbox').delete().eq('id', emailId)
        if (leadId) await db.from('leads').delete().eq('id', leadId)
        if (invoiceId) await db.from('invoices').delete().eq('id', invoiceId)
        await db.from('orders').delete().eq('id', order.id)
        if (orderProjectId && oldAutoRenew !== null) {
          await db.from('client_projects').update({ auto_renew: oldAutoRenew }).eq('id', orderProjectId).eq('client_id', profile.client_id)
        }
      }

      try {
        const itemsRes = await db.from('order_items').insert(
          cart.items.map((i) => ({
            order_id: order.id,
            kind: i.kind,
            package_id: i.package_id,
            catalog_item_id: i.catalog_item_id,
            credits: i.credits,
            months: i.months,
            title: i.title,
            unit_price: i.unit_price,
            quantity: i.quantity,
            amount: i.amount,
            project_id: i.project_id,
            meta: { project_id: i.project_id, months: i.months },
          })),
        )
        if (itemsRes.error) throw new Error('items_failed')

        const invoiceKind = packageItem ? 'period' : 'feature'
        const { data: invoiceRaw, error: invoiceError } = await db
          .from('invoices')
          .insert({
            client_id: profile.client_id,
            project_id: orderProjectId,
            kind: invoiceKind,
            amount: order.amount,
            currency: order.currency,
            status: 'sent',
            link_or_file: 'cabinet:' + order.number,
          })
          .select('id')
          .single()
        if (invoiceError || !invoiceRaw) throw new Error('invoice_failed')
        invoiceId = (invoiceRaw as { id: string }).id
        const invoice = { id: invoiceId }

        const isLegal = payerType === 'legal'
        const prefix = isLegal ? 'СЧ' : 'ЧЕК'
        const { data: numberRaw } = await db.rpc('next_document_number', { p_prefix: prefix })
        const number = typeof numberRaw === 'string' ? numberRaw : prefix + '-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-6)
        const docRes = await db.from('billing_documents').insert({
          client_id: profile.client_id,
          order_id: order.id,
          invoice_id: invoice.id,
          kind: isLegal ? 'invoice' : 'receipt',
          number,
          amount: order.amount,
          currency: order.currency,
          status: 'draft',
          meta: { payer_type: payerType, generated: 'auto' },
        })
        if (docRes.error) throw new Error('document_failed')

        const invOrderRes = await db.from('orders').update({ invoice_id: invoice.id }).eq('id', order.id)
        if (invOrderRes.error) throw new Error('invoice_link_failed')

        // Покупка из кабинета — заявка в CRM (source='cabinet').
        const leadRes = await db
          .from('leads')
          .insert({
            client_id: profile.client_id,
            source: 'cabinet',
            title: kind === 'service' ? 'Заказ услуги' : kind === 'mixed' && serviceItems.length ? 'Заказ услуг и кредитов' : kind === 'package' ? 'Покупка пакета' : kind === 'topup' ? 'Докупка кредитов' : 'Покупка пакета и кредитов',
            status: 'new',
            name: profile.name,
            phone: profile.phone,
            email: profile.email,
            company: profile.company,
            client_kind: payerType,
            comment: 'Заказ ' + order.number + ' на ' + order.amount + ' ' + order.currency + (cart.items.length ? ' · ' + cart.items.map((i) => i.title).join(', ') : ''),
            raw_text: 'cabinet: ' + order.number,
          })
          .select('id')
          .single()
        if (leadRes.error) throw new Error('lead_failed')
        leadId = (leadRes.data as { id: string }).id
        const leadOrderRes = await db.from('orders').update({ lead_id: leadId }).eq('id', order.id)
        if (leadOrderRes.error) throw new Error('lead_link_failed')

        // Единый источник: наименование из Каталога/пакета, цена и кредиты — не snapshot.
        const orderLines = await resolveOrderLines(db, order.id)
        const fmtNum = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
        const lineText = (l: (typeof orderLines)[number]) =>
          lineDisplayTitle(l) + ' — ' + fmtNum(l.amount) + ' ' + order.currency + (l.credits ? ' · ' + fmtNum(l.credits) + ' кредитов' : '')
        const itemsText = orderLines.map(lineText).join('\n')
        const itemsHtml = orderLines.map(lineText).map((s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>')
        const emailRes = await db.from('email_outbox').insert({
          client_id: profile.client_id,
          to_email: profile.email,
          template: 'order_created',
          status: profile.email ? 'queued' : 'skipped',
          payload: { order_id: order.id, order_number: order.number, amount: order.amount, currency: order.currency, items_text: itemsText, items_html: itemsHtml },
        }).select('id').single()
        if (emailRes.error || !emailRes.data) throw new Error('email_failed')
        emailId = (emailRes.data as { id: string }).id

        if (typeof body.auto_renew === 'boolean' && orderProjectId) {
          const renewRes = await db
            .from('client_projects')
            .update({ auto_renew: body.auto_renew, auto_renew_changed_at: new Date().toISOString() })
            .eq('id', orderProjectId)
            .eq('client_id', profile.client_id)
          if (renewRes.error) throw new Error('auto_renew_failed')
        }

        const cartRes = await db.from('cart_items').delete().eq('client_id', profile.client_id)
        if (cartRes.error) throw new Error('cart_clear_failed')
      } catch {
        await rollback()
        return json({ error: { code: 'order_failed', message: 'Could not complete order, try again' } }, 500)
      }

      // Уведомляем администраторов о новой заявке (email со ссылкой и деталями) — только после
      // успешного оформления: при откате заказа письмо админам не должно попадать в очередь.
      await notifyOrderCreated(db, order.id)

      return json({ order })
    }


    if (action === 'project_auto_renew') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const projectId = typeof body.project_id === 'string' ? body.project_id : ''
      if (!projectId || typeof body.enabled !== 'boolean') {
        return json({ error: { code: 'bad_request', message: 'project_id and enabled are required' } }, 400)
      }
      if (!(await assertProject(db, profile.client_id, projectId))) {
        return json({ error: { code: 'project_forbidden', message: 'Project does not belong to the client' } }, 403)
      }
      if (!body.enabled) {
        const { data: open } = await db
          .from('orders')
          .select('id')
          .eq('project_id', projectId)
          .eq('client_id', profile.client_id)
          .eq('kind', 'renewal')
          .in('status', ['pending_payment', 'paid'])
          .maybeSingle()
        if (open) {
          const orderId = (open as { id: string }).id
          await db.from('orders').update({ status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', orderId)
          await db.from('billing_documents').update({ status: 'void' }).eq('order_id', orderId)
          const { data: inv } = await db.from('orders').select('invoice_id').eq('id', orderId).maybeSingle()
          const invoiceId = (inv as { invoice_id: string | null } | null)?.invoice_id
          if (invoiceId) await db.from('invoices').update({ status: 'cancelled' }).eq('id', invoiceId)
          await db.from('email_outbox').delete().eq('template', 'renewal_soon').contains('payload', { order_id: orderId })
          await db.from('telegram_outbox').delete().eq('template', 'renewal_soon').contains('payload', { order_id: orderId })
        }
      }
      await db
        .from('client_projects')
        .update({ auto_renew: body.enabled, auto_renew_changed_at: new Date().toISOString() })
        .eq('id', projectId)
        .eq('client_id', profile.client_id)
      return json({ project_id: projectId, auto_renew: body.enabled })
    }

    if (action === 'project_rename') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const projectId = typeof body.project_id === 'string' ? body.project_id : ''
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
      if (!projectId || !title) {
        return json({ error: { code: 'bad_request', message: 'project_id and title are required' } }, 400)
      }
      if (!(await assertProject(db, profile.client_id, projectId))) {
        return json({ error: { code: 'project_forbidden', message: 'Project does not belong to the client' } }, 403)
      }
      const { data, error } = await db
        .from('client_projects')
        .update({ title })
        .eq('id', projectId)
        .eq('client_id', profile.client_id)
        .select('id, title')
        .maybeSingle()
      if (error) return json({ error: { code: 'rename_failed', message: 'Could not rename project' } }, 500)
      return json({ project: data })
    }

    if (action === 'project_add') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const packageId = typeof body.package_id === 'string' && body.package_id ? body.package_id : null
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
      if (packageId) {
        const { data: pkg } = await db.from('packages').select('id').eq('id', packageId).maybeSingle()
        if (!pkg) return json({ error: { code: 'not_found', message: 'Package not found' } }, 404)
      }
      const { data, error } = await db
        .from('client_projects')
        .insert({ client_id: profile.client_id, title: title || 'Проект', package_id: packageId, status: 'active' })
        .select('id, title, package_id, status, auto_renew')
        .single()
      if (error) return json({ error: { code: 'project_add_failed', message: 'Could not add project' } }, 500)
      return json({ project: data })
    }

    if (action === 'project_settings' || action === 'project_settings_update') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const projectId = typeof body.project_id === 'string' ? body.project_id : ''
      const patch = body.settings
      if (!projectId || typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
        return json({ error: { code: 'bad_request', message: 'project_id and settings object are required' } }, 400)
      }
      if (!(await assertProject(db, profile.client_id, projectId))) {
        return json({ error: { code: 'project_forbidden', message: 'Project does not belong to the client' } }, 403)
      }
      const { data: cur } = await db
        .from('client_projects')
        .select('settings')
        .eq('id', projectId)
        .eq('client_id', profile.client_id)
        .maybeSingle()
      const prev = ((cur as { settings?: Record<string, unknown> } | null)?.settings ?? {}) as Record<string, unknown>
      const merged = { ...prev, ...(patch as Record<string, unknown>) }
      const { data, error } = await db
        .from('client_projects')
        .update({ settings: merged })
        .eq('id', projectId)
        .eq('client_id', profile.client_id)
        .select('id, settings')
        .maybeSingle()
      if (error) return json({ error: { code: 'settings_failed', message: 'Could not save settings' } }, 500)
      return json({ project: data })
    }

    if (action === 'telegram_start') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const token = Array.from(crypto.getRandomValues(new Uint8Array(18)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
      await db.from('client_link_tokens').delete().lt('expires_at', new Date().toISOString())
      await db.from('client_link_tokens').delete().eq('user_id', user.id).is('used_at', null)
      const { error } = await db.from('client_link_tokens').insert({
        token,
        user_id: user.id,
        client_id: profile.client_id,
        kind: 'telegram',
        expires_at: expiresAt,
      })
      if (error) return json({ error: { code: 'token_failed', message: 'Could not create Telegram link' } }, 500)
      return json({
        deep_link: 'https://t.me/st96_leads_bot?start=cab_' + token,
        expires_at: expiresAt,
      })
    }

    if (action === 'telegram_status') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json({
        linked: !!profile.telegram_linked_at,
        telegram_username: profile.telegram_username,
        onboarding_status: profile.onboarding_status,
      })
    }

    if (action === 'profile_save') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const patch: Record<string, unknown> = {}
      for (const key of ['name', 'phone', 'company'] as const) {
        if (typeof body[key] === 'string') patch[key] = body[key].trim().slice(0, 200)
      }
      if (body.language === 'ru' || body.language === 'en') patch.language = body.language

      // Юридические данные — в собственных колонках clients (0016_support.sql): их читает CRM и checkout.
      if (body.client_kind === 'individual' || body.client_kind === 'legal') {
        patch.client_kind = body.client_kind
      }
      const legalPatch: Record<string, string> = {}
      for (const key of ['legal_name', 'unp', 'legal_address', 'bank_details'] as const) {
        if (typeof body[key] === 'string') legalPatch[key] = body[key].trim().slice(0, 500)
      }
      if (legalPatch.unp && !/^\d{9}$/.test(legalPatch.unp)) {
        return json({ error: { code: 'invalid_unp', message: 'УНП должен состоять из 9 цифр' } }, 422)
      }
      Object.assign(patch, legalPatch)

      if (Object.keys(patch).length) {
        const { error } = await db.from('clients').update(patch).eq('id', profile.client_id)
        if (error) return json({ error: { code: 'save_failed', message: 'Could not save profile' } }, 500)
      }
      const next = await loadProfile(db, user.id)
      return json({ profile: next })
    }

    if (action === 'product_analytics') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const agentId = url.searchParams.get('id') || ''
      const { data: agent } = await db
        .from('sale_agents')
        .select('id, project_id')
        .eq('id', agentId)
        .eq('client_id', profile.client_id)
        .maybeSingle()
      if (!agent) return json({ error: { code: 'product_not_found', message: 'Product not found' } }, 404)
      const period = await activeAgentPeriod(db, agent.project_id)
      if (!period) return json({ analytics: await agentAnalytics(db, agentId, 30), period_end: null })
      return json({ analytics: await agentAnalytics(db, agentId, 30), period_end: period.period_end })
    }

    if (action === 'products') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json(await listProductsResponse(db, profile.client_id))
    }

    if (action === 'product') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      return json(await productResponse(db, profile.client_id, url.searchParams.get('id') || ''))
    }

    if (action === 'product_catalog_sync') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const res = await catalogSyncResponse(db, profile.client_id, typeof body.id === 'string' ? body.id : '')
      if (!res.ok) {
        return json({ error: { code: res.code, message: res.message }, catalog_status: res.catalog_status }, res.status)
      }
      return json(res, 200)
    }

    if (action === 'product_catalog_import') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const res = await catalogImportResponse(
        db,
        profile.client_id,
        typeof body.id === 'string' ? body.id : '',
        typeof body.filename === 'string' ? body.filename : 'feed.xml',
        typeof body.content === 'string' ? body.content : '',
      )
      if (!res.ok) return json({ error: { code: res.code, message: res.message }, catalog_status: res.catalog_status }, res.status)
      return json(res, 200)
    }

    if (action === 'product_save' || action === 'product_key_rotate' || action === 'product_test_lead' || action === 'product_set_status') {
      const profile = await loadProfile(db, user.id)
      if (!profile) return json({ error: { code: 'not_registered', message: 'Call bootstrap first' } }, 409)
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const id = typeof body.id === 'string' ? body.id : ''
      if (action === 'product_save') return json(await productSaveResponse(db, profile.client_id, body))
      if (action === 'product_key_rotate') return json(await productKeyRotateResponse(db, profile.client_id, id))
      if (action === 'product_test_lead') {
        return json(await productTestLeadResponse(db, profile.client_id, id, typeof body.channel === 'string' ? body.channel : undefined))
      }
      return json(await productStatusResponse(db, profile.client_id, id, typeof body.status === 'string' ? body.status : ''))
    }

    return json({ error: { code: 'unknown_action', message: 'Unknown action' } }, 400)
  } catch (e) {
    if (e instanceof CabinetError) {
      return json({ error: { code: e.code, message: e.message } }, e.status)
    }
    const code = e instanceof Error ? e.message : 'server_error'
    return json({ error: { code, message: 'Cabinet request failed' } }, 500)
  }
}