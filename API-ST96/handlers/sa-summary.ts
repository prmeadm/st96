/// <reference types="node" />
// Ежедневная сводка работы Sale AI-агентов в каналы клиентов (Telegram-бот / email).
// Вызывается pg_cron (net.http_post) раз в сутки — по образцу /api/jobs: эндпоинт
// «безопасно открыт», ничего не принимает на вход и только рассылает сводки по
// включённым каналам самих клиентов (docs/SALE-AGENT-MODULE.md §3, доставка заявок).
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { runDailySummaries } from '../../crm/server/saleAgent/summary.js'

export const config = { runtime: 'edge' }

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

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

export default async function handler(req: Request) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const db = adminDb()
  if (!db) return json({ ok: false, error: 'not_configured' }, 503)
  try {
    const result = await runDailySummaries(db)
    return json({ ok: true, ...result })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'server_error'
    console.error('sa-summary failed:', message)
    return json({ ok: false, error: 'server_error' }, 500)
  }
}
