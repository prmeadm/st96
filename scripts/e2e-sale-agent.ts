// Сквозная проверка модуля Sale AI-агента на живом контуре: покупка пакета → подтверждение
// оплаты → провижининг агента → экран «Продукты» (Настройки/Интеграции) → публичный виджет.
//
// Пишет в боевую базу и в боевой API, поэтому запускается только по явному разрешению:
//   E2E_ALLOW=1 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... \
//     npx tsx scripts/e2e-sale-agent.ts
//
// В конце всегда убирает за собой (клиент, проект, заказ, период, агента, auth-пользователя).

import { createClient } from '@supabase/supabase-js'
import { listProductsResponse, productResponse } from '../crm/server/saleAgent/cabinetActions'
import { grantAgentTrial, TrialError } from '../crm/server/saleAgent/trial'

if (process.env.E2E_ALLOW !== '1') {
  console.error('Отказ: E2E пишет в боевые данные. Запуск только с E2E_ALLOW=1.')
  process.exit(2)
}

const env = (name: string): string => {
  const v = process.env[name]
  if (!v) throw new Error(`Не задана переменная ${name}`)
  return v
}

const BASE = process.env.E2E_BASE || 'https://st96.by'
const url = env('SUPABASE_URL')
const service = env('SUPABASE_SERVICE_ROLE_KEY')
const anon = env('SUPABASE_ANON_KEY')

const admin = createClient(url, service, { auth: { persistSession: false }, db: { schema: 'crm' } })
const auth = createClient(url, service, { auth: { persistSession: false } })
const visitor = createClient(url, anon, { auth: { persistSession: false } })

const ts = Date.now()
const email = `e2e-sa-${ts}@st96.test`
const password = `E2e-${ts}-Aa!`

let passed = 0
const failures: string[] = []
function check(ok: boolean, label: string, detail?: unknown): void {
  if (ok) {
    passed++
    console.log(`  OK   ${label}`)
  } else {
    failures.push(label)
    console.log(`  FAIL ${label}${detail === undefined ? '' : ' → ' + JSON.stringify(detail).slice(0, 400)}`)
  }
}

type Any = Record<string, any>

