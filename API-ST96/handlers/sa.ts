/// <reference types="node" />
// Публичный API Sale AI-агента для виджета на сайте клиента.
// CORS открыт: скрипт встраивается на любой домен клиента, авторизация — публичным ключом.
// В ST96 заявки не уходят: доставка только в каналы клиента (docs/SALE-AGENT-MODULE.md §3–4).
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { agentByKey, chat, createLead, publicConfig, trackEvent } from '../../crm/server/saleAgent/chat.js'
import { logTechError } from '../../crm/server/saleAgent/errors.js'
import { originAllowed, siteHost } from '../../crm/server/saleAgent/origin.js'
import { clientIpFromHeaders } from '../../crm/server/saleAgent/rateLimit.js'
import { challengeGate } from '../../crm/server/saleAgent/challenge.js'

export const config = { runtime: 'edge' }

const MAX_BODY = 32 * 1024

// Origin отражаем (а не '*') и разрешаем credentials: иначе браузер не примет
// cookie-pass sa_pass на 24 часа. Ключ sa_… и так публичный, а Origin для chat
// проверяется отдельно в originAllowed; токен pass привязан к агенту, visitor_id и IP.
const corsFor = (req: Request): Record<string, string> => ({
  'Access-Control-Allow-Origin': req.headers.get('origin') || '*',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
})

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

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Значение cookie по имени (без сторонних библиотек). */
const cookieValue = (cookie: string | null, name: string): string => {
  if (!cookie) return ''
  for (const part of cookie.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    if (part.slice(0, i).trim() === name) {
      const raw = part.slice(i + 1).trim()
      try { return decodeURIComponent(raw) } catch { return raw }
    }
  }
  return ''
}

/** Тот же visitor_id, что нормализует chat(): без управляющих символов, до 80, иначе 'anon'. */
const cleanVisitor = (v: unknown): string => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) : ''
  return s || 'anon'
}

export default async function handler(req: Request) {
  const cors = corsFor(req)
  const json = (d: unknown, s = 200, extra?: Record<string, string>) =>
    new Response(JSON.stringify(d), {
      status: s,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors, ...(extra || {}) },
    })
  const fail = (code: string, status: number, message: string, retryAfter?: number) =>
    json(
      { ok: false, error: code, code, message, ...(retryAfter ? { retry_after: retryAfter } : {}) },
      status,
      retryAfter ? { 'Retry-After': String(retryAfter) } : undefined,
    )
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

  const url = new URL(req.url)
  const action = url.searchParams.get('action') || 'config'
  const db = adminDb()
  if (!db) return fail('not_configured', 503, 'Service is not configured')

  try {
    if (action === 'config' && req.method === 'GET') {
      const agent = await agentByKey(db, url.searchParams.get('key') || '')
      if (!agent) return fail('bad_key', 404, 'Unknown agent key')
      return json(await publicConfig(db, agent))
    }

    if (req.method !== 'POST') return fail('method_not_allowed', 405, 'Method not allowed')

    const rawText = await req.text()
    if (new TextEncoder().encode(rawText).length > MAX_BODY) return fail('too_large', 413, 'Request is too large')
    let body: Record<string, unknown> = {}
    try {
      body = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {}
    } catch {
      return fail('bad_json', 400, 'Invalid JSON')
    }

    const key = typeof body.key === 'string' ? body.key : url.searchParams.get('key') || ''
    const agent = await agentByKey(db, key)
    if (!agent) return fail('bad_key', 404, 'Unknown agent key')

    if (action === 'config') return json(await publicConfig(db, agent))

    // Всё, что стоит кредитов или отдаёт данные клиента, — только со своего домена клиента.
    if (!originAllowed(agent.site_url, req.headers.get('origin'))) {
      const host = siteHost(agent.site_url)
      return fail(
        'domain_not_allowed',
        403,
        host ? `Виджет работает только на сайте ${host}` : 'Укажите адрес сайта в карточке продукта — без него виджет не работает',
      )
    }

    if (action === 'chat') {
      if (agent.status === 'paused') return fail('agent_paused', 403, 'Agent is paused')
      const ip = clientIpFromHeaders((name) => req.headers.get(name))
      const visitorId = cleanVisitor(body.visitor_id)
      // Челлендж перед первым сообщением с нового IP/visitor_id: pass на 24 часа
      // (cookie или тело запроса) либо решение PoW; иначе новый challenge.
      const secret = process.env.SA_CHALLENGE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
      const pow = body.pow && typeof body.pow === 'object' ? (body.pow as { token?: unknown; nonce?: unknown }) : null
      const gate = await challengeGate(secret, {
        agentId: agent.id,
        visitorId,
        ip,
        pass: (typeof body.pass === 'string' && body.pass) || cookieValue(req.headers.get('cookie'), 'sa_pass'),
        pow,
        difficulty: Number(process.env.SA_POW_DIFFICULTY) || undefined,
      })
      if (!gate.ok) {
        return json(
          { ok: false, error: 'challenge_required', code: 'challenge_required', message: 'Подтвердите, что вы не робот', challenge: gate.challenge },
          403,
        )
      }
      const passHeaders: Record<string, string> = gate.passToken
        ? { 'Set-Cookie': `sa_pass=${gate.passToken}; Max-Age=86400; Path=/; Secure; HttpOnly; SameSite=None` }
        : {}
      const passBody = gate.passToken ? { pass: gate.passToken } : {}
      const res = await chat(db, agent, {
        visitor_id: visitorId,
        conversation_id: str(body.conversation_id, 64) || null,
        page: str(body.page, 500) || null,
        anchors: Array.isArray(body.anchors) ? (body.anchors as unknown[]).filter((a): a is string => typeof a === 'string').slice(0, 40) : [],
        messages: Array.isArray(body.messages) ? (body.messages as { role: string; content: string }[]) : [],
        ip,
      })
      if ('code' in res) {
        return json(
          { ok: false, error: res.code, code: res.code, message: res.message, ...(res.retryAfter ? { retry_after: res.retryAfter } : {}), ...passBody },
          res.status,
          { ...(res.retryAfter ? { 'Retry-After': String(res.retryAfter) } : {}), ...passHeaders },
        )
      }
      return json({ ok: true, ...res, ...passBody }, 200, passHeaders)
    }

    if (action === 'lead') {
      const res = await createLead(db, agent, {
        visitor_id: str(body.visitor_id, 80),
        conversation_id: str(body.conversation_id, 64) || null,
        name: str(body.name, 120),
        contact: str(body.contact, 160),
        consent: body.consent === true,
        context: str(body.context, 1500) || null,
        page: str(body.page, 500) || null,
        utm: body.utm && typeof body.utm === 'object' ? (body.utm as Record<string, unknown>) : {},
      })
      if ('code' in res) return fail(res.code, res.status, res.message)
      return json({ ok: true, ...res })
    }

    if (action === 'event') {
      await trackEvent(db, agent, str(body.type, 20), str(body.conversation_id, 64) || null, {
        visitor_id: str(body.visitor_id, 80),
        page: str(body.page, 500),
        ...(typeof body.action === 'string' && body.action ? { action: str(body.action, 20) } : {}),
      })
      return json({ ok: true })
    }

    return fail('bad_action', 400, 'Unknown action')
  } catch (e) {
    const message = e instanceof Error ? e.message : 'server_error'
    await logTechError(db, { level: 'error', scope: 'api', code: 'sa_unhandled', message })
    return fail('server_error', 500, 'Request failed')
  }
}
