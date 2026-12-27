/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { openConfig, sanitizeConfig } from '../../crm/server/paymentSecrets.js'
import { bankPaymentMatches, mapBankStatus, paymentStatus, type AcquiringConfig } from '../../crm/server/acquiring.js'
import { confirmOrderPaid } from '../../crm/server/paymentConfirm.js'
import { notifyPaymentReceived } from '../../crm/server/notifyAdmins.js'

export const config = { runtime: 'edge' }

type Db = any

const ok = () => new Response('OK', { status: 200, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } })

/**
 * Колбэк банка о смене статуса платежа. Телу запроса не доверяем: берём из него только
 * mdOrder (идентификатор платежа), а статус перепроверяем запросом к банку от нашего имени.
 */
export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return ok()
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const secret = process.env.PAYMENTS_SECRET || ''

  const q = new URL(req.url).searchParams
  let mdOrder = q.get('mdOrder') || q.get('orderId') || ''
  if (!mdOrder && req.method === 'POST') {
    try {
      const raw = await req.text()
      const form = new URLSearchParams(raw)
      mdOrder = form.get('mdOrder') || form.get('orderId') || ''
      if (!mdOrder && raw.trim().startsWith('{')) {
        const parsed = JSON.parse(raw) as Record<string, unknown>
        mdOrder = String(parsed.mdOrder ?? parsed.orderId ?? '')
      }
    } catch {
      /* тело не разобрали — просто ответим OK, банк повторит */
    }
  }
  if (!mdOrder) return ok()

  const { data: row } = await db
    .from('payments')
    .select('id, status, mode, md_order_id, order_id, amount_minor, currency, error_code')
    .eq('md_order_id', mdOrder)
    .maybeSingle()
  if (!row) return ok()
  if (row.status === 'paid' || row.status === 'failed') return ok()

  const { data: s } = await db.from('payment_settings').select('mode, test_config, live_config_enc').eq('id', true).maybeSingle()
  if (!s) return ok()
  const mode = (row.mode === 'live' ? 'live' : 'test') as 'test' | 'live'
  const raw = mode === 'live' ? await openConfig(s.live_config_enc, secret) : sanitizeConfig(s.test_config)
  if (!raw) return ok()
  const cfg: AcquiringConfig = {
    baseUrl: raw.api_base_url || '',
    userName: raw.api_login || '',
    password: raw.password || '',
    mode,
  }
  if (!/^https:\/\/[a-z0-9.-]+/i.test(cfg.baseUrl)) return ok()

  const st = await paymentStatus(cfg, mdOrder)
  if (!st.ok) return ok()
  const next = mapBankStatus(st.bankStatus)
  if (next === 'registered') return ok()
  if (next === 'paid' && !bankPaymentMatches(row, st)) {
    // Сумма/валюта из банка не совпадает с нашим платежом: не активируем заказ,
    // фиксируем инцидент и один раз уведомляем админов.
    const mismatch = 'ВНИМАНИЕ: банк подтвердил платёж, но сумма/валюта не совпадает с платежом в кабинете. Автоактивация не выполнена — проверьте платёж в банке вручную.'
    await db.from('payments').update({
      bank_status: st.bankStatus,
      error_code: 'amount_mismatch',
      error_message: 'bank amount/currency does not match payment',
      updated_at: new Date().toISOString(),
    }).eq('id', row.id)
    if (row.error_code !== 'amount_mismatch') await notifyPaymentReceived(db, row.order_id, mismatch)
    return ok()
  }
  const patch: Record<string, unknown> = { status: next, bank_status: st.bankStatus, updated_at: new Date().toISOString() }
  if (next === 'paid') {
    patch.paid_at = new Date().toISOString()
    patch.error_code = null
    patch.error_message = null
  }
  await db.from('payments').update(patch).eq('id', row.id)
  if (next === 'paid') await confirmOrderPaid(db, row.order_id)
  if (next === 'paid') await notifyPaymentReceived(db, row.order_id)
  return ok()
}