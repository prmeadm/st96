// Таб «Интеграции»: куда уходят заявки (email / Telegram / webhook — LeadsTab)
// и периодическая сводка работы агента в каналы клиента.

import { useState } from 'react'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import LeadsTab from './LeadsTab'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

export default function IntegrationTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx

  const [summaryEnabled, setSummaryEnabled] = useState(product.delivery.summary.enabled)
  const [summaryInterval, setSummaryInterval] = useState<'daily' | 'weekly'>(product.delivery.summary.interval)
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const saveSummary = async () => {
    setSummaryBusy(true)
    setSummaryMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({
          id: product.agent_id,
          delivery: { summary: { enabled: summaryEnabled, interval: summaryInterval } },
        }),
      })
      ctx.onChanged(d.product)
      setSummaryMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setSummaryBusy(false)
    }
  }

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const inputClass =
    'min-h-11 w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60'
  const labelClass = 'block text-xs text-paper-dim'

  return (
    <div className="mt-6 space-y-6">
      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.summaryTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.summaryLead}</p>

        <div className="mt-4 space-y-4">
          <label className="flex cursor-pointer items-center gap-3 text-sm text-paper">
            <input
              type="checkbox"
              checked={summaryEnabled}
              onChange={(e) => setSummaryEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#d8ff3f]"
            />
            {t.summaryEnabled}
          </label>

          {summaryEnabled && (
            <label className={labelClass}>
              {t.summaryInterval}
              <select
                value={summaryInterval}
                onChange={(e) => setSummaryInterval(e.target.value as 'daily' | 'weekly')}
                className={inputClass + ' mt-1'}
              >
                <option value="daily">{t.summaryDaily}</option>
                <option value="weekly">{t.summaryWeekly}</option>
              </select>
            </label>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void saveSummary()}
            disabled={summaryBusy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {summaryBusy ? t.saving : t.saveSummary}
          </button>
          {summaryMsg && <p className="text-sm text-acid">{summaryMsg}</p>}
        </div>
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}

      <LeadsTab product={product} ctx={ctx} />
    </div>
  )
}
