// Периодическая сводка работы Sale AI-агента в каналы клиента (Telegram-бот / email).
// Запускается ежедневным cron (pg_cron → /api/sa-summary). «Заявка + периодическая сводка»
// (docs/SALE-AGENT-MODULE.md, доставка заявок и уведомления о работе агента).
//
// Заявки и сводка идут в одни и те же каналы из `delivery`; флаг `delivery.summary.enabled`
// включает сводку, `delivery.summary.interval` — daily | weekly (weekly шлётся по понедельникам).

import { getBalance } from './balance'
import { readChannelSecrets, sendTelegram } from './delivery'
import type { DeliveryResult } from './delivery'
import { logTechError } from './errors'
import { loadProductSettings, normalizeConfig, normalizeDelivery } from './settings'

type Db = any

type SummaryAgent = {
  id: string
  client_id: string
  project_id: string | null
  name: string | null
  site_url: string | null
  status: string
  config: unknown
  delivery: unknown
  secrets_enc: Record<string, unknown> | null
}

export type SummaryStats = {
  conversations: number
  messages: number
  leads: number
  credits_used: number
  credits_left: number
}

const toInt = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Окно сводки по интервалу: daily — сутки, weekly — 7 дней. */
export function summarySince(interval: 'daily' | 'weekly', now = new Date()): Date {
  return new Date(now.getTime() - (interval === 'weekly' ? 7 : 1) * 86400_000)
}

/** Слать ли сводку сегодня: weekly — только по понедельникам (UTC). */
export function shouldSendSummary(interval: 'daily' | 'weekly', now = new Date()): boolean {
  if (interval === 'daily') return true
  return now.getUTCDay() === 1
}

/** Статистика агента за окно: диалоги, сообщения, заявки, расход кредитов. */
export async function collectSummaryStats(db: Db, agentId: string, since: Date): Promise<SummaryStats> {
  const sinceDay = since.toISOString().slice(0, 10)
  const [convsRes, usageRes, balance] = await Promise.all([
    db.from('sale_agent_conversations')
      .select('id', { count: 'exact', head: true })
      .eq('agent_id', agentId)
      .gte('last_message_at', since.toISOString()),
    db.from('sale_agent_usage')
      .select('messages, leads, credits')
      .eq('agent_id', agentId)
      .gte('period_start', sinceDay)
      .limit(200),
    getBalance(db, agentId).catch(() => null),
  ])
  let messages = 0
  let leads = 0
  let creditsUsed = 0
  for (const u of (usageRes.data ?? []) as { messages?: number | null; leads?: number | null; credits?: number | null }[]) {
    messages += toInt(u.messages)
    leads += toInt(u.leads)
    creditsUsed += toInt(u.credits)
  }
  return {
    conversations: toInt(convsRes.count),
    messages,
    leads,
    credits_used: creditsUsed,
    credits_left: balance?.total_left ?? 0,
  }
}

/** Текст сводки (RU/EN по языку агента). */
export function buildSummaryText(
  agent: { name?: string | null; site_url?: string | null },
  stats: SummaryStats,
  lang: 'ru' | 'en',
  interval: 'daily' | 'weekly',
): string {
  const name = clean(agent.name, 80) || (lang === 'en' ? 'AI agent' : 'AI-агент')
  const site = clean(agent.site_url, 300)
  if (lang === 'en') {
    const period = interval === 'weekly' ? 'Last 7 days' : 'Last 24 hours'
    const lines = [
      '📊 ' + name + ' — work summary',
      period + (site ? ' · ' + site : ''),
      '',
      'Conversations: ' + stats.conversations,
      'Messages: ' + stats.messages,
      'New leads: ' + stats.leads,
      'Credits spent: ' + stats.credits_used,
      'Credits left: ' + stats.credits_left,
      '',
      'Details in the ST96 cabinet.',
    ]
    return lines.join('\n')
  }
  const period = interval === 'weekly' ? 'За последние 7 дней' : 'За последние 24 часа'
  return [
    '📊 Сводка работы AI-агента «' + name + '»',
    period + (site ? ' · ' + site : ''),
    '',
    'Диалогов: ' + stats.conversations,
    'Сообщений: ' + stats.messages,
    'Новых заявок: ' + stats.leads,
    'Потрачено кредитов: ' + stats.credits_used,
    'Осталось кредитов: ' + stats.credits_left,
    '',
    'Подробнее в кабинете ST96.',
  ].join('\n')
}

