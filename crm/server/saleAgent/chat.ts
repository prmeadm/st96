// Публичный рантайм Sale AI-агента: конфиг виджета, диалог, заявка, событие.
// Всё привязано к одному агенту по публичному ключу; кредиты списываются за сообщение.

import { openAiCompatible, parseJson, LlmError } from '../../../st96_leads_bot/Consalt-agent/llm'
import { env } from '../env'
import { chargeCredits, getBalance } from './balance'
import { deliverLead } from './delivery'
import type { DeliveryResult } from './delivery'
import { logTechError } from './errors'
import { buildChips, buildSystemPrompt, buildTranscript, loadKnowledge } from './knowledge'
import type { KnowledgeRow } from './knowledge'
import {
  activeAgentPeriod,
  DEFAULT_CONFIG,
  loadProductSettings,
  normalizeConfig,
  normalizeDelivery,
  normalizeLimits,
  productStatus,
  readiness,
} from './settings'

type Db = any

export type PublicAgent = {
  id: string
  client_id: string
  project_id: string | null
  name: string | null
  site_url: string | null
  status: string
  config: unknown
  delivery: unknown
  limits: unknown
  knowledge_text: string | null
  last_seen_at: string | null
  public_key: string
}

const MAX_MSG_CHARS = 2000
const MAX_MESSAGES = 12

export type ApiError = { code: string; status: number; message: string }
export const err = (code: string, status: number, message: string): ApiError => ({ code, status, message })

/** Агент по публичному ключу; null — ключ неизвестен. */
export async function agentByKey(db: Db, key: string): Promise<PublicAgent | null> {
  if (!key || !/^sa_[a-z0-9]{8,64}$/i.test(key)) return null
  const { data } = await db
    .from('sale_agents')
    .select('id, client_id, project_id, name, site_url, status, config, delivery, limits, knowledge_text, last_seen_at, public_key')
    .eq('public_key', key)
    .maybeSingle()
  return (data as PublicAgent | null) ?? null
}

function clip(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''
}

function langOf(agent: PublicAgent): 'ru' | 'en' {
  const cfg = normalizeConfig(agent.config, null)
  return cfg.lang
}

/** Данные для инициализации виджета: тема, статус, остаток кредитов. */
export async function publicConfig(db: Db, agent: PublicAgent): Promise<Record<string, unknown>> {
  const product = await loadProductSettings(db)
  const cfg = normalizeConfig(agent.config, null, product.appearance, product.defaults, product.features)
  const period = await activeAgentPeriod(db, agent.project_id)
  const balance = await getBalance(db, agent.id).catch(() => null)
  const knowledge = cfg.catalog.mode === 'off' ? [] : await loadKnowledge(db, agent.id)
  const ready = readiness({ last_seen_at: agent.last_seen_at, delivery: agent.delivery, knowledge_text: agent.knowledge_text }, knowledge.length)
  const status = productStatus(agent, Boolean(period), ready.knowledge && ready.delivery)
  const limits = normalizeLimits(agent.limits, null)
  return {
    ok: true,
    status,
    agent: {
      name: cfg.name || DEFAULT_CONFIG.name,
      greeting: cfg.greeting,
      accent: cfg.accent,
      position: cfg.position,
      appearance: cfg.appearance,
      lang: cfg.lang,
      chips: buildChips(knowledge, cfg.lang),
      privacy_url: cfg.privacy_url,
      tone: cfg.tone,
    },
    features: product.features,
    // Мастер-выключатели продукта + выбор клиента: виджет получает только разрешённое.
    actions: {
      navigate: product.features.site_actions && product.features.action_navigate && cfg.interactivity.navigate,
      scroll: product.features.site_actions && product.features.action_scroll && cfg.interactivity.scroll,
      highlight: product.features.site_actions && product.features.action_highlight && cfg.interactivity.highlight,
      lead: product.features.lead_form && product.features.action_form && cfg.interactivity.lead,
    },
    catalog_mode: cfg.catalog.mode,
    credits_left: balance?.total_left ?? 0,
    credits_per_message: limits.credits_per_message,
  }
}

