/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { readSession } from '../../crm/server/authSession.js'
import { openConfig, sanitizeConfig } from '../../crm/server/paymentSecrets.js'
import { bankPaymentMatches, mapBankStatus, paymentStatus, registerPayment, toMinor, type AcquiringConfig } from '../../crm/server/acquiring.js'
import { confirmOrderPaid } from '../../crm/server/paymentConfirm.js'
import { notifyPaymentReceived } from '../../crm/server/notifyAdmins.js'
import { publicOrigin, publicUrl } from '../../crm/server/publicUrl.js'

export const config = { runtime: 'edge' }

type Db = any

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

const MIN_MINOR = 100 // 1.00 BYN — меньше банк не принимает
const MAX_MINOR = 1_000_000 // 10 000 BYN за один платёж

/** Настройки эквайринга из админки: тестовый конфиг как есть, боевой — расшифровываем.
 *  forceMode нужен для проверки старого платежа: банк спрашиваем в том контуре, где платёж создан. */
async function acquiringConfig(db: Db, secret: string, forceMode?: 'test' | 'live'): Promise<{ cfg: AcquiringConfig; mode: 'test' | 'live' } | null> {
  const { data } = await db
    .from('payment_settings')
    .select('mode, test_config, live_config_enc')
    .eq('id', true)
    .maybeSingle()
  if (!data) return null
  const mode = forceMode ?? (data.mode === 'live' ? 'live' : 'test')
  const raw = mode === 'live' ? await openConfig(data.live_config_enc, secret) : sanitizeConfig(data.test_config)
  if (!raw) return null
  const baseUrl = raw.api_base_url || ''
  const userName = raw.api_login || ''
  const password = raw.password || ''
  if (!/^https:\/\/[a-z0-9.-]+/i.test(baseUrl) || !userName || !password) return null
  return { cfg: { baseUrl, userName, password, mode }, mode }
}

