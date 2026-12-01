// Подтягиваем данные оплаты к заявке (order). Для каждого заказа берём самую значимую
// оплату: статус 'paid' предпочтительнее свежей. Используется в списках заказов кабинета
// и админки, чтобы показать, чем и когда заявка оплачена (сумма, дата, провайдер, номер заказа банка).

export type PaymentSummary = {
  id: string
  status: string
  amount_minor: number
  currency: string
  provider: string
  paid_at: string | null
  created_at: string
  md_order_id: string | null
  bank_status: number | null
}

type Db = any

export async function paymentSummaryByOrder(db: Db, orderIds: string[]): Promise<Map<string, PaymentSummary>> {
  const map = new Map<string, PaymentSummary>()
  if (!orderIds.length) return map
  const { data } = await db
    .from('payments')
    .select('id, order_id, status, amount_minor, currency, provider, paid_at, created_at, md_order_id, bank_status')
    .in('order_id', orderIds)
    .order('created_at', { ascending: false })
  for (const p of (data ?? []) as (PaymentSummary & { order_id: string })[]) {
    const cur = map.get(p.order_id)
    if (!cur || (p.status === 'paid' && cur.status !== 'paid')) {
      map.set(p.order_id, {
        id: p.id, status: p.status, amount_minor: p.amount_minor, currency: p.currency,
        provider: p.provider, paid_at: p.paid_at, created_at: p.created_at,
        md_order_id: p.md_order_id, bank_status: p.bank_status,
      })
    }
  }
  return map
}