async function ensureConversation(
  db: Db,
  agent: PublicAgent,
  visitorId: string,
  conversationId: string | null,
  page: string | null,
): Promise<{ id: string; messages_count: number }> {
  if (conversationId) {
    const { data } = await db
      .from('sale_agent_conversations')
      .select('id, messages_count, visitor_id')
      .eq('id', conversationId)
      .eq('agent_id', agent.id)
      .maybeSingle()
    if (data && (!data.visitor_id || data.visitor_id === visitorId)) {
      return { id: data.id as string, messages_count: Number(data.messages_count) || 0 }
    }
  }
  const { data: created, error } = await db
    .from('sale_agent_conversations')
    .insert({ agent_id: agent.id, visitor_id: visitorId, source_page: page ? clip(page, 500) : null })
    .select('id, messages_count')
    .single()
  if (error || !created) throw new Error('conversation_failed')
  return { id: created.id as string, messages_count: 0 }
}

async function rateLimited(db: Db, agent: PublicAgent, conversationId: string): Promise<boolean> {
  const limits = normalizeLimits(agent.limits, null)
  const since = new Date(Date.now() - 60_000).toISOString()
  const { count } = await db
    .from('sale_agent_messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .eq('role', 'user')
    .gte('created_at', since)
  return (count ?? 0) >= limits.messages_per_min
}

async function saveMessage(db: Db, conversationId: string, role: 'user' | 'assistant', text: string, meta: Record<string, unknown> = {}): Promise<void> {
  await db.from('sale_agent_messages').insert({ conversation_id: conversationId, role, text: clip(text, 4000), meta })
}

async function bumpUsage(db: Db, agent: PublicAgent, patch: { messages?: number; leads?: number; credits?: number; tokens?: number }): Promise<void> {
  try {
    const day = new Date().toISOString().slice(0, 10)
    const { data } = await db
      .from('sale_agent_usage')
      .select('id, messages, leads, credits, tokens')
      .eq('agent_id', agent.id)
      .eq('period_start', day)
      .maybeSingle()
    if (data) {
      await db.from('sale_agent_usage').update({
        messages: Number(data.messages || 0) + (patch.messages ?? 0),
        leads: Number(data.leads || 0) + (patch.leads ?? 0),
        credits: Number(data.credits || 0) + (patch.credits ?? 0),
        tokens: Number(data.tokens || 0) + (patch.tokens ?? 0),
      }).eq('id', data.id)
    } else {
      await db.from('sale_agent_usage').insert({
        agent_id: agent.id, period_start: day,
        messages: patch.messages ?? 0, leads: patch.leads ?? 0, credits: patch.credits ?? 0, tokens: patch.tokens ?? 0,
      })
    }
  } catch {
    /* статистика не должна ломать диалог */
  }
}

type ActionFlags = { navigate: boolean; scroll: boolean; highlight: boolean; lead: boolean }

/** Инструкция агенту: какие действия доступны и куда можно вести клиента. */
function actionsPrompt(flags: ActionFlags, anchors: string[], knowledge: KnowledgeRow[], lang: 'ru' | 'en'): string {
  const kinds: string[] = []
  if (flags.navigate) kinds.push('navigate (path)')
  if (flags.scroll) kinds.push('scroll (target)')
  if (flags.highlight) kinds.push('highlight (target)')
  if (flags.lead) kinds.push('lead')
  if (!kinds.length) return ''
  const en = lang === 'en'
  const lines: string[] = [
    '',
    en
      ? 'Site actions (use only when they really help; max 2, in "actions"): ' + kinds.join(', ') + '.'
      : 'Действия на сайте (только когда реально помогают; максимум 2, в "actions"): ' + kinds.join(', ') + '.',
  ]
  if (anchors.length) {
    lines.push((en ? 'Allowed scroll/highlight targets on this page: ' : 'Допустимые цели scroll/highlight на этой странице: ') + anchors.map((a) => JSON.stringify(a)).join(', '))
  }
  const urls = knowledge.map((k) => k.url).filter((u): u is string => !!u).slice(0, 15)
  if (urls.length) {
    lines.push((en ? 'Catalog links you may navigate to (relative paths): ' : 'Ссылки каталога, куда можно вести клиента (относительные пути): ') + urls.map((u) => JSON.stringify(u)).join(', '))
  }
  lines.push(en ? 'Never invent anchors or paths; if unsure, return no actions.' : 'Не выдумывай якоря и пути; если не уверен — не возвращай действия.')
  return '\n' + lines.join('\n')
}

/** Валидация действий модели: только разрешённые типы, безопасные пути и известные якоря. */
export function validateActions(raw: unknown, flags: ActionFlags, anchors: string[]): WidgetAction[] {
  if (!Array.isArray(raw)) return []
  const out: WidgetAction[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || out.length >= 2) continue
    const a = item as Record<string, unknown>
    const type = typeof a.type === 'string' ? a.type : ''
    if (type === 'navigate' && flags.navigate && typeof a.path === 'string') {
      const path = a.path.trim()
      if (path.startsWith('/') && !path.startsWith('//') && path.length <= 300 && !/[\\\s]/.test(path)) out.push({ type: 'navigate', path })
    } else if ((type === 'scroll' || type === 'highlight') && flags[type] && typeof a.target === 'string' && anchors.includes(a.target)) {
      out.push({ type, target: a.target })
    } else if (type === 'lead' && flags.lead) {
      out.push({ type: 'lead' })
    }
  }
  return out
}

