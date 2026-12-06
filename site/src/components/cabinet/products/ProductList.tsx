// Список продуктов клиента (вкладка «Продукты» кабинета): карточки Sale AI-агентов.

import type { CabinetProduct } from '../../../../../crm/shared/saleAgent'
import type { ProductT } from './i18n'
import type { Lang } from './types'
import { fmtNum, packageLabel, statusLabel, statusTone } from './util'

type Props = {
  products: CabinetProduct[] | null
  loading: boolean
  error: string | null
  t: ProductT
  lang: Lang
  date: (s: string | null) => string
  onOpen: (id: string) => void
  onPricing: () => void
  onRefresh: () => void
  onRetry: () => void
  onTopup: (p: CabinetProduct) => void
  onSupport: (id: string) => void
  onAgentPage: () => void
}

function ReadyChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ' +
        (ok ? 'border-acid/50 bg-acid/10 text-acid' : 'border-ink-line text-paper-dim')
      }
    >
      <span aria-hidden="true">{ok ? '✓' : '—'}</span>
      {label}
    </span>
  )
}

export default function ProductList({ products, loading, error, t, lang, date, onOpen, onPricing, onRefresh, onRetry, onTopup, onSupport, onAgentPage }: Props) {
  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">{t.listKicker}</h2>
          <p className="mt-2 max-w-2xl text-sm text-paper-dim">{t.listLead}</p>
        </div>
        {products && products.length > 0 && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-ink-line px-4 text-sm text-paper-dim transition-colors hover:border-paper-dim/40 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:opacity-50"
          >
            {loading ? t.loading : t.refresh}
          </button>
        )}
      </div>

      {error && (
        <div className="mt-5 rounded-2xl border border-[#ff8a3d]/50 bg-[#ff8a3d]/10 p-4 text-sm text-paper">
          <p>{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 rounded-full border border-ink-line px-4 py-1.5 text-sm text-paper-dim transition hover:text-paper"
          >
            {t.retry}
          </button>
        </div>
      )}

      {!products && !error && <p className="mt-6 text-sm text-paper-dim">{t.loading}</p>}

      {products && products.length === 0 && (
        <div className="mt-6 rounded-3xl border border-ink-line bg-ink-soft p-6">
          <h3 className="font-display text-lg font-semibold">{t.emptyTitle}</h3>
          <p className="mt-2 max-w-2xl text-sm text-paper-dim">{t.emptyText}</p>
          <p className="mt-1 text-xs text-paper-dim">{t.emptyHint}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPricing}
              className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
            >
              {t.emptyCta}
            </button>
            <button
              type="button"
              onClick={onAgentPage}
              className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
            >
              {t.emptyCtaAgent}
            </button>
          </div>
        </div>
      )}

      {products && products.length > 0 && (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {products.map((p) => {
            const title = p.project_title || p.site_url || t.unnamed
            return (
              <article
                key={p.agent_id}
                className="flex flex-col gap-3 rounded-2xl border border-ink-line bg-ink-soft p-5 transition-colors hover:border-acid/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpen(p.agent_id)}
                      className="block max-w-full truncate text-left font-display text-base font-semibold transition-colors hover:text-acid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                    >
                      {title}
                    </button>
                    <p className="mt-0.5 truncate text-xs text-paper-dim">{p.site_url || t.siteEmpty}</p>
                  </div>
                  <span className={'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ' + statusTone(p.status)}>
                    {statusLabel(t, p.status)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-paper-dim">
                  <span>
                    {packageLabel(t, p, lang)}
                    {p.period_end ? ' · ' + t.periodUntil + ' ' + date(p.period_end) : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="font-display text-2xl font-semibold text-acid">{fmtNum(p.credits.total_left, lang)}</span>
                  <span className="text-xs text-paper-dim">
                    {t.creditsLabel} · {t.creditsPeriod} {fmtNum(p.credits.period_left, lang)} · {t.creditsTopup} {fmtNum(p.credits.topup_left, lang)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-paper-dim">
                  <span>{t.leadsLabel}: {fmtNum(p.leads_total, lang)}</span>
                  <span>{t.messagesLabel}: {fmtNum(p.messages_total, lang)}</span>
                  <span>{t.lastActivity}: {p.last_activity_at ? date(p.last_activity_at) : t.never}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] tracking-[0.12em] text-paper-dim uppercase">{t.readinessLabel}</span>
                  <ReadyChip ok={p.readiness.install} label={t.readyInstall} />
                  <ReadyChip ok={p.readiness.delivery} label={t.readyDelivery} />
                  <ReadyChip ok={p.readiness.knowledge} label={t.readyKnowledge} />
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpen(p.agent_id)}
                    className="inline-flex min-h-9 items-center rounded-full border border-acid/50 bg-acid/10 px-3.5 text-sm font-semibold text-paper transition-colors hover:bg-acid/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {t.open} →
                  </button>
                  <button
                    type="button"
                    onClick={() => onTopup(p)}
                    className="inline-flex min-h-9 items-center rounded-full border border-ink-line px-3.5 text-sm text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {t.buyCredits}
                  </button>
                  <button
                    type="button"
                    onClick={onPricing}
                    className="inline-flex min-h-9 items-center rounded-full border border-ink-line px-3.5 text-sm text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {t.changePlan}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSupport(p.agent_id)}
                    className="inline-flex min-h-9 items-center rounded-full border border-ink-line px-3.5 text-sm text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {t.tabs.support}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
