// Действия кабинета клиента по продукту Sale AI-агента. Вызываются из /api/cabinet
// (cookie-сессия), поэтому client_id всегда известен и чужие агенты недоступны.

import type { CabinetProductDetail } from '../../shared/saleAgent'
import { CLIENT_MODEL } from '../../../st96_leads_bot/Consalt-agent/models'
import { agentSecret, deliverLead } from './delivery'
import { logTechError } from './errors'
import { ensureAgentsForClient, ensureAgentForProject } from './provision'
import { getProduct, listProducts } from './products'
import {
  embedSnippet,
  hasTelegramSecret,
  hasWebhookSecret,
  loadCustomModels,
  loadProductSettings,
  type AppearanceOptions,
  normalizeConfig,
  normalizeDelivery,
  normalizeSiteUrl,
  type DeliveryConfig,
} from './settings'
import { sealConfig } from '../paymentSecrets'

type Db = any

export class CabinetError extends Error {
  code: string
  status: number
  constructor(code: string, status: number, message: string) {
    super(message)
    this.code = code
    this.status = status
  }
}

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
  secrets_enc: Record<string, unknown> | null
  knowledge_text: string | null
}

async function loadAgent(db: Db, clientId: string, agentId: string): Promise<AgentRow> {
  if (!agentId || !/^[0-9a-f-]{36}$/i.test(agentId)) throw new CabinetError('bad_request', 400, 'id is required')
  const { data } = await db
    .from('sale_agents')
    .select('id, client_id, project_id, name, site_url, status, public_key, config, delivery, secrets_enc, knowledge_text')
    .eq('id', agentId)
    .eq('client_id', clientId)
    .maybeSingle()
  if (!data) throw new CabinetError('product_not_found', 404, 'Product not found')
  return data as AgentRow
}

/** Создаём экземпляры для всех оплаченных проектов клиента — без участия админа. */
export async function listProductsResponse(db: Db, clientId: string): Promise<{ products: Awaited<ReturnType<typeof listProducts>> }> {
  await ensureAgentsForClient(db, clientId)
  return { products: await listProducts(db, clientId) }
}

export async function productResponse(db: Db, clientId: string, agentId: string): Promise<{ product: CabinetProductDetail }> {
  const agent = await loadAgent(db, clientId, agentId)
  await ensureAgentForProject(db, agent.project_id)
  const product = await getProduct(db, clientId, agentId)
  if (!product) throw new CabinetError('product_not_found', 404, 'Product not found')
  return { product }
}

const clip = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) : '')

type SaveBody = {
  id?: string
  site_url?: unknown
  knowledge_text?: unknown
  config?: unknown
  delivery?: unknown
  secrets?: { telegram_bot_token?: unknown; webhook_secret?: unknown; llm_api_key?: unknown }
  clear_secrets?: unknown
}

/**
 * Клиент явно включил канал, но реквизитов не хватает.
 *
 * normalizeDelivery() гасит такой канал молча — для клиента это выглядит так, будто
 * переключатель «сам» вернулся в «выключено», а заявки при этом никуда не уходят.
 * Поэтому намерение из сырого запроса проверяем отдельно и отвечаем понятным кодом
 * (в кабинете для этих кодов уже есть переводы).
 */
export function deliveryIntentError(raw: unknown, next: DeliveryConfig): { code: string; message: string } | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  if (r.email?.enabled === true && !next.email.addresses.length) {
    return { code: 'email_required', message: 'Добавьте хотя бы один email' }
  }
  if (r.telegram?.enabled === true && !next.telegram.chat_id) {
    return { code: 'telegram_chat_required', message: 'Укажите chat_id' }
  }
  if (r.webhook?.enabled === true && !next.webhook.url) {
    return { code: 'webhook_url_required', message: 'Укажите адрес webhook' }
  }
  return null
}

