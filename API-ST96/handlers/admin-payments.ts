/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { requireAdmin, json } from '../../crm/server/adminAuth.js'
import { configKeys, openConfig, sanitizeConfig, sealConfig } from '../../crm/server/paymentSecrets.js'

export const config = { runtime: 'edge' }

type Db = any

const MODES = ['test', 'live'] as const
type Mode = (typeof MODES)[number]

/** Email администратора из уже проверенного токена — только для аудита «кто изменил». */
function adminEmail(req: Request): string | null {
  const raw = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const part = raw.split('.')[1]
  if (!part) return null
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : ''
    const payload = JSON.parse(atob(b64 + pad)) as { email?: unknown }
    return typeof payload.email === 'string' ? payload.email.slice(0, 120) : null
  } catch {
    return null
  }
}

type Row = {
  provider: string
  mode: Mode
  test_config: Record<string, string> | null
  live_config_enc: string | null
  live_configured: boolean
  live_updated_at: string | null
  updated_by: string | null
  updated_at: string
}

/** Настройки приёма оплаты для админки: тестовые доступы открыто, боевые — только факт настройки. */
export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 503)
  const denied = await requireAdmin(req, url, key, ['owner'])
  if (denied) return denied

  const secret = process.env.PAYMENTS_SECRET || ''
  const secretConfigured = secret.length >= 16
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const action = new URL(req.url).searchParams.get('action') || 'get'

  const load = async (): Promise<Row | null> => {
    const { data } = await db
      .from('payment_settings')
      .select('provider, mode, test_config, live_config_enc, live_configured, live_updated_at, updated_by, updated_at')
      .eq('id', true)
      .maybeSingle()
    return (data as Row | null) ?? null
  }

  const actor = adminEmail(req)
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await db
      .from('payment_settings')
      .update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor })
      .eq('id', true)
    return error
  }

  if (req.method === 'GET' || action === 'get') {
    const row = await load()
    if (!row) return json({ error: 'not_configured' }, 503)
    // Имена заполненных боевых полей (без значений) — их безопасно показать администратору.
    const liveCfg = row.live_config_enc && secretConfigured ? await openConfig(row.live_config_enc, secret) : null
    const liveKeys = liveCfg ? configKeys(liveCfg) : []
    return json({
      provider: row.provider,
      mode: row.mode,
      test: sanitizeConfig(row.test_config),
      live: {
        configured: row.live_configured,
        updated_at: row.live_updated_at,
        updated_by: row.updated_by ?? null,
        // healthy=false: доступы сохранены, но текущим ключом не читаются (например, сменили секрет)
        healthy: !!liveCfg,
        keys: liveKeys,
      },
      secretConfigured,
    })
  }

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let body: Record<string, unknown> = {}
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    /* пустое тело */
  }

  if (action === 'save_test') {
    const cfg = sanitizeConfig(body.config)
    if (!Object.keys(cfg).length) return json({ error: 'empty_config' }, 400)
    const error = await save({ test_config: cfg })
    if (error) return json({ error: 'save_failed' }, 500)
    return json({ ok: true, test: cfg })
  }

  if (action === 'save_live') {
    if (!secretConfigured) return json({ error: 'secret_not_configured' }, 400)
    const cfg = sanitizeConfig(body.config)
    if (!Object.keys(cfg).length) return json({ error: 'empty_config' }, 400)
    const sealed = await sealConfig(cfg, secret)
    const error = await save({ live_config_enc: sealed, live_configured: true, live_updated_at: new Date().toISOString() })
    if (error) return json({ error: 'save_failed' }, 500)
    return json({ ok: true, live: { configured: true, keys: configKeys(cfg) } })
  }

  if (action === 'set_mode') {
    const mode = String(body.mode || '')
    if (!MODES.includes(mode as Mode)) return json({ error: 'bad_mode' }, 400)
    if (mode === 'live') {
      const row = await load()
      if (!row?.live_configured || !secretConfigured) return json({ error: 'live_not_configured' }, 400)
      // Защита от ротации PAYMENTS_SECRET: сохранённый блоб должен читаться текущим ключом.
      const readable = row.live_config_enc ? await openConfig(row.live_config_enc, secret) : null
      if (!readable) return json({ error: 'live_credentials_unreadable' }, 400)
    }
    const error = await save({ mode })
    if (error) return json({ error: 'save_failed' }, 500)
    return json({ ok: true, mode })
  }

  if (action === 'clear_live') {
    const error = await save({ live_config_enc: null, live_configured: false, live_updated_at: null, mode: 'test' })
    if (error) return json({ error: 'save_failed' }, 500)
    return json({ ok: true })
  }

  return json({ error: 'unknown_action' }, 400)
}