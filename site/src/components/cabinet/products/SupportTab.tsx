// Таб «Поддержка»: контакты, что приложить и переход к задачам кабинета.

import { useMemo, useState } from 'react'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import { copyText, localeOf } from './util'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

// Контакты студии (те же, что в футере сайта): Telegram и почта поддержки.
const SUPPORT_TELEGRAM = 'https://t.me/studia96'
const SUPPORT_EMAIL = 'hi@st96.by'

export default function SupportTab({ product, ctx }: Props) {
  const { t, lang } = ctx
  const [copied, setCopied] = useState(false)
  // Локальное время: его просим приложить к обращению, чтобы быстрее найти запись в логах.
  const stamp = useMemo(
    () => new Date().toLocaleString(localeOf(lang), { dateStyle: 'short', timeStyle: 'short' }),
    [lang],
  )

  const copyId = async () => {
    const ok = await copyText(product.agent_id)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    }
  }

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const linkClass =
    'inline-flex min-h-11 items-center rounded-full border border-ink-line px-5 text-sm text-paper transition hover:border-acid/60'

  return (
    <div className="mt-6 space-y-6">
      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.supportTitle}</h3>
        <p className="mt-1 max-w-2xl text-sm text-paper-dim">{t.supportLead}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={SUPPORT_TELEGRAM} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {t.supportTelegram}
          </a>
          <a href={'mailto:' + SUPPORT_EMAIL} className={linkClass}>
            {t.supportEmail}
          </a>
          <button type="button" onClick={() => ctx.goTab('tasks')} className={linkClass}>
            {t.supportTasks}
          </button>
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.supportWhatTitle}</h3>
        <ul className="mt-3 space-y-2 text-sm text-paper-dim">
          <li>
            <span className="text-paper">{t.supportWhatId}:</span> <code className="break-all">{product.agent_id}</code>
            <button
              type="button"
              onClick={() => void copyId()}
              className="ml-2 text-xs text-acid underline-offset-4 hover:underline"
            >
              {copied ? t.copied : t.copyId}
            </button>
          </li>
          <li>
            <span className="text-paper">{t.supportWhatSite}:</span> {product.site_url || t.siteEmpty}
          </li>
          <li>
            <span className="text-paper">{t.supportWhatTime}:</span> {stamp}{' '}
            <span className="text-xs">— {t.supportWhatTimeHint}</span>
          </li>
        </ul>
      </section>
    </div>
  )
}
