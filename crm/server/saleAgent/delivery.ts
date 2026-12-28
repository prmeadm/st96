// Доставка заявок Sale AI-агента клиенту. ST96 их не получает: email (очередь писем),
// Telegram (чат клиента или его собственный бот), webhook на сайт клиента.
// Каждая попытка фиксируется в crm.sale_agent_deliveries, технические сбои — в sale_agent_errors.

import { env } from '../env'
import { openConfig } from '../paymentSecrets'
import { logTechError } from './errors'
import type { DeliveryConfig } from './settings'

type Db = any

export type DeliveryChannel = 'email' | 'telegram' | 'webhook'
export type DeliveryStatus = 'sent' | 'failed' | 'pending' | 'skipped'
export type DeliveryResult = { channel: DeliveryChannel; status: DeliveryStatus; error?: string }

export type AgentRow = {
  id: string
  client_id: string
  name: string | null
  site_url: string | null
  delivery: DeliveryConfig | null
  secrets_enc: Record<string, unknown> | null
}

export type LeadRow = {
  id: string | null
  name?: string | null
  contact_text?: string | null
  context?: string | null
  source_page?: string | null
  created_at?: string | null
}

/** Ключ шифрования секретов каналов: отдельный AGENT_SECRET, иначе общий PAYMENTS_SECRET. */
export function agentSecret(): string | null {
  return env('AGENT_SECRET') || env('PAYMENTS_SECRET') || null
}

async function readSecret(secretsEnc: Record<string, unknown> | null, name: string): Promise<string | null> {
  const key = agentSecret()
  if (!key) return null
  const payload = secretsEnc?.[name]
  if (typeof payload !== 'string') return null
  const cfg = await openConfig(payload, key)
  return cfg?.value ?? null
}

/** Расшифрованные секреты каналов; наружу (в браузер) не отдаются. */
export async function readChannelSecrets(agent: { secrets_enc: Record<string, unknown> | null }): Promise<{ telegram_bot_token: string | null; webhook_secret: string | null }> {
  return {
    telegram_bot_token: await readSecret(agent.secrets_enc, 'telegram_bot_token'),
    webhook_secret: await readSecret(agent.secrets_enc, 'webhook_secret'),
  }
}

/** Ключ API своей модели клиента (llm_api_key) из зашифрованных секретов агента. */
export async function readLlmKey(secretsEnc: Record<string, unknown> | null): Promise<string | null> {
  return readSecret(secretsEnc, 'llm_api_key')
}

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '')

/** HTML-экранирование значений, которые вводит посетитель: они подставляются в письмо без экранирования (`replaceVars`). */
function esc(v: string | null | undefined): string {
  const s = clean(v, 1500) ?? ''
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function leadText(agent: AgentRow, lead: LeadRow): string {
  const lines = [
    '🆕 Новая заявка с AI-агента' + (agent.name ? ' «' + clean(agent.name, 80) + '»' : ''),
    '',
    'Имя: ' + (clean(lead.name, 120) || '—'),
    'Контакт: ' + (clean(lead.contact_text, 160) || '—'),
  ]
  const ctx = clean(lead.context, 1200)
  if (ctx) lines.push('', 'Контекст диалога:', ctx)
  const page = clean(lead.source_page, 500)
  if (page) lines.push('', 'Страница: ' + page)
  lines.push('', 'Заявка сохранена в кабинете ST96.')
  return lines.join('\n')
}

export async function sendTelegram(token: string, chatId: string, threadId: string | null, text: string): Promise<DeliveryResult> {
  try {
    const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
        ...(threadId ? { message_thread_id: Number(threadId) } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    })
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string }
    if (res.ok && body.ok) return { channel: 'telegram', status: 'sent' }
    return { channel: 'telegram', status: 'failed', error: clean(body.description, 300) || 'telegram ' + res.status }
  } catch (e) {
    // Токен стоит в URL запроса — сетевые ошибки иногда несут его в тексте; в журнал он попасть не должен.
    const msg = (e instanceof Error ? e.message : 'network').split(token).join('***')
    return { channel: 'telegram', status: 'failed', error: clean(msg, 300) }
  }
}

async function signWebhook(body: string, secret: string | null): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-ST96-Event': 'lead' }
  if (!secret) return headers
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('')
  headers['X-ST96-Signature'] = 'sha256=' + hex
  return headers
}