export async function productSaveResponse(db: Db, clientId: string, body: SaveBody): Promise<{ product: CabinetProductDetail }> {
  const agent = await loadAgent(db, clientId, typeof body.id === 'string' ? body.id : '')
  const patch: Record<string, unknown> = {}

  if (body.site_url !== undefined) {
    const site = normalizeSiteUrl(body.site_url)
    if (!site) {
      const given = typeof body.site_url === 'string' ? body.site_url.trim() : ''
      throw given
        ? new CabinetError('invalid_url', 422, 'Укажите корректный адрес сайта')
        : new CabinetError('site_url_required', 422, 'Укажите адрес сайта — по нему разрешена работа виджета')
    }
    patch.site_url = site
  } else if (!agent.site_url) {
    // Адрес сайта обязателен: без него публичный API отказывает (crm/server/saleAgent/origin.ts).
    throw new CabinetError('site_url_required', 422, 'Укажите адрес сайта — по нему разрешена работа виджета')
  }
  if (body.knowledge_text !== undefined) {
    patch.knowledge_text = clip(body.knowledge_text, 20000) || null
  }
  let clientModelSelected = false
  if (body.config !== undefined) {
    const product = await loadProductSettings(db)
    const options: AppearanceOptions = product.appearance
    const prev = normalizeConfig(agent.config, null, options, product.defaults, product.features)
    const next = normalizeConfig(body.config, prev, options, product.defaults, product.features)
    // Свои модели: id должен существовать в глобальном списке (Настройки → Модель).
    if (next.llm_model.startsWith('custom:')) {
      const custom = await loadCustomModels(db)
      if (!custom.some((m) => m.id === next.llm_model)) {
        throw new CabinetError('model_not_found', 422, 'Такой модели нет в списке — выберите другую в разделе «Модель»')
      }
    }
    // opencode:<id> принимаем по паттерну (живой сверки с подпиской нет); client требует адрес и модель.
    if (next.llm_model === CLIENT_MODEL) {
      if (!next.llm_client) {
        throw new CabinetError('llm_client_required', 422, 'Укажите адрес API и модель для своей модели клиента')
      }
      clientModelSelected = true
    }
    patch.config = next
  }
  if (body.delivery !== undefined) {
    const prev = normalizeDelivery(agent.delivery, null)
    const next = normalizeDelivery(body.delivery, prev)
    const bad = deliveryIntentError(body.delivery, next)
    if (bad) throw new CabinetError(bad.code, 422, bad.message)
    patch.delivery = next
  }

  const secretsPatch: Record<string, unknown> = { ...(agent.secrets_enc ?? {}) }
  const clear = Array.isArray(body.clear_secrets) ? body.clear_secrets.filter((x): x is string => typeof x === 'string') : []
  for (const name of clear) {
    if (name === 'telegram_bot_token' || name === 'webhook_secret' || name === 'llm_api_key') delete secretsPatch[name]
  }
  // Ключ клиента для своей модели / custom-модели / моделей подписки: 20–200 знаков, латиница, цифры и . _ -
  const llmKeyRaw = typeof body.secrets?.llm_api_key === 'string' ? body.secrets.llm_api_key.trim() : ''
  if (llmKeyRaw && !/^[A-Za-z0-9._-]{20,200}$/.test(llmKeyRaw)) {
    throw new CabinetError('invalid_llm_key', 422, 'Ключ выглядит неправильно (20–200 знаков: латиница, цифры, . _ -)')
  }
  const incoming: [string, unknown][] = [
    ['telegram_bot_token', body.secrets?.telegram_bot_token],
    ['webhook_secret', body.secrets?.webhook_secret],
    ['llm_api_key', llmKeyRaw || undefined],
  ]
  const toSeal = incoming.filter(([, v]) => typeof v === 'string' && (v as string).trim().length >= 10)
  if (toSeal.length) {
    const secret = agentSecret()
    if (!secret) {
      await logTechError(db, { level: 'error', scope: 'secrets', code: 'secrets_not_configured', message: 'Нет AGENT_SECRET/PAYMENTS_SECRET', client_id: agent.client_id, agent_id: agent.id })
      throw new CabinetError('secrets_not_configured', 503, 'Сохранение ключей временно недоступно')
    }
    for (const [name, value] of toSeal) {
      if (name === 'telegram_bot_token' && !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test((value as string).trim())) {
        throw new CabinetError('invalid_telegram_token', 422, 'Токен бота выглядит неправильно')
      }
      secretsPatch[name] = await sealConfig({ value: (value as string).trim() }, secret)
    }
  }
  if (JSON.stringify(secretsPatch) !== JSON.stringify(agent.secrets_enc ?? {})) patch.secrets_enc = secretsPatch

  // Своя модель клиента без ключа работать не сможет: нужен новый ключ или уже сохранённый.
  if (clientModelSelected && !llmKeyRaw && !secretsPatch.llm_api_key) {
    throw new CabinetError('llm_key_required', 422, 'Вставьте API-ключ клиента для своей модели')
  }

  // Включённый Telegram без сохранённого токена — не ошибка сохранения доставки, но подсветим статусом.
  const delivery = (patch.delivery ?? agent.delivery) as { telegram?: { enabled?: boolean } } | null
  if (delivery?.telegram?.enabled && !secretsPatch.telegram_bot_token) {
    throw new CabinetError('telegram_token_required', 422, 'Вставьте токен бота, чтобы включить Telegram')
  }

  if (Object.keys(patch).length) {
    const { error } = await db.from('sale_agents').update(patch).eq('id', agent.id).eq('client_id', clientId)
    if (error) throw new CabinetError('save_failed', 500, 'Не удалось сохранить настройки')
  }
  const product = await getProduct(db, clientId, agent.id)
  if (!product) throw new CabinetError('product_not_found', 404, 'Product not found')
  return { product }
}

