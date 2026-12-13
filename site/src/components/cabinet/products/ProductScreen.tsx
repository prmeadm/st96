// Экран продукта: шапка (статус, сайт, пауза/возобновление) и подтабы
// «Настройки», «Интеграции», «Тариф и кредиты», «Поддержка».

import { useEffect, useState } from 'react'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx, ProductSubTab } from './types'
import { packageLabel, statusLabel, statusHint, statusTone } from './util'
import SettingsTab from './SettingsTab'
import AppearanceTab from './AppearanceTab'
import IntegrationTab from './IntegrationTab'
import BillingTab from './BillingTab'
import SupportTab from './SupportTab'
import AnalyticsTab from './AnalyticsTab'

type Props = { product: CabinetProductDetail; ctx: ProductCtx; initialSub?: ProductSubTab }

export default function ProductScreen({ product, ctx, initialSub = 'settings' }: Props) {
  const { t, lang, api, errText, date } = ctx
  const [sub, setSub] = useState<ProductSubTab>(initialSub)
  const [statusBusy, setStatusBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Открытие карточки из списка может сразу вести в нужный подраздел («Поддержка», «Кредиты»).
  useEffect(() => {
    setSub(initialSub)
    setError(null)
  }, [initialSub, product.agent_id])

  const toggleStatus = async () => {
    const next = product.status === 'active' ? 'paused' : 'active'
    if (next === 'paused' && !window.confirm(t.pauseConfirm)) return
    setStatusBusy(true)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_set_status', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, status: next }),
      })
      ctx.onChanged(d.product)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : next === 'active' ? 'resume_failed' : 'pause_failed', lang))
    } finally {
      setStatusBusy(false)
    }
  }

  const tabs: { key: ProductSubTab; label: string }[] = [
    { key: 'settings', label: t.tabs.settings },
    { key: 'appearance', label: t.tabs.appearance },
    { key: 'integration', label: t.tabs.integration },
    { key: 'billing', label: t.tabs.billing },
    { key: 'analytics', label: t.tabs.analytics },
    { key: 'support', label: t.tabs.support },
  ]

  const isActive = product.status === 'active'
  // Пауза/возобновление осмысленны только для активного и приостановленного агента:
  // draft/expired сначала требуют установки и оплаченного периода.
  const canToggle = product.status === 'active' || product.status === 'paused'
  const hint = statusHint(t, product.status)

  return (
    <section className="mt-8">
      <button
        type="button"
        onClick={ctx.onBack}
        className="inline-flex min-h-10 items-center gap-1.5 text-sm text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
      >
        <span aria-hidden="true">←</span>
        {t.back}
      </button>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-semibold break-words">{product.project_title || product.site_url || t.unnamed}</h2>
            <span className={'rounded-full border px-2.5 py-1 text-xs font-semibold ' + statusTone(product.status)}>
              {statusLabel(t, product.status)}
            </span>
          </div>
          <p className="mt-1 text-sm text-paper-dim">
            {product.site_url || t.siteEmpty} · {packageLabel(t, product, lang)}
            {product.period_end ? ' · ' + t.periodUntil + ' ' + date(product.period_end) : ''}
          </p>
          {hint && <p className="mt-1 text-xs text-paper-dim">{hint}</p>}
        </div>
        {canToggle && (
          <button
            type="button"
            onClick={() => void toggleStatus()}
            disabled={statusBusy}
            className={
              'inline-flex min-h-11 shrink-0 items-center rounded-full border px-5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:opacity-60 ' +
              (isActive
                ? 'border-ink-line text-paper-dim hover:border-[#ff8a3d]/60 hover:text-paper'
                : 'border-acid/60 bg-acid/10 text-acid hover:bg-acid/20')
            }
          >
            {statusBusy ? t.saving : isActive ? t.pause : t.resume}
          </button>
        )}
      </header>

      {error && <p className="mt-3 text-sm text-[#ff8a3d]">{error}</p>}

      <nav aria-label={t.tabsLabel} className="mt-5 -mx-5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSub(tab.key)}
              aria-current={sub === tab.key ? 'page' : undefined}
              className={
                'inline-flex min-h-10 items-center whitespace-nowrap rounded-full border px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
                (sub === tab.key ? 'border-acid/60 bg-acid/10 text-paper' : 'border-ink-line text-paper-dim hover:text-paper')
              }
            >
              {tab.label}
            </button>
          ))}
        </div>
      </nav>

      {sub === 'settings' && <SettingsTab product={product} ctx={ctx} />}
      {sub === 'appearance' && <AppearanceTab product={product} ctx={ctx} />}
      {sub === 'integration' && <IntegrationTab product={product} ctx={ctx} />}
      {sub === 'billing' && <BillingTab product={product} ctx={ctx} />}
      {sub === 'analytics' && <AnalyticsTab product={product} ctx={ctx} />}
      {sub === 'support' && <SupportTab product={product} ctx={ctx} />}
    </section>
  )
}