async function cabinet(
  action: string,
  init: { method?: string; body?: unknown; token: string; query?: Record<string, string> },
): Promise<{ status: number; json: Any }> {
  const method = init.method || 'GET'
  const target = new URL(`${BASE}/api/cabinet`)
  target.searchParams.set('action', action)
  for (const [k, v] of Object.entries(init.query ?? {})) target.searchParams.set(k, v)
  const res = await fetch(target, {
    method,
    headers: {
      Authorization: `Bearer ${init.token}`,
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await res.text()
  let json: Any = {}
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text.slice(0, 300) }
  }
  return { status: res.status, json }
}

async function publicApi(query: string): Promise<{ status: number; json: Any }> {
  const res = await fetch(`${BASE}/api/sa?${query}`)
  const text = await res.text()
  try {
    return { status: res.status, json: JSON.parse(text) }
  } catch {
    return { status: res.status, json: { raw: text.slice(0, 300) } }
  }
}

const created = {
  clientId: null as string | null,
  projectId: null as string | null,
  userId: null as string | null,
  orderId: null as string | null,
  periodId: null as string | null,
  supportPeriodId: null as string | null,
  agentId: null as string | null,
  trialClientId: null as string | null,
  trialProjectId: null as string | null,
}

async function cleanup(): Promise<void> {
  console.log('\n== Уборка')
  const steps: [string, () => Promise<unknown>][] = [
    ['sale_agents', () => admin.from('sale_agents').delete().eq('client_id', created.clientId)],
    ['package_periods', () => (created.projectId ? admin.from('package_periods').delete().eq('project_id', created.projectId) : null)],
    ['order_items', () => (created.orderId ? admin.from('order_items').delete().eq('order_id', created.orderId) : null)],
    ['invoices', async () => {
      if (!created.orderId) return null
      const o = await admin.from('orders').select('invoice_id').eq('id', created.orderId).maybeSingle()
      const invoiceId = o.data?.invoice_id
      return invoiceId ? admin.from('invoices').delete().eq('id', invoiceId) : null
    }],
    ['billing_documents', () => (created.orderId ? admin.from('billing_documents').delete().eq('order_id', created.orderId) : null)],
    ['email_outbox', () => (created.clientId ? admin.from('email_outbox').delete().eq('client_id', created.clientId) : null)],
    ['audit_log', () => (created.orderId ? admin.from('audit_log').delete().eq('entity_id', created.orderId) : null)],
    ['offer_acceptances', () => (created.orderId ? admin.from('offer_acceptances').delete().eq('order_id', created.orderId) : null)],
    ['orders', () => (created.orderId ? admin.from('orders').delete().eq('id', created.orderId) : null)],
    ['cart_items', () => (created.clientId ? admin.from('cart_items').delete().eq('client_id', created.clientId) : null)],
    ['support package_periods', () => (created.supportPeriodId ? admin.from('package_periods').delete().eq('id', created.supportPeriodId) : null)],
    ['client_projects', () => (created.projectId ? admin.from('client_projects').delete().eq('id', created.projectId) : null)],
    ['client_accounts', () => (created.userId ? admin.from('client_accounts').delete().eq('user_id', created.userId) : null)],
    ['clients', () => (created.clientId ? admin.from('clients').delete().eq('id', created.clientId) : null)],
  ]
  steps.push(
    ['trial sale_agents', () => (created.trialClientId ? admin.from('sale_agents').delete().eq('client_id', created.trialClientId) : null)],
    ['trial package_periods', () => (created.trialProjectId ? admin.from('package_periods').delete().eq('project_id', created.trialProjectId) : null)],
    ['trial client_projects', () => (created.trialProjectId ? admin.from('client_projects').delete().eq('id', created.trialProjectId) : null)],
    ['trial clients', () => (created.trialClientId ? admin.from('clients').delete().eq('id', created.trialClientId) : null)],
  )

  for (const [name, run] of steps) {
    try {
      const r = (await run()) as { error?: { message?: string } } | null
      if (r?.error) console.log(`  ! ${name}: ${r.error.message}`)
    } catch (e) {
      console.log(`  ! ${name}: ${(e as Error).message}`)
    }
  }
  if (created.userId) {
    const del = await auth.auth.admin.deleteUser(created.userId)
    if (del.error) console.log(`  ! auth user: ${del.error.message}`)
  }
  const left = created.clientId ? await admin.from('clients').select('id').eq('id', created.clientId) : { data: [] }
  console.log(`  клиент удалён: ${!left.data?.length}`)
}

async function main(): Promise<void> {
  console.log(`E2E Sale AI-агент → ${BASE}  (${new Date().toISOString()})`)

  // ── 1. Тестовый клиент, проект, вход в кабинет ────────────────────────────
  console.log('\n== 1. Клиент и кабинет')
  const clientIns = await admin
    .from('clients')
    .insert({ name: `E2E тест ${ts}`, source: 'e2e', language: 'ru', consent_at: new Date().toISOString() })
    .select('id')
    .single()
  if (clientIns.error) throw new Error(`clients: ${clientIns.error.message}`)
  created.clientId = clientIns.data.id

  const projectIns = await admin
    .from('client_projects')
    .insert({ client_id: created.clientId, title: 'E2E сайт', status: 'active' })
    .select('id')
    .single()
  if (projectIns.error) throw new Error(`client_projects: ${projectIns.error.message}`)
  created.projectId = projectIns.data.id

  const userIns = await auth.auth.admin.createUser({ email, password, email_confirm: true })
  if (userIns.error) throw new Error(`auth user: ${userIns.error.message}`)
  created.userId = userIns.data.user.id

  const accIns = await admin
    .from('client_accounts')
    .insert({ user_id: created.userId, client_id: created.clientId, email, full_name: 'E2E тест', onboarding_status: 'complete' })
  if (accIns.error) throw new Error(`client_accounts: ${accIns.error.message}`)

  const signIn = await visitor.auth.signInWithPassword({ email, password })
  if (signIn.error) throw new Error(`sign-in: ${signIn.error.message}`)
  const token = signIn.data.session!.access_token
  console.log(`  клиент ${created.clientId}, проект ${created.projectId}`)

  const boot = await cabinet('bootstrap', { token })
  check(boot.status === 200, 'кабинет отвечает авторизованному клиенту', boot.json)

  // ── 2. Покупка пакета агента ─────────────────────────────────────────────
  console.log('\n== 2. Покупка пакета «Базовый»')
  const added = await cabinet('cart_add', {
    method: 'POST',
    token,
    body: { kind: 'package', package_code: 'agent-basic', project_id: created.projectId, months: 1 },
  })
  check(added.status === 200, 'пакет агента добавлен в корзину', added.json)
  const cartItems = (added.json.items as Any[]) || []
  check(cartItems.length === 1 && cartItems[0].unit_price === 250, 'цена позиции 250 BYN', cartItems)

  const checkout = await cabinet('checkout', {
    method: 'POST',
    token,
    body: { payer_type: 'individual', buyer: { name: 'E2E тест', email, phone: '+375290000000' } },
  })
  check(checkout.status === 200, 'заказ оформлен', checkout.json)
  created.orderId = checkout.json.order?.id ?? null
  check(!!created.orderId, 'у заказа есть id', checkout.json.order)

  // ── 3. Подтверждение оплаты (как в админке) ──────────────────────────────
  console.log('\n== 3. Подтверждение оплаты')
  if (!created.orderId) throw new Error('Нет заказа — дальше идти некуда')
  const confirm = await admin.rpc('cabinet_confirm_payment', { p_order_id: created.orderId })
  check(!confirm.error && confirm.data?.ok === true, 'оплата подтверждена, период активирован', confirm.error ?? confirm.data)
  created.periodId = confirm.data?.period_ids?.[0] ?? null
  check(!!created.periodId, 'создан период пакета', confirm.data)
  const agentId = confirm.data?.project_ids?.[0] ? null : null
  void agentId

  const periodRow = await admin
    .from('package_periods')
    .select('id, package_id, credits_limit, status, period_end')
    .eq('project_id', created.projectId)
    .maybeSingle()
  check(periodRow.data?.credits_limit === 1000, 'лимит периода = 1000 кредитов пакета agent-basic', periodRow.data)

  // Модули кабинета: у проекта есть и поддержка, и агент — видно оба продукта.
  const supportPkg = await admin.from('packages').select('id, credits').eq('kind', 'support').limit(1).maybeSingle()
  let supportPeriodId: string | null = null
  if (supportPkg.data?.id) {
    const sp = await admin
      .from('package_periods')
      .insert({
        project_id: created.projectId,
        package_id: supportPkg.data.id,
        status: 'active',
        period_start: new Date().toISOString(),
        period_end: new Date(Date.now() + 20 * 86400_000).toISOString(),
        credits_limit: supportPkg.data.credits ?? 1000,
        credits_used: 0,
      })
      .select('id')
      .single()
    if (sp.error) throw new Error(`package_periods(support): ${sp.error.message}`)
    supportPeriodId = sp.data.id
    created.supportPeriodId = supportPeriodId
  }
  const modulesRes = await cabinet('modules', { token })
  const mods = (modulesRes.json.modules as Any[]) || []
  const agentMod = mods.find((m) => m.product_type === 'sale_agent' && m.project_id === created.projectId)
  const supportMod = mods.find((m) => m.product_type === 'support' && m.project_id === created.projectId)
  check(modulesRes.status === 200, 'список модулей отвечает', modulesRes.json)
  check(!!agentMod, 'в «Моих покупках» есть модуль Sale AI-агента рядом с поддержкой', mods.map((m) => m.product_type))
  check(!!supportMod, 'модуль поддержки не подменился агентом', mods.map((m) => m.product_type))
  check(agentMod?.credits?.period_left === 1000, 'у модуля агента свои кредиты', agentMod?.credits)
  check(supportMod?.credits?.period_left === (supportPkg.data?.credits ?? 1000), 'у модуля поддержки свои кредиты', supportMod?.credits)

  // ── 4. Агент появился в «Моих покупках» (ленивый провижининг) ─────────────
  console.log('\n== 4. Продукт в кабинете')
  const products = await cabinet('products', { token })
  const list = (products.json.products as Any[]) || []
  check(products.status === 200 && list.length === 1, 'в «Продуктах» ровно один экземпляр агента', products.json)
  const item = list[0] ?? {}
  created.agentId = item.agent_id ?? null
  check(item.package_code === 'agent-basic', 'пакет agent-basic', item)
  check(item.project_title === 'E2E сайт', 'продукт привязан к проекту', item)
  check(item.credits?.period_left === 1000, 'остаток кредитов 1000', item.credits)
  check(item.status === 'draft', 'до настройки статус draft', item.status)
  check(item.readiness && item.readiness.delivery === false, 'готовность: доставка не настроена', item.readiness)

  const detailRes = await cabinet('product', { token, query: { id: created.agentId! } })
  const product = detailRes.json.product ?? {}
  check(detailRes.status === 200, 'карточка продукта открывается', detailRes.json)
  check(typeof product.public_key === 'string' && product.public_key.startsWith('sa_'), 'выдан публичный ключ sa_…', product.public_key)
  const embed = String(product.embed_snippet || '')
  check(embed.includes(product.public_key || 'sa_none') && embed.includes('sale-agent.js'), 'сниппет установки содержит ключ и sale-agent.js', embed.slice(0, 200))
  check(Array.isArray(product.install?.steps) && product.install.steps.length > 0, 'есть пошаговая инструкция установки', product.install)
  check(product.delivery?.email?.enabled === false, 'доставка заявок по умолчанию выключена', product.delivery)

  // ── 5. Настройки: валидация и сохранение ─────────────────────────────────
  console.log('\n== 5. Вкладка «Настройки»')
  const badUrl = await cabinet('product_save', { method: 'POST', token, body: { id: created.agentId, site_url: 'не ссылка' } })
  check(badUrl.status === 422 && badUrl.json.error?.code === 'invalid_url', 'некорректный адрес сайта отклонён', badUrl.json)

  const noChannels = await cabinet('product_test_lead', { method: 'POST', token, body: { id: created.agentId, channel: 'email' } })
  check(noChannels.status === 422 && noChannels.json.error?.code === 'no_channels', 'тестовая заявка без канала доставки отклонена', noChannels.json)

  const telegramNoChat = await cabinet('product_save', {
    method: 'POST',
    token,
    body: { id: created.agentId, delivery: { telegram: { enabled: true } } },
  })
  check(telegramNoChat.status === 422 && telegramNoChat.json.error?.code === 'telegram_chat_required', 'Telegram без chat_id отклонён', telegramNoChat.json)

  const knowledge = 'E2E: компания продаёт мебель на заказ. Доставка по Минску 2 дня, по Беларуси 3–5 дней. Возврат 14 дней. Замер бесплатный, выезд в день заказа. Оплата картой или наличными, рассрочка 6 месяцев. Гарантия 24 месяца на каркас и 12 месяцев на обивку. Консультация дизайнера бесплатная.'
  const saved = await cabinet('product_save', {
    method: 'POST',
    token,
    body: {
      id: created.agentId,
      site_url: 'https://e2e.example.by',
      knowledge_text: knowledge,
      config: {
        name: 'Агент E2E',
        greeting: 'Здравствуйте! Подберём мебель?',
        tone: 'sales',
        accent: '#d8ff3f',
        position: 'right',
        lang: 'ru',
        privacy_url: 'https://e2e.example.by/privacy',
        platform: 'tilda',
        methodology: 'spin',
        persona: 'expert',
        persistence: 7,
        depth: 'balanced',
      },
      delivery: { email: { enabled: true, addresses: ['e2e@st96.test'] } },
      secrets: { telegram_bot_token: '123456789:AAE2Etesttokenvalue123456789' },
    },
  })
  const savedProduct = saved.json.product ?? {}
  check(saved.status === 200, 'настройки сохранены', saved.json)
  check(savedProduct.config?.name === 'Агент E2E', 'имя агента сохранено', savedProduct.config)
  check(savedProduct.config?.methodology === 'spin' && savedProduct.config?.platform === 'tilda', 'технология продаж и платформа сохранены', savedProduct.config)
  check(savedProduct.delivery?.email?.enabled === true, 'email-доставка включена', savedProduct.delivery)
  check(savedProduct.delivery?.telegram?.has_token === true, 'токен Telegram принят и хранится на сервере', savedProduct.delivery?.telegram)
  check(!JSON.stringify(saved.json).includes('AAE2Etesttokenvalue'), 'токен не отдан в ответ API', savedProduct.delivery?.telegram)
  check(savedProduct.knowledge_text?.length >= 200, 'база знаний сохранена', (savedProduct.knowledge_text || '').length)
  check(savedProduct.readiness?.delivery === true && savedProduct.readiness?.knowledge === true, 'готовность: доставка и знания есть', savedProduct.readiness)
  check(savedProduct.status === 'active', 'статус стал active', savedProduct.status)

  const dbSecrets = await admin.from('sale_agents').select('secrets_enc, config, delivery').eq('id', created.agentId).maybeSingle()
  const secretsRaw = JSON.stringify(dbSecrets.data?.secrets_enc ?? {})
  check(secretsRaw.length > 0 && !secretsRaw.includes('123456789:AAE2Etesttokenvalue'), 'в БД лежит шифротекст, а не токен', secretsRaw.slice(0, 120))
  check(String(dbSecrets.data?.config?.methodology) === 'spin', 'конфиг в БД нормализован', dbSecrets.data?.config)

  // ── 6. Публичный виджет по ключу ─────────────────────────────────────────
  console.log('\n== 6. Публичный виджет /api/sa')
  const cfg = await publicApi(`action=config&key=${encodeURIComponent(product.public_key)}`)
  check(cfg.status === 200 && cfg.json.ok === true, 'виджет получает конфигурацию по ключу', cfg.json)
  check(cfg.json.agent?.name === 'Агент E2E', 'виджет видит сохранённое имя', cfg.json.agent)
  check(cfg.json.status === 'active', 'виджет видит статус active', cfg.json.status)
  check(cfg.json.credits_left === 1000, 'виджет видит остаток кредитов', cfg.json.credits_left)

  // ── 7. Вкладка «Интеграции»: ротация ключа и пауза ───────────────────────
  console.log('\n== 7. Вкладка «Интеграции»')
  const rotated = await cabinet('product_key_rotate', { method: 'POST', token, body: { id: created.agentId } })
  const newKey = rotated.json.public_key ?? ''
  check(rotated.status === 200 && newKey.startsWith('sa_') && newKey !== product.public_key, 'ключ перевыпущен', { old: product.public_key, new: newKey })
  const oldKey = await publicApi(`action=config&key=${encodeURIComponent(product.public_key)}`)
  check(oldKey.status === 404 && oldKey.json.error === 'bad_key', 'старый ключ перестал работать', oldKey.json)
  const newKeyCfg = await publicApi(`action=config&key=${encodeURIComponent(newKey)}`)
  check(newKeyCfg.status === 200, 'новый ключ работает', newKeyCfg.json)

  const paused = await cabinet('product_set_status', { method: 'POST', token, body: { id: created.agentId, status: 'paused' } })
  check(paused.status === 200 && paused.json.product?.status === 'paused', 'агент поставлен на паузу', paused.json)
  const pausedCfg = await publicApi(`action=config&key=${encodeURIComponent(newKey)}`)
  check(pausedCfg.json.status === 'paused', 'виджет видит паузу', pausedCfg.json.status)
  const resumed = await cabinet('product_set_status', { method: 'POST', token, body: { id: created.agentId, status: 'active' } })
  check(resumed.json.product?.status === 'active', 'агент снова активен', resumed.json.product?.status)

  // ── 8. Чужой доступ ──────────────────────────────────────────────────────
  console.log('\n== 8. Границы доступа')
  const anonProducts = await fetch(`${BASE}/api/cabinet?action=products`)
  check(anonProducts.status === 401, 'без сессии кабинет закрыт', anonProducts.status)

  const summary = await fetch(`${BASE}/api/sa-summary`, { method: 'POST' })
  check(summary.status === 200, 'cron-эндпоинт сводки отвечает на POST', summary.status)
  void agentId
}

/**
 * Пробный период у клиента, который уже платит за поддержку.
 * Ровно случай из заявки: у проекта есть активный период пакета поддержки, и он не должен
 * подменять период агента (ни в карточке продукта, ни в балансе, ни при списании кредитов).
 */
async function trialScenario(): Promise<void> {
  console.log('\n== 9. Пробный период 7 дней (клиент с пакетом поддержки)')
  const clientIns = await admin
    .from('clients')
    .insert({ name: `E2E пробный ${ts}`, source: 'e2e', language: 'ru', consent_at: new Date().toISOString() })
    .select('id')
    .single()
  if (clientIns.error) throw new Error(`trial clients: ${clientIns.error.message}`)
  created.trialClientId = clientIns.data.id

  const projectIns = await admin
    .from('client_projects')
    .insert({ client_id: created.trialClientId, title: 'E2E пробный сайт', status: 'active' })
    .select('id')
    .single()
  if (projectIns.error) throw new Error(`trial project: ${projectIns.error.message}`)
  created.trialProjectId = projectIns.data.id

  const { data: supportPkg } = await admin.from('packages').select('id, credits').eq('code', 'basic').maybeSingle()
  const supportIns = await admin.from('package_periods').insert({
    project_id: created.trialProjectId,
    package_id: supportPkg?.id,
    period_start: new Date().toISOString(),
    period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    status: 'active',
    credits_limit: supportPkg?.credits ?? 0,
  }).select('id').single()
  if (supportIns.error) throw new Error(`trial support period: ${supportIns.error.message}`)

  const trial = await grantAgentTrial(admin, created.trialClientId)
  const days = Math.round((Date.parse(trial.period_end) - Date.parse(trial.period_start)) / 86_400_000)
  check(days === 7, 'пробный период — 7 дней', days)
  check(trial.credits === 100, 'кредитов в пробном периоде 100', trial.credits)
  check(!!trial.agent_id, 'агент создан сразу после выдачи пробы', trial.agent_id)
  check(trial.project_title === 'E2E пробный сайт', 'проба привязана к проекту клиента', trial.project_title)

  const { products } = await listProductsResponse(admin, created.trialClientId)
  const product = products[0] ?? ({} as Any)
  check(products.length === 1, 'в «Моих покупках» появился один продукт', products.length)
  check(product.package_code === 'agent-start', 'показан пакет агента «Старт», а не поддержка', product.package_code)
  check(product.credits?.period_left === 100, 'кредиты — из периода агента (100), не из поддержки', product.credits)
  check(Date.parse(String(product.period_end)) === Date.parse(trial.period_end), 'срок продукта — срок пробы', product.period_end)
  check(product.status === 'draft', 'до настройки статус draft', product.status)

  const detail = product.agent_id ? await productResponse(admin, created.trialClientId, product.agent_id) : null
  const key = detail?.product.public_key ?? ''
  check(/^sa_/.test(key), 'выдан публичный ключ для установки на сайт', key)
  const cfg = await publicApi(`action=config&key=${encodeURIComponent(key)}`)
  check(cfg.status === 200 && cfg.json.credits_left === 100, 'виджет видит 100 кредитов пробы', cfg.json.credits_left)

  let repeat: TrialError | null = null
  try {
    await grantAgentTrial(admin, created.trialClientId)
  } catch (e) {
    repeat = e instanceof TrialError ? e : null
  }
  check(repeat?.code === 'trial_already_granted' || repeat?.code === 'agent_period_active', 'повторно проба не выдаётся', repeat?.code)

  const charge = await admin.rpc('sale_agent_charge', { p_agent_id: product.agent_id, p_credits: 1 })
  check(charge.data?.ok === true && charge.data?.source === 'period', 'списание кредита идёт из периода агента', charge.data)
  const { data: periods } = await admin
    .from('package_periods')
    .select('credits_used, packages!inner(code)')
    .eq('project_id', created.trialProjectId)
  const used = new Map(((periods ?? []) as { credits_used: number; packages: { code: string } }[]).map((p) => [p.packages.code, p.credits_used]))
  check(used.get('agent-start') === 1, 'кредит списан с периода агента', used.get('agent-start'))
  check(used.get('basic') === 0, 'кредиты пакета поддержки не тронуты', used.get('basic'))
}

main()
  .then(() => trialScenario())
  .catch((e) => {
    console.error('\nE2E упал:', e instanceof Error ? e.message : e)
    failures.push('исключение: ' + (e instanceof Error ? e.message : String(e)))
  })
  .finally(async () => {
    try {
      await cleanup()
    } catch (e) {
      console.log('  ! уборка: ' + (e as Error).message)
    }
    console.log(`\nИтог: ${passed} проверок OK, ${failures.length} провалено`)
    if (failures.length) {
      console.log('Провалено:\n- ' + failures.join('\n- '))
      process.exitCode = 1
    }
  })
