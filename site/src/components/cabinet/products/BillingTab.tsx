// Таб «Тариф и кредиты»: пакет, баланс, докупка, смена пакета, автопродление, расход и лимиты.

import { useState } from 'react'
import { localePath } from '../../../lib/i18n'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import { fmtDate, fmtNum, packageLabel, statusLabel, statusTone } from './util'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

const TOPUP_CREDITS = 500

export default function BillingTab({ product, ctx }: Props) {
  const { t, lang, api, errText, date } = ctx
  const [topupBusy, setTopupBusy] = useState(false)
  const [autoBusy, setAutoBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'

  const buyCredits = async () => {
    setTopupBusy(true)
    setError(null)
    try {
      await ctx.onTopup(TOPUP_CREDITS)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'request_failed', lang))
    } finally {
      setTopupBusy(false)
    }
  }

  const toggleAutoRenew = async () => {
    if (!product.project_id) return
    setAutoBusy(true)
    setError(null)
    try {
      await api('project_auto_renew', {
        method: 'POST',
        body: JSON.stringify({ project_id: product.project_id, enabled: !product.auto_renew }),
      })
      await ctx.onReload()
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setAutoBusy(false)
    }
  }

  const usage = product.usage.last_7d
  const hasUsage = usage.some((day) => day.messages > 0 || day.leads > 0)

  return (
    <div className="mt-6 space-y-6">
      <p className="text-sm text-paper-dim">{t.billingLead}</p>

      <section className={sectionClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.12em] text-paper-dim uppercase">{t.currentPackage}</p>
            <p className="mt-1 font-display text-lg font-semibold">{packageLabel(t, product, lang)}</p>
            <p className="mt-1 text-sm text-paper-dim">
              {t.periodEnd}: {product.period_end ? date(product.period_end) : '—'}
              {product.package_code ? ' · ' + product.package_code : ''}
            </p>
          </div>
          <span className={'rounded-full border px-2.5 py-1 text-xs font-semibold ' + statusTone(product.status)}>
            {statusLabel(t, product.status)}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href={localePath(lang, '/catalog')}
            className="inline-flex min-h-10 items-center rounded-full border border-ink-line px-4 text-sm text-paper transition hover:border-acid/60"
          >
            {t.changePlan}
          </a>
          <span className="text-xs text-paper-dim">{t.changePlanHint}</span>
        </div>

        {product.project_id && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink-line pt-4">
            <div>
              <p className="text-xs tracking-[0.12em] text-paper-dim uppercase">{t.autoRenew}</p>
              <p className="mt-1 text-sm text-paper">{product.auto_renew ? t.autoRenewOn : t.autoRenewOff}</p>
              <p className="mt-1 text-xs text-paper-dim">{t.autoRenewHint}</p>
            </div>
            <button
              type="button"
              onClick={() => void toggleAutoRenew()}
              disabled={autoBusy}
              className="ml-auto inline-flex min-h-10 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition hover:text-paper disabled:opacity-60"
            >
              {autoBusy ? t.saving : product.auto_renew ? t.disable : t.enable}
            </button>
          </div>
        )}
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.topupTitle}</h3>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <span className="font-display text-3xl font-semibold text-acid">{fmtNum(product.credits.total_left, lang)}</span>
          <span className="text-sm text-paper-dim">{t.creditsLabel}</span>
          <span className="text-xs text-paper-dim">
            {t.creditsPeriod}: {fmtNum(product.credits.period_left, lang)} · {t.creditsTopup}: {fmtNum(product.credits.topup_left, lang)}
          </span>
          {product.credits.period_end && (
            <span className="text-xs text-paper-dim">
              {t.periodEnd}: {fmtDate(product.credits.period_end, lang)}
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void buyCredits()}
            disabled={topupBusy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {topupBusy ? t.buyCreditsBusy : t.buyCredits}
          </button>
          <span className="text-xs text-paper-dim">{t.topupBonus}</span>
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.limitsLabel}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.limitsText(product.limits.messages_per_min, product.limits.credits_per_message)}</p>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.usageTitle}</h3>
        {!hasUsage ? (
          <p className="mt-2 text-sm text-paper-dim">{t.usageEmpty}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-80 text-sm">
              <thead>
                <tr className="text-left text-xs text-paper-dim">
                  <th className="pb-2 font-normal">{t.usageDay}</th>
                  <th className="pb-2 text-right font-normal">{t.usageMessages}</th>
                  <th className="pb-2 text-right font-normal">{t.usageLeads}</th>
                </tr>
              </thead>
              <tbody>
                {usage.map((day) => (
                  <tr key={day.day} className="border-t border-ink-line">
                    <td className="py-1.5 text-paper-dim">{fmtDate(day.day + 'T00:00:00', lang)}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtNum(day.messages, lang)}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtNum(day.leads, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.docsTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.docsHint}</p>
        <button
          type="button"
          onClick={() => ctx.goTab('documents')}
          className="mt-3 inline-flex min-h-10 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition hover:text-paper"
        >
          {t.openDocs}
        </button>
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
    </div>
  )
}