/** Отправить сводку во включённые каналы клиента (Telegram-бот и/или email). */
export async function deliverSummary(db: Db, agent: SummaryAgent, text: string): Promise<DeliveryResult[]> {
  const d = normalizeDelivery(agent.delivery, null)
  const lang = normalizeConfig(agent.config, null).lang
  const results: DeliveryResult[] = []

  if (d.telegram?.enabled && d.telegram.chat_id) {
    const secrets = await readChannelSecrets(agent)
    if (!secrets.telegram_bot_token) {
      results.push({ channel: 'telegram', status: 'failed', error: 'telegram_token_missing' })
    } else {
      const r = await sendTelegram(secrets.telegram_bot_token, d.telegram.chat_id, d.telegram.thread_id ?? null, text)
      results.push(r)
      if (r.status === 'failed') {
        await logTechError(db, { level: 'warning', scope: 'summary', code: 'telegram_failed', message: r.error, client_id: agent.client_id, agent_id: agent.id })
      }
    }
  }

  if (d.email?.enabled && (d.email.addresses?.length ?? 0) > 0) {
    for (const address of d.email.addresses.slice(0, 5)) {
      const r = await queueSummaryEmail(db, agent, address, text, lang)
      results.push(r)
    }
  }

  return results
}

async function queueSummaryEmail(db: Db, agent: SummaryAgent, address: string, text: string, lang: 'ru' | 'en'): Promise<DeliveryResult> {
  try {
    const { error } = await db.from('email_outbox').insert({
      client_id: agent.client_id,
      to_email: address,
      template: 'agent_summary',
      status: 'queued',
      payload: {
        agent_name: clean(agent.name, 80) || (lang === 'en' ? 'AI agent' : 'AI-агент'),
        site_url: clean(agent.site_url, 300),
        summary_text: text,
      },
    })
    if (error) return { channel: 'email', status: 'failed', error: clean(error.message, 300) }
    return { channel: 'email', status: 'pending' }
  } catch (e) {
    return { channel: 'email', status: 'failed', error: clean(e instanceof Error ? e.message : 'email', 300) }
  }
}

/** Пройти по активным агентам с включённой сводкой и разослать. Идемпотентно (ежедневный cron). */
export async function runDailySummaries(db: Db, now = new Date()): Promise<{ agents: number; delivered: number; skipped: number }> {
  // Глобальный выключатель функции в панели продукта: summary=false — сводки не шлём.
  const product = await loadProductSettings(db)
  if (!product.features.summary) return { agents: 0, delivered: 0, skipped: 0 }
  const { data } = await db
    .from('sale_agents')
    .select('id, client_id, project_id, name, site_url, status, config, delivery, secrets_enc')
    .neq('status', 'paused')
    .limit(500)
  const rows = (data ?? []) as SummaryAgent[]
  if (!rows.length) return { agents: 0, delivered: 0, skipped: 0 }

  const projectIds = Array.from(new Set(rows.map((a) => a.project_id).filter((id): id is string => !!id)))
  const activeProjects = new Set<string>()
  if (projectIds.length) {
    const { data: periods } = await db
      .from('package_periods')
      .select('project_id, packages!inner(kind)')
      .in('project_id', projectIds)
      .eq('status', 'active')
      .eq('packages.kind', 'agent')
      .gt('period_end', now.toISOString())
    for (const p of (periods ?? []) as { project_id: string }[]) activeProjects.add(p.project_id)
  }

  let delivered = 0
  let skipped = 0
  for (const agent of rows) {
    const delivery = normalizeDelivery(agent.delivery, null)
    if (!delivery.summary.enabled) continue
    if (!shouldSendSummary(delivery.summary.interval, now)) { skipped++; continue }
    if (agent.project_id && !activeProjects.has(agent.project_id)) continue
    const lang = normalizeConfig(agent.config, null).lang
    try {
      const stats = await collectSummaryStats(db, agent.id, summarySince(delivery.summary.interval, now))
      const text = buildSummaryText(agent, stats, lang, delivery.summary.interval)
      const results = await deliverSummary(db, agent, text)
      if (results.some((r) => r.status === 'sent' || r.status === 'pending')) delivered++
    } catch (e) {
      await logTechError(db, { level: 'error', scope: 'summary', code: 'summary_failed', message: e instanceof Error ? e.message : 'summary failed', client_id: agent.client_id, agent_id: agent.id })
    }
  }
  return { agents: rows.length, delivered, skipped }
}