async function sendWebhook(url: string, secret: string | null, agent: AgentRow, lead: LeadRow): Promise<DeliveryResult> {
  try {
    const payload = JSON.stringify({
      event: 'lead',
      agent: { id: agent.id, name: agent.name, site_url: agent.site_url },
      lead: {
        id: lead.id,
        name: lead.name ?? null,
        contact: lead.contact_text ?? null,
        context: lead.context ?? null,
        page: lead.source_page ?? null,
        created_at: lead.created_at ?? new Date().toISOString(),
      },
      sent_at: new Date().toISOString(),
    })
    const res = await fetch(url, {
      method: 'POST',
      headers: await signWebhook(payload, secret),
      body: payload,
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) return { channel: 'webhook', status: 'sent' }
    return { channel: 'webhook', status: 'failed', error: 'http ' + res.status }
  } catch (e) {
    return { channel: 'webhook', status: 'failed', error: clean(e instanceof Error ? e.message : 'network', 300) }
  }
}

async function queueEmail(db: Db, agent: AgentRow, address: string, lead: LeadRow): Promise<DeliveryResult> {
  try {
    const { error } = await db.from('email_outbox').insert({
      client_id: agent.client_id,
      to_email: address,
      template: 'agent_lead',
      status: 'queued',
      payload: {
        agent_name: clean(agent.name, 80) || 'AI-агент',
        site_url: clean(agent.site_url, 300),
        // значения посетителя экранируем: письмо подставляет их в HTML без экранирования
        lead_name: esc(lead.name),
        contact: esc(lead.contact_text),
        context: esc(lead.context),
        page: esc(lead.source_page),
        lead_id: lead.id,
      },
    })
    if (error) return { channel: 'email', status: 'failed', error: clean(error.message, 300) }
    return { channel: 'email', status: 'pending' }
  } catch (e) {
    return { channel: 'email', status: 'failed', error: clean(e instanceof Error ? e.message : 'email', 300) }
  }
}

/**
 * Отправить заявку во все включённые каналы. Каналы можно отфильтровать (тестовая отправка).
 * Возвращает результаты по каналам; заявка уже сохранена в sale_agent_leads.
 */
export async function deliverLead(
  db: Db,
  agent: AgentRow,
  lead: LeadRow,
  opts: { channels?: DeliveryChannel[] } = {},
): Promise<DeliveryResult[]> {
  const d = (agent.delivery ?? {}) as DeliveryConfig
  const wanted = (ch: DeliveryChannel) => !opts.channels || opts.channels.includes(ch)
  const results: DeliveryResult[] = []
  const text = leadText(agent, lead)
  let secrets: { telegram_bot_token: string | null; webhook_secret: string | null } | null = null
  const needSecrets = (d.telegram?.enabled && wanted('telegram')) || (d.webhook?.enabled && wanted('webhook'))
  if (needSecrets) secrets = await readChannelSecrets(agent)

  if (wanted('email') && d.email?.enabled && (d.email.addresses?.length ?? 0) > 0) {
    for (const address of d.email.addresses.slice(0, 5)) {
      const r = await queueEmail(db, agent, address, lead)
      results.push(r)
      await recordDelivery(db, agent, lead, r, address)
    }
  }

  if (wanted('telegram') && d.telegram?.enabled && d.telegram.chat_id) {
    let r: DeliveryResult
    if (!secrets?.telegram_bot_token) {
      r = { channel: 'telegram', status: 'failed', error: 'telegram_token_missing' }
    } else {
      r = await sendTelegram(secrets.telegram_bot_token, d.telegram.chat_id, d.telegram.thread_id ?? null, text)
    }
    results.push(r)
    await recordDelivery(db, agent, lead, r, d.telegram.chat_id)
    if (r.status === 'failed') {
      await logTechError(db, {
        level: 'warning', scope: 'delivery', code: 'telegram_failed', message: r.error,
        client_id: agent.client_id, agent_id: agent.id, lead_id: lead.id,
      })
    }
  }

  if (wanted('webhook') && d.webhook?.enabled && d.webhook.url) {
    const r = await sendWebhook(d.webhook.url, secrets?.webhook_secret ?? null, agent, lead)
    results.push(r)
    await recordDelivery(db, agent, lead, r, d.webhook.url)
    if (r.status === 'failed') {
      await logTechError(db, {
        level: 'warning', scope: 'delivery', code: 'webhook_failed', message: r.error,
        client_id: agent.client_id, agent_id: agent.id, lead_id: lead.id,
      })
    }
  }

  if (!results.length) {
    await logTechError(db, {
      level: 'info', scope: 'delivery', code: 'no_channels', message: 'Каналы доставки не настроены',
      client_id: agent.client_id, agent_id: agent.id, lead_id: lead.id,
    })
  }

  // Статус заявки: доставлена, если хотя бы один канал принял (email — поставлен в очередь).
  const sent = results.filter((r) => r.status === 'sent').length
  const pending = results.filter((r) => r.status === 'pending').length
  try {
    if (sent || pending) {
      await db.from('sale_agent_leads').update({
        status: 'sent',
        sent_to: results.filter((r) => r.status === 'sent' || r.status === 'pending').map((r) => r.channel).join(','),
      }).eq('id', lead.id)
    }
  } catch {
    /* статус заявки не критичен */
  }
  return results
}

async function recordDelivery(db: Db, agent: AgentRow, lead: LeadRow, r: DeliveryResult, target: string | null): Promise<void> {
  try {
    await db.from('sale_agent_deliveries').insert({
      agent_id: agent.id,
      lead_id: lead.id,
      channel: r.channel,
      target: clean(target, 300),
      status: r.status === 'pending' ? 'pending' : r.status,
      attempts: r.status === 'failed' ? 1 : 0,
      last_error: r.error ? clean(r.error, 500) : null,
      sent_at: r.status === 'sent' ? new Date().toISOString() : null,
    })
  } catch {
    /* журнал доставки не должен ломать отправку */
  }
}