export type WidgetAction =
  | { type: 'navigate'; path: string }
  | { type: 'scroll'; target: string }
  | { type: 'highlight'; target: string }
  | { type: 'lead' }

export type ChatInput = {
  visitor_id: string
  conversation_id: string | null
  page: string | null
  messages: { role: string; content: string }[]
  /** id секций текущей страницы — агент может подсветить/прокрутить только их. */
  anchors?: string[]
}

export type ChatReply = {
  reply: string
  chips: string[]
  conversation_id: string
  credits_left: number
  lead_prompt: boolean
  actions: WidgetAction[]
}

/** Диалог: проверка ключа/статуса/кредитов и лимита → LLM → сохранение → списание кредита. */
export async function chat(db: Db, agent: PublicAgent, input: ChatInput): Promise<ChatReply | ApiError> {
  if (agent.status === 'paused') return err('agent_paused', 403, 'Агент приостановлен')
  const period = await activeAgentPeriod(db, agent.project_id)
  if (!period) {
    await logTechError(db, { level: 'warning', scope: 'runtime', code: 'no_active_period', message: 'Пакет агента не активен', client_id: agent.client_id, agent_id: agent.id })
    return err('insufficient_credits', 402, 'Пакет агента не активен')
  }

  const visitorId = clip(input.visitor_id, 80) || 'anon'
  const msgs = (Array.isArray(input.messages) ? input.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: clip(m.content, MAX_MSG_CHARS) }))
  const lastUser = [...msgs].reverse().find((m) => m.role === 'user')
  if (!lastUser) return err('bad_request', 400, 'Пустое сообщение')

  let conv: { id: string; messages_count: number }
  try {
    conv = await ensureConversation(db, agent, visitorId, input.conversation_id, input.page)
  } catch {
    return err('internal_error', 500, 'Не удалось создать диалог')
  }
  if (await rateLimited(db, agent, conv.id)) return err('rate_limited', 429, 'Слишком много сообщений, подождите минуту')

  const limits = normalizeLimits(agent.limits, null)
  const before = await getBalance(db, agent.id).catch(() => null)
  if (!before || before.total_left < limits.credits_per_message) {
    await logTechError(db, { level: 'warning', scope: 'runtime', code: 'insufficient_credits', message: 'Закончились кредиты', client_id: agent.client_id, agent_id: agent.id })
    return err('insufficient_credits', 402, 'Закончились кредиты')
  }

  const apiKey = env('LLM_API_KEY')
  if (!apiKey) {
    await logTechError(db, { level: 'error', scope: 'runtime', code: 'llm_not_configured', message: 'LLM_API_KEY не задан', client_id: agent.client_id, agent_id: agent.id })
    return err('llm_error', 503, 'Агент временно недоступен')
  }

  await saveMessage(db, conv.id, 'user', lastUser.content)
  const product = await loadProductSettings(db)
  const cfg = normalizeConfig(agent.config, null, product.appearance, product.defaults, product.features)
  const knowledge = cfg.catalog.mode === 'off' ? [] : await loadKnowledge(db, agent.id, lastUser.content)
  const actionsAllowed = {
    navigate: product.features.site_actions && product.features.action_navigate && cfg.interactivity.navigate,
    scroll: product.features.site_actions && product.features.action_scroll && cfg.interactivity.scroll,
    highlight: product.features.site_actions && product.features.action_highlight && cfg.interactivity.highlight,
    lead: product.features.lead_form && product.features.action_form && cfg.interactivity.lead,
  }
  const anchors = (Array.isArray(input.anchors) ? input.anchors : [])
    .filter((a): a is string => typeof a === 'string' && /^#[A-Za-z][\w-]{0,60}$/.test(a))
    .slice(0, 40)
  const system = buildSystemPrompt(agent, knowledge) +
    actionsPrompt(actionsAllowed, anchors, knowledge, cfg.lang) +
    '\n\nФормат ответа — СТРОГО валидный JSON: {"reply": "текст ответа", "chips": ["подсказка"], "lead_prompt": false, "actions": []}. ' +
    'chips — 0–4 короткие подсказки, lead_prompt — true, если уместно предложить оставить контакт.'
  const user = buildTranscript(msgs)

  let raw = ''
  let tokens = 0
  let model = ''
  try {
    const llm = openAiCompatible({
      apiKey,
      ...(env('LLM_BASE_URL') ? { baseUrl: env('LLM_BASE_URL') as string } : {}),
      ...(env('LLM_MODEL') ? { model: env('LLM_MODEL') as string } : {}),
      deadlineMs: 20_000,
      onUsage: (u) => { tokens = u.total_tokens; model = u.model },
    })
    raw = await llm({ system, user, feature: 'sale_agent' })
  } catch (e) {
    const message = e instanceof LlmError || e instanceof Error ? e.message : 'llm failed'
    await logTechError(db, { level: 'error', scope: 'runtime', code: 'llm_error', message, client_id: agent.client_id, agent_id: agent.id, meta: { conversation_id: conv.id } })
    return err('llm_error', 502, 'Агент временно недоступен')
  }

  let reply = ''
  let chips: string[] = []
  let leadPrompt = false
  let actions: WidgetAction[] = []
  try {
    const parsed = parseJson<{ reply?: unknown; chips?: unknown; lead_prompt?: unknown; actions?: unknown }>(raw)
    reply = clip(parsed.reply, 1500)
    chips = Array.isArray(parsed.chips) ? parsed.chips.filter((c): c is string => typeof c === 'string').map((c) => clip(c, 40)).filter(Boolean).slice(0, 4) : []
    leadPrompt = parsed.lead_prompt === true
    actions = validateActions(parsed.actions, actionsAllowed, anchors)
  } catch {
    reply = clip(raw, 1500)
  }
  if (!reply) reply = 'Извините, не расслышал вопрос. Повторите, пожалуйста.'

  // Кредит списываем до сохранения ответа: при нехватке гость не получает бесплатный ответ.
  const charge = await chargeCredits(db, agent.id, limits.credits_per_message)
  if (!charge.ok) {
    await logTechError(db, {
      level: 'warning', scope: 'billing', code: 'charge_failed', message: charge.error,
      client_id: agent.client_id, agent_id: agent.id, meta: { conversation_id: conv.id },
    })
    return err('insufficient_credits', 402, 'Закончились кредиты')
  }

  await saveMessage(db, conv.id, 'assistant', reply, { chips, lead_prompt: leadPrompt, model: model || null, tokens })
  try {
    await db.from('sale_agent_conversations').update({
      messages_count: conv.messages_count + 2,
      last_message_at: new Date().toISOString(),
    }).eq('id', conv.id)
    await db.from('sale_agents').update({ last_seen_at: new Date().toISOString() }).eq('id', agent.id)
    await db.from('sale_agent_events').insert({ agent_id: agent.id, conversation_id: conv.id, kind: 'message', meta: { visitor_id: visitorId } })
  } catch {
    /* служебные поля не критичны */
  }

  await bumpUsage(db, agent, { messages: 1, credits: charge.charged, tokens })
  const after = charge.balance

  return {
    reply,
    chips: chips.length ? chips : buildChips(knowledge, langOf(agent)).slice(0, 3),
    conversation_id: conv.id,
    credits_left: after.total_left,
    lead_prompt: leadPrompt,
    actions,
  }
}

