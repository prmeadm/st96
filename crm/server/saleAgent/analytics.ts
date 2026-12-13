// Аналитика Sale AI-агента: обращения к виджету, диалоги, заявки, добавления в корзину и оплаты.
// Один расчёт для админки (вкладка «Аналитика» в поп-апе) и для кабинета клиента —
// чтобы цифры у администратора и у клиента не расходились.
//
// Источник событий — crm.sale_agent_events (view/open/message/lead/click/sale),
// диалоги — crm.sale_agent_conversations, заявки — crm.sale_agent_leads.
// Событие «корзина» пишется виджетом как click с meta.action='cart', оплата — sale.

type Db = any

export type AgentAnalytics = {
  days: number
  since: string
  totals: {
    views: number
    opens: number
    dialogs: number
    messages: number
    leads: number
    carts: number
    sales: number
  }
  /** Конверсии в процентах (0–100, округление до одного знака). */
  conversions: {
    open_rate: number
    dialog_rate: number
    lead_rate: number
    cart_rate: number
    sale_rate: number
  }
  series: { date: string; views: number; dialogs: number; leads: number; carts: number; sales: number }[]
  /** Последние диалоги: когда, страница входа, сколько сообщений, чем закончился. */
  recent: { id: string; started_at: string; page: string | null; messages: number; outcome: string | null }[]
}

const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0)

const dayKey = (iso: string): string => iso.slice(0, 10)

const emptyTotals = () => ({ views: 0, opens: 0, dialogs: 0, messages: 0, leads: 0, carts: 0, sales: 0 })

export async function agentAnalytics(db: Db, agentId: string, days = 30): Promise<AgentAnalytics> {
  const span = Number.isFinite(days) ? Math.min(365, Math.max(1, Math.round(days))) : 30
  const since = new Date(Date.now() - span * 86_400_000).toISOString()

  const [eventsRes, convsRes, leadsRes] = await Promise.all([
    db.from('sale_agent_events').select('kind, meta, created_at').eq('agent_id', agentId).gte('created_at', since).limit(20000),
    db.from('sale_agent_conversations').select('id, started_at, source_page, messages_count, outcome').eq('agent_id', agentId).gte('started_at', since).order('started_at', { ascending: false }).limit(500),
    db.from('sale_agent_leads').select('id, created_at').eq('agent_id', agentId).gte('created_at', since).limit(5000),
  ])

  // Таблицы могут быть ещё не созданы (миграция не применена) — отдаём нули, а не падаем.
  const events = (eventsRes.error ? [] : eventsRes.data ?? []) as { kind: string; meta: Record<string, any> | null; created_at: string }[]
  const conversations = (convsRes.error ? [] : convsRes.data ?? []) as { id: string; started_at: string; source_page: string | null; messages_count: number | null; outcome: string | null }[]
  const leadRows = (leadsRes.error ? [] : leadsRes.data ?? []) as { created_at: string }[]

  const totals = emptyTotals()
  const byDay = new Map<string, { views: number; dialogs: number; leads: number; carts: number; sales: number }>()
  const day = (iso: string) => {
    const k = dayKey(iso)
    let d = byDay.get(k)
    if (!d) { d = { views: 0, dialogs: 0, leads: 0, carts: 0, sales: 0 }; byDay.set(k, d) }
    return d
  }

  for (const e of events) {
    const d = day(e.created_at)
    if (e.kind === 'view') { totals.views++; d.views++ }
    else if (e.kind === 'open') totals.opens++
    else if (e.kind === 'message') totals.messages++
    else if (e.kind === 'lead') { totals.leads++; d.leads++ }
    else if (e.kind === 'sale') { totals.sales++; d.sales++ }
    else if (e.kind === 'click' && e.meta && e.meta.action === 'cart') { totals.carts++; d.carts++ }
  }

  // Диалог = беседа, в которой было хотя бы одно сообщение (открытие панели без переписки не диалог).
  const dialogs = conversations.filter((c) => (c.messages_count ?? 0) > 0)
  totals.dialogs = dialogs.length
  for (const c of dialogs) day(c.started_at).dialogs++

  // Заявки считаем по событиям lead, но если событий нет (старые записи) — по таблице заявок.
  if (!totals.leads && leadRows.length) {
    for (const l of leadRows) { totals.leads++; day(l.created_at).leads++ }
  }

  const series: AgentAnalytics['series'] = []
  for (let i = span - 1; i >= 0; i--) {
    const k = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)
    const d = byDay.get(k) ?? { views: 0, dialogs: 0, leads: 0, carts: 0, sales: 0 }
    series.push({ date: k, ...d })
  }

  return {
    days: span,
    since,
    totals,
    conversions: {
      // из показанного виджета — открыли чат
      open_rate: pct(totals.opens, totals.views),
      // из открывших — вошли в диалог
      dialog_rate: pct(totals.dialogs, totals.opens || totals.views),
      // из диалогов — оставили заявку
      lead_rate: pct(totals.leads, totals.dialogs),
      // из заявок — дошли до корзины
      cart_rate: pct(totals.carts, totals.leads),
      // из корзины — до оплаты
      sale_rate: pct(totals.sales, totals.carts),
    },
    series,
    recent: conversations.slice(0, 8).map((c) => ({
      id: c.id,
      started_at: c.started_at,
      page: c.source_page,
      messages: c.messages_count ?? 0,
      outcome: c.outcome,
    })),
  }
}