export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 503)
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const action = new URL(req.url).searchParams.get('action') || 'start'
  const secret = process.env.PAYMENTS_SECRET || ''

  // Возврат с платёжной страницы: переадресуем до проверки сессии — она могла истечь, пока клиент платил.
  if (action === 'return') {
    const sp = new URL(req.url).searchParams
    const id = sp.get('id') || ''
    const failed = sp.get('failed') === '1'
    const target = '/cabinet?payment=' + encodeURIComponent(id) + (failed ? '&payment_failed=1' : '')
    // Абсолютный боевой домен: старые платежи могли зарегистрировать возврат на *.vercel.app
    return Response.redirect(publicUrl(req, target), 303)
  }

  const session = await readSession(req)
  if (!session) return json({ error: 'auth_required' }, 401)
  const { data: account } = await db
    .from('client_accounts')
    .select('client_id')
    .eq('user_id', session.user.id)
    .maybeSingle()
  const clientId = (account?.client_id as string | undefined) ?? null
  if (!clientId) return json({ error: 'no_account' }, 403)

  if (action === 'start') {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      /* пустое тело */
    }
    const amount = toMinor(body.amount)
    if (!amount || amount < MIN_MINOR || amount > MAX_MINOR) return json({ error: 'bad_amount' }, 400)

    const settings = await acquiringConfig(db, secret)
    if (!settings) return json({ error: 'provider_not_configured' }, 503)

    const orderId = typeof body.orderId === 'string' ? body.orderId : null
    // Заказ должен принадлежать этому клиенту — иначе можно привязать чужой заказ к своему платежу.
    let description = typeof body.description === 'string' ? body.description.slice(0, 200) : 'Оплата услуг ST96'
    if (orderId) {
      const { data: order } = await db
        .from('orders')
        .select('client_id, number, payer_type, status, amount')
        .eq('id', orderId)
        .maybeSingle()
      if (!order || order.client_id !== clientId) return json({ error: 'order_not_found' }, 404)
      // Оплата принимается только за неистекший/неаннулированный заказ: иначе деньги
      // списываются без активации (истёкший заказ RPC не подтвердит).
      if ((order as { status?: string }).status !== 'pending_payment') return json({ error: 'order_not_payable' }, 409)
      // Онлайн-эквайринг — только для физлиц; юрлица платят по счёту на расчётный счёт (подтверждает админ вручную).
      if ((order as { payer_type?: string }).payer_type !== 'individual') return json({ error: 'legal_pays_by_invoice' }, 422)
      // Сумма платежа должна точно совпадать с суммой заказа (не меньше и не больше):
      // иначе банк подтвердит платёж, который не закроет заказ, либо клиент переплатит.
      const orderMinor = Math.round(Number((order as { amount?: number }).amount ?? 0) * 100)
      if (!Number.isFinite(orderMinor) || amount !== orderMinor) {
        return json({ error: 'amount_mismatch', orderAmountMinor: orderMinor }, 400)
      }
      // На платёжной странице показываем, за что именно платит клиент (позиции заказа).
      const { data: items } = await db.from('order_items').select('title').eq('order_id', orderId)
      const titles = ((items ?? []) as { title: string | null }[]).map((i) => i.title).filter((t): t is string => !!t).slice(0, 6)
      if (titles.length) {
        description = ('Заказ ' + (order as { number?: string }).number + ': ' + titles.join(', ')).slice(0, 200)
      }
    }

    // Ключ идемпотентности храним с префиксом client_id: чужой клиент не может прочитать
    // или освободить наш платёж, подобрав тот же ключ (раньше ключ был глобальным).
    const rawIdem = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.slice(0, 80) : null
    const idem = rawIdem ? clientId + ':' + rawIdem : null
    if (rawIdem) {
      type ExistingPayment = { id: string; status: string; form_url: string | null; amount_minor: number; order_id: string | null }
      let existing: ExistingPayment | null = null
      // Сначала новый (namespaced) ключ; затем старый ключ без префикса — только своего клиента (совместимость).
      for (const key of idem ? [idem, rawIdem] : [rawIdem]) {
        const { data } = await db
          .from('payments')
          .select('id, status, form_url, amount_minor, order_id')
          .eq('client_id', clientId)
          .eq('idempotency_key', key)
          .maybeSingle()
        if (data) { existing = data as ExistingPayment; break }
      }
      if (existing) {
        // Ключ должен соответствовать тому же заказу и сумме — иначе это не повторный клик.
        if (existing.order_id !== orderId || Number(existing.amount_minor) !== amount) {
          return json({ error: 'idempotency_conflict' }, 409)
        }
        // Уже есть готовая ссылка — отдаём её (повторный клик по «Оплатить» не плодит заказы в банке).
        // Неудачный/отменённый платёж не переиспользуем: ключ освобождаем и создаём новый.
        if (existing.form_url && !['failed', 'canceled', 'refunded'].includes(existing.status)) {
          return json({ id: existing.id, url: existing.form_url, status: existing.status })
        }
        // Прошлая попытка не дала ссылку (упала/отменена) — освобождаем ключ, чтобы клиент мог повторить.
        const clearRes = await db
          .from('payments')
          .update({ idempotency_key: null })
          .eq('id', existing.id)
          .eq('client_id', clientId)
        if (clearRes.error) return json({ error: 'retry_failed', message: 'Не удалось освободить предыдущий платёж, попробуйте ещё раз' }, 500)
      }
    }
    const { data: created, error } = await db
      .from('payments')
      .insert({
        client_id: clientId,
        order_id: orderId,
        provider: 'alfabank',
        mode: settings.mode,
        amount_minor: amount,
        currency: 'BYN',
        description,
        status: 'created',
        idempotency_key: idem,
      })
      .select('id')
      .single()
    if (error || !created) return json({ error: 'insert_failed' }, 500)

    const origin = publicOrigin(req)
    const res = await registerPayment(settings.cfg, {
      orderNumber: 'ST96-' + String(created.id).replace(/-/g, '').slice(0, 18),
      amountMinor: amount,
      currency: 'BYN',
      returnUrl: origin + '/api/pay?action=return&id=' + created.id,
      failUrl: origin + '/api/pay?action=return&id=' + created.id + '&failed=1',
      description,
    })
    if (!res.ok) {
      await db.from('payments').update({ status: 'failed', error_code: res.errorCode, error_message: res.errorMessage, updated_at: new Date().toISOString() }).eq('id', created.id)
      return json({ error: 'bank_rejected', code: res.errorCode, message: res.errorMessage }, 502)
    }
    await db
      .from('payments')
      .update({ status: 'registered', md_order_id: res.mdOrder, form_url: res.formUrl, updated_at: new Date().toISOString() })
      .eq('id', created.id)
    return json({ id: created.id, url: res.formUrl, status: 'registered' })
  }

  if (action === 'status') {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    let body: Record<string, unknown> = {}
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      /* пустое тело */
    }
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) return json({ error: 'bad_id' }, 400)
    const { data: row } = await db
      .from('payments')
      .select('id, status, mode, md_order_id, amount_minor, currency, order_id, error_code')
      .eq('id', id)
      .eq('client_id', clientId)
      .maybeSingle()
    if (!row) return json({ error: 'not_found' }, 404)
    if (!row.md_order_id || row.status === 'paid' || row.status === 'failed') {
      return json({ id: row.id, status: row.status, amountMinor: row.amount_minor })
    }
    // Статус проверяем в том контуре банка, где платёж был создан (mode строки, а не текущий режим).
    const settings = await acquiringConfig(db, secret, row.mode === 'live' ? 'live' : 'test')
    if (!settings) return json({ error: 'provider_not_configured' }, 503)
    const st = await paymentStatus(settings.cfg, row.md_order_id)
    if (!st.ok) return json({ id: row.id, status: row.status, amountMinor: row.amount_minor })
    const next = mapBankStatus(st.bankStatus)
    if (next === 'paid' && !bankPaymentMatches(row, st)) {
      // Банк говорит «оплачено», но сумма/валюта не совпадает с нашим платежом:
      // не активируем заказ, фиксируем инцидент и уведомляем админов один раз.
      const mismatch = 'ВНИМАНИЕ: банк подтвердил платёж, но сумма/валюта не совпадает с платежом в кабинете. Автоактивация не выполнена — проверьте платёж в банке вручную.'
      await db.from('payments').update({
        bank_status: st.bankStatus,
        error_code: 'amount_mismatch',
        error_message: 'bank amount/currency does not match payment',
        updated_at: new Date().toISOString(),
      }).eq('id', row.id)
      if (row.error_code !== 'amount_mismatch') await notifyPaymentReceived(db, row.order_id, mismatch)
      return json({ id: row.id, status: row.status, amountMinor: Number(row.amount_minor), error: 'bank_amount_mismatch' })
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
    return json({ id: row.id, status: next, amountMinor: st.amountMinor ?? row.amount_minor })
  }

  if (action === 'list') {
    const { data } = await db
      .from('payments')
      .select('id, amount_minor, currency, status, description, created_at, paid_at, form_url')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(20)
    return json({ items: data ?? [] })
  }

  return json({ error: 'unknown_action' }, 400)
}