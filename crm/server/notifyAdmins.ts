// Рассылка email-уведомлений администраторам (раздел «Права»). Кладём строки в crm.email_outbox —
// их отправляет воркер /api/mail. Не должна ломать основной поток, поэтому все ошибки глотаем.

import { resolveOrderLines, lineDisplayTitle } from './cabinet/orderLines.js'

type Db = any

const ADMIN = 'https://st96.by/admin'

export async function notifyAdmins(db: Db, template: string, payload: Record<string, unknown>) {
  try {
    const { data } = await db.from('admins').select('email').not('email', 'is', null)
    const emails = Array.from(new Set(
      ((data ?? []) as { email: string | null }[]).map((a) => a.email).filter((e): e is string => !!e && e.includes('@')),
    ))
    if (!emails.length) return
    const adminUrl = typeof payload.admin_url === 'string' ? payload.admin_url : ADMIN
    await db.from('email_outbox').insert(emails.map((to_email) => ({
      to_email,
      template,
      status: 'queued',
      payload: { ...payload, admin_url: adminUrl },
    })))
  } catch {
    /* уведомления не должны ломать основной поток */
  }
}

type OrderFacts = { id: string; number: string; amount: number; currency: string; payer_type: string; client_id: string }
type ClientFacts = { name: string | null; email: string | null; phone: string | null }

async function facts(db: Db, orderId: string): Promise<{ order: OrderFacts | null; client: ClientFacts | null; titles: string }> {
  const { data: order } = await db.from('orders').select('id, number, amount, currency, payer_type, client_id').eq('id', orderId).maybeSingle()
  const o = (order ?? null) as OrderFacts | null
  const client = o
    ? ((await db.from('clients').select('name, email, phone').eq('id', o.client_id).maybeSingle()).data ?? null) as ClientFacts | null
    : null
  const lines = await resolveOrderLines(db, orderId)
  const titles = lines.length
    ? lines.map((l) => lineDisplayTitle(l) + (l.credits ? ' (' + l.credits + ' кр.)' : '')).join('; ')
    : '—'
  return { order: o, client, titles }
}

const clientLabel = (c: ClientFacts | null) => (c ? [c.name, c.phone, c.email].filter(Boolean).join(' · ') : '') || '—'

const fmtDateTime = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const p2 = (n: number) => String(n).padStart(2, '0')
  return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes())
}

/** Уведомление админам о новой заявке (вызывается после создания заказа в кабинете). Никогда не бросает. */
export async function notifyOrderCreated(db: Db, orderId: string) {
  try {
    const { order, client, titles } = await facts(db, orderId)
    if (!order) return
    await notifyAdmins(db, 'admin_order_created', {
      order_number: order.number,
      client: clientLabel(client),
      service: titles || '—',
      amount: order.amount,
      currency: order.currency || 'BYN',
      payer_type: order.payer_type === 'legal' ? 'Юрлицо' : 'Физлицо',
      next_step: order.payer_type === 'legal'
        ? 'Выставить/проверить счёт и подтвердить оплату после поступления на расчётный счёт'
        : 'Ожидание онлайн-оплаты',
      admin_url: ADMIN + '/support',
    })
  } catch {
    /* уведомления не должны ломать основной поток */
  }
}

/** Уведомление админам о поступившей оплате (вызывается после подтверждения paid банком). Никогда не бросает. */
export async function notifyPaymentReceived(db: Db, orderId: string) {
  try {
    const { order, client, titles } = await facts(db, orderId)
    if (!order) return
    const { data: pays } = await db.from('payments').select('amount_minor, currency, paid_at').eq('order_id', orderId).eq('status', 'paid').order('paid_at', { ascending: false }).limit(1)
    const paid = (pays?.[0] ?? null) as { amount_minor: number; currency: string | null; paid_at: string | null } | null
    await notifyAdmins(db, 'admin_payment_received', {
      order_number: order.number,
      client: clientLabel(client),
      service: titles || '—',
      amount: paid ? paid.amount_minor / 100 : order.amount,
      currency: (paid?.currency || order.currency) || 'BYN',
      paid_at: fmtDateTime(paid?.paid_at),
      next_step: 'Проверить оплату и убедиться, что пакет/кредиты активированы (заявка → Выполнена)',
      admin_url: ADMIN + '/payments',
    })
  } catch {
    /* уведомления не должны ломать основной поток */
  }
}