export type LeadInput = {
  visitor_id: string
  conversation_id: string | null
  name: string
  contact: string
  consent: boolean
  context: string | null
  page: string | null
  utm?: Record<string, unknown>
}

export type LeadResult = { lead_id: string; delivered: string[]; failed: string[] }

/** Заявка: сохраняем в БД и сразу отправляем в каналы клиента (в ST96 ничего не уходит). */
export async function createLead(db: Db, agent: PublicAgent, input: LeadInput): Promise<LeadResult | ApiError> {
  if (!input.consent) return err('consent_required', 400, 'Нужно согласие на обработку данных')
  const name = clip(input.name, 120)
  const contact = clip(input.contact, 160)
  if (!contact) return err('bad_request', 400, 'Укажите контакт')

  let conversationId: string | null = null
  if (input.conversation_id) {
    const { data } = await db
      .from('sale_agent_conversations')
      .select('id')
      .eq('id', input.conversation_id)
      .eq('agent_id', agent.id)
      .maybeSingle()
    conversationId = data?.id ?? null
  }

  const { data: lead, error } = await db.from('sale_agent_leads').insert({
    agent_id: agent.id,
    conversation_id: conversationId,
    name: name || null,
    contact: { raw: contact },
    contact_text: contact,
    context: clip(input.context, 1500) || null,
    source_page: clip(input.page, 500) || null,
    utm: input.utm && typeof input.utm === 'object' ? input.utm : {},
    consent_at: new Date().toISOString(),
  }).select('id, name, contact_text, context, source_page, created_at').single()

  if (error || !lead) {
    await logTechError(db, { level: 'error', scope: 'lead', code: 'lead_insert_failed', message: error?.message, client_id: agent.client_id, agent_id: agent.id })
    return err('internal_error', 500, 'Не удалось сохранить заявку')
  }

  try {
    await db.from('sale_agent_events').insert({ agent_id: agent.id, conversation_id: conversationId, kind: 'lead', meta: { visitor_id: clip(input.visitor_id, 80) } })
  } catch {
    /* событие не критично */
  }
  await bumpUsage(db, agent, { leads: 1 })

  const results: DeliveryResult[] = await deliverLead(db, {
    id: agent.id,
    client_id: agent.client_id,
    name: agent.name,
    site_url: agent.site_url,
    delivery: normalizeDelivery(agent.delivery, null),
    secrets_enc: await secretsEnc(db, agent.id),
  }, lead)

  return {
    lead_id: lead.id,
    delivered: results.filter((r) => r.status === 'sent' || r.status === 'pending').map((r) => r.channel),
    failed: results.filter((r) => r.status === 'failed').map((r) => r.channel),
  }
}

async function secretsEnc(db: Db, agentId: string): Promise<Record<string, unknown> | null> {
  const { data } = await db.from('sale_agents').select('secrets_enc').eq('id', agentId).maybeSingle()
  return (data?.secrets_enc as Record<string, unknown>) ?? null
}

/** События виджета: просмотр/открытие/закрытие. Не влияет на кредиты. */
export async function trackEvent(db: Db, agent: PublicAgent, kind: string, conversationId: string | null, meta: Record<string, unknown>): Promise<void> {
  const allowed = new Set(['view', 'open', 'click', 'close', 'message', 'lead'])
  if (!allowed.has(kind)) return
  try {
    let cid: string | null = null
    if (conversationId) {
      const { data } = await db.from('sale_agent_conversations').select('id').eq('id', conversationId).eq('agent_id', agent.id).maybeSingle()
      cid = data?.id ?? null
    }
    await db.from('sale_agent_events').insert({ agent_id: agent.id, conversation_id: cid, kind: kind === 'close' ? 'view' : kind, meta })
    if (kind === 'open') await db.from('sale_agents').update({ last_seen_at: new Date().toISOString() }).eq('id', agent.id)
  } catch {
    /* аналитика не критична */
  }
}
