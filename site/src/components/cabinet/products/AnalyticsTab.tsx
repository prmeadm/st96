// Вкладка «Аналитика» в модуле Sale AI-агента личного кабинета клиента.
// Те же цифры, что видит администратор в поп-апе виджета: показы, диалоги, заявки,
// корзины, оплаты и конверсия между шагами.
import { useEffect, useState } from 'react'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'

type Analytics = {
  days: number
  totals: { views: number; opens: number; dialogs: number; messages: number; leads: number; carts: number; sales: number }
  conversions: { open_rate: number; dialog_rate: number; lead_rate: number; cart_rate: number; sale_rate: number }
  series: { date: string; views: number; dialogs: number; leads: number; carts: number; sales: number }[]
  recent: { id: string; started_at: string; page: string | null; messages: number; outcome: string | null }[]
}

const num = (n: number) => n.toLocaleString('ru-RU')

export default function AnalyticsTab({ product, ctx }: { product: CabinetProductDetail; ctx: ProductCtx }) {
  const { t, api, lang } = ctx
  const [data, setData] = useState<Analytics | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setData(null)
    setError('')
    api<{ analytics: Analytics }>('product_analytics', undefined, { id: product.agent_id })
      .then((r) => {
        if (alive) setData(r.analytics)
      })
      .catch(() => {
        if (alive) setError(t.analyticsLoadFailed)
      })
    return () => {
      alive = false
    }
  }, [product.agent_id, api, t.analyticsLoadFailed])

  const date = (iso: string) => new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  if (error) return <p className="mt-6 text-sm text-[#ff8a3d]">{error}</p>
  if (!data) return <p className="mt-6 text-sm text-paper-dim">{t.saving}</p>

  const kpis: [string, number][] = [
    [t.analyticsViews, data.totals.views],
    [t.analyticsOpens, data.totals.opens],
    [t.analyticsDialogs, data.totals.dialogs],
    [t.analyticsMessages, data.totals.messages],
    [t.analyticsLeads, data.totals.leads],
    [t.analyticsCarts, data.totals.carts],
    [t.analyticsSales, data.totals.sales],
  ]
  const convs: [string, number][] = [
    [t.analyticsConvOpen, data.conversions.open_rate],
    [t.analyticsConvDialog, data.conversions.dialog_rate],
    [t.analyticsConvLead, data.conversions.lead_rate],
    [t.analyticsConvCart, data.conversions.cart_rate],
    [t.analyticsConvSale, data.conversions.sale_rate],
  ]
  const max = Math.max(1, ...data.series.map((d) => d.views))

  return (
    <section className="mt-6 space-y-5">
      <header>
        <h3 className="font-display text-lg font-semibold">{t.analyticsTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.analyticsLead} <span className="text-paper">{t.analyticsPeriod}</span>.</p>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-ink-line bg-white/[0.03] px-3 py-2.5">
            <div className="text-xs text-paper-dim">{label}</div>
            <div className="font-display text-xl font-semibold">{num(value)}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-ink-line p-4">
        <h4 className="text-sm font-semibold">{t.analyticsViews}</h4>
        <div className="mt-3 flex h-24 items-end gap-[2px]" role="img" aria-label={t.analyticsViews}>
          {data.series.map((d) => (
            <i
              key={d.date}
              title={`${d.date}: ${d.views}`}
              className="flex-1 rounded-t-sm bg-acid"
              style={{ height: Math.max(2, Math.round((d.views / max) * 92)) + 'px' }}
            />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-ink-line p-4">
        <h4 className="text-sm font-semibold">{t.analyticsConvTitle}</h4>
        <div className="mt-3 space-y-2">
          {convs.map(([label, v]) => (
            <div key={label} className="grid grid-cols-[minmax(0,1fr)_120px_48px] items-center gap-3 text-sm">
              <span className="text-paper-dim">{label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-ink-line">
                <i className="block h-full bg-acid" style={{ width: Math.min(100, v) + '%' }} />
              </span>
              <b className="text-right tabular-nums">{v}%</b>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-ink-line p-4">
        <h4 className="text-sm font-semibold">{t.analyticsRecent}</h4>
        {data.recent.length === 0 ? (
          <p className="mt-2 text-sm text-paper-dim">{t.analyticsNoData}</p>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-[130px_minmax(0,1fr)_90px_80px] gap-2 text-xs text-paper-dim">
              <span>{t.analyticsDate}</span>
              <span>{t.analyticsPage}</span>
              <span>{t.analyticsMessagesShort}</span>
              <span>{t.analyticsOutcome}</span>
            </div>
            {data.recent.map((r) => (
              <div key={r.id} className="grid grid-cols-[130px_minmax(0,1fr)_90px_80px] gap-2 border-t border-ink-line pt-2 text-sm">
                <span className="text-paper-dim">{date(r.started_at)}</span>
                <span className="truncate">{r.page || '—'}</span>
                <span>{r.messages}</span>
                <span className="text-paper-dim">{r.outcome || '—'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
