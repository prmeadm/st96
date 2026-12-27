// После подтверждения оплаты банком проталкиваем статус в заказ.
// Используем ту же транзакцию, что и ручное «Подтвердить оплату» в админке
// (crm.cabinet_confirm_payment): заказ -> paid/fulfilled, активация пакета/кредитов,
// счёт -> paid_confirmed, акт для юрлица, уведомления. Функция идемпотентна (CAS + for update).
//
// Безопасность: банковский автоподтверждающий путь (p_admin IS NULL) допустим только для
// физлиц. Юрлицо оплачивает по счёту — заказ активирует только администратор вручную.
// Дополнительно это проверяет и сама RPC (миграция 0069): p_admin IS NULL + legal -> отказ.
//
// Если заказ не готов к полной активации (нет проекта/счёта/позиций) или RPC упал по сети —
// помечаем его оплаченным только для физлица (чтобы заказ не истёк); доступ выдаст
// повторная попытка (cabinet reconcile / cron jobs → reconcileIndividualPaidOrders), а админ
// увидит заказ в статусе «Оплачен» и письмо о поступившей оплате.

import { ensureModuleForOrder } from './saleAgent/provision.js'

type Db = any
type OrderGuard = { id: string; payer_type: string | null; status: string }
type RpcResult = { ok?: boolean; idempotent?: boolean; error?: string; paid_minor?: number }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function confirmOrderPaid(db: Db, orderId: string | null): Promise<void> {
  if (!orderId) return

  let order: OrderGuard | null = null
  try {
    const { data } = await db
      .from('orders')
      .select('id, payer_type, status')
      .eq('id', orderId)
      .maybeSingle()
    order = (data ?? null) as OrderGuard | null
  } catch {
    return
  }
  if (!order) return

  // Юрлицо и любые не-физлица: только ручное подтверждение администратором.
  if (order.payer_type !== 'individual') return

  if (order.status === 'fulfilled') {
    await ensureModuleForOrder(db, orderId)
    return
  }
  if (order.status !== 'pending_payment' && order.status !== 'paid') return

  // RPC может не ответить из-за сети — одна повторная попытка. Детерминированные ошибки
  // (amount_mismatch и т.п.) не ретраим: результат RPC уже содержит error.
  let result: RpcResult | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await db.rpc('cabinet_confirm_payment', { p_order_id: orderId, p_admin: null })
      if (!error) {
        result = (data ?? {}) as RpcResult
        break
      }
    } catch {
      /* сеть/исключение — попробуем ещё раз */
    }
    if (attempt === 0) await sleep(200)
  }

  if (result && (result.ok || result.idempotent)) {
    // Оплачен пакет Sale AI-агента — сразу выдаём клиенту экземпляр, без шага админа.
    await ensureModuleForOrder(db, orderId)
    return
  }

  // Осознанные отказы RPC: не активируем и не помечаем оплаченным.
  if (result && result.error && ['amount_mismatch', 'payer_requires_admin', 'order_cannot_be_confirmed', 'not_found'].includes(result.error)) {
    return
  }

  // Полная активация не прошла (сеть/неготовые данные) — помечаем оплаченным только физлицо,
  // не трогая уже fulfilled/paid. Это страховка от истечения заказа; доступ доберёт reconcile.
  await db
    .from('orders')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('payer_type', 'individual')
    .in('status', ['pending_payment'])
  await ensureModuleForOrder(db, orderId)
}

/**
 * Повторная попытка автоподтверждения для физлиц, которые уже помечены paid, но не fulfilled
 * (сбой сети / старый деплой / неготовые на момент оплаты данные). Вызывается cron-задачей
 * /api/jobs и при открытии кабинета. Никогда не трогает юрлиц и не бросает.
 */
export async function reconcileIndividualPaidOrders(db: Db, limit = 25): Promise<number> {
  try {
    const { data } = await db
      .from('orders')
      .select('id')
      .eq('status', 'paid')
      .eq('payer_type', 'individual')
      .order('paid_at', { ascending: true })
      .limit(limit)
    const rows = (data ?? []) as { id: string }[]
    for (const row of rows) await confirmOrderPaid(db, row.id)
    return rows.length
  } catch {
    return 0
  }
}
