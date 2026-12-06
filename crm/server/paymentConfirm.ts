// После подтверждения оплаты банком проталкиваем статус в заказ.
// Используем ту же транзакцию, что и ручное «Подтвердить оплату» в админке
// (crm.cabinet_confirm_payment): заказ -> paid/fulfilled, активация пакета/кредитов,
// счёт -> paid_confirmed, акт для юрлица, уведомления. Функция идемпотентна (CAS + for update).
// Если заказ не готов к полной активации (нет проекта/счёта/позиций) или RPC упал по сети —
// минимум помечаем его оплаченным, чтобы кабинет и админка видели «оплачен», а админ довёл активацию вручную.

import { ensureModuleForOrder } from './saleAgent/provision.js'

type Db = any

export async function confirmOrderPaid(db: Db, orderId: string | null): Promise<void> {
  if (!orderId) return
  try {
    const { data } = await db.rpc('cabinet_confirm_payment', { p_order_id: orderId, p_admin: null })
    const result = (data ?? {}) as { ok?: boolean; idempotent?: boolean }
    if (result.ok || result.idempotent) {
      // Оплачен пакет Sale AI-агента — сразу выдаём клиенту экземпляр, без шага админа.
      await ensureModuleForOrder(db, orderId)
      return
    }
  } catch {
    // RPC не сработал (сеть) — ниже всё равно помечаем оплаченным.
  }
  // Полная активация не прошла — помечаем оплаченным (не трогаем уже fulfilled/paid).
  await db
    .from('orders')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', orderId)
    .in('status', ['pending_payment'])
  await ensureModuleForOrder(db, orderId)
}