export async function productKeyRotateResponse(db: Db, clientId: string, agentId: string): Promise<{ public_key: string; embed_snippet: string; product: CabinetProductDetail }> {
  const agent = await loadAgent(db, clientId, agentId)
  const key = 'sa_' + Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, '0')).join('')
  const { error } = await db.from('sale_agents').update({ public_key: key }).eq('id', agent.id).eq('client_id', clientId)
  if (error) throw new CabinetError('rotate_failed', 500, 'Не удалось перевыпустить ключ')
  await logTechError(db, { level: 'info', scope: 'install', code: 'key_rotated', message: 'Клиент перевыпустил публичный ключ', client_id: clientId, agent_id: agent.id })
  const product = await getProduct(db, clientId, agent.id)
  if (!product) throw new CabinetError('product_not_found', 404, 'Product not found')
  return { public_key: key, embed_snippet: embedSnippet(key, product.config.lang), product }
}

/** Тестовая заявка: проверяем каналы доставки, не дожидаясь реального клиента. */
export async function productTestLeadResponse(db: Db, clientId: string, agentId: string, channel?: string): Promise<{ results: { channel: string; status: string; error?: string }[] }> {
  const agent = await loadAgent(db, clientId, agentId)
  const channels = channel === 'email' || channel === 'telegram' || channel === 'webhook' ? [channel] : undefined
  const lead = {
    // без фиктивного uuid: журнал доставки пишет lead_id = null
    id: null,
    name: 'Тестовая заявка',
    contact_text: 'Проверка настроек из кабинета',
    context: 'Это тестовая заявка из кабинета ST96. Подтверждает, что заявки с сайта приходят на этот канал.',
    source_page: agent.site_url ?? 'https://st96.by/cabinet',
    created_at: new Date().toISOString(),
  }
  const results = await deliverLead(db, {
    id: agent.id,
    client_id: agent.client_id,
    name: agent.name,
    site_url: agent.site_url,
    delivery: normalizeDelivery(agent.delivery, null),
    secrets_enc: agent.secrets_enc,
  }, lead, channels ? { channels: channels as ('email' | 'telegram' | 'webhook')[] } : {})
  if (!results.length) throw new CabinetError('no_channels', 422, 'Сначала настройте хотя бы один канал доставки')
  return { results: results.map((r) => ({ channel: r.channel, status: r.status, ...(r.error ? { error: r.error } : {}) })) }
}

export async function productStatusResponse(db: Db, clientId: string, agentId: string, status: string): Promise<{ product: CabinetProductDetail }> {
  if (status !== 'active' && status !== 'paused') throw new CabinetError('bad_request', 400, 'status must be active or paused')
  const agent = await loadAgent(db, clientId, agentId)
  if (status === 'active') {
    const { data: periods } = await db
      .from('package_periods')
      .select('id, period_end, status, packages!inner(kind)')
      .eq('project_id', agent.project_id)
      .eq('status', 'active')
      .eq('packages.kind', 'agent')
      .gt('period_end', new Date().toISOString())
      .limit(1)
    if (!periods?.length) throw new CabinetError('period_required', 422, 'Пакет агента не активен — продлите или смените тариф')
  }
  const { error } = await db.from('sale_agents').update({ status }).eq('id', agent.id).eq('client_id', clientId)
  if (error) throw new CabinetError('save_failed', 500, 'Не удалось изменить статус')
  const product = await getProduct(db, clientId, agent.id)
  if (!product) throw new CabinetError('product_not_found', 404, 'Product not found')
  return { product }
}

export { hasTelegramSecret, hasWebhookSecret }
