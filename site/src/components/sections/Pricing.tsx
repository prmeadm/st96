import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, Check, Info } from 'lucide-react'
import clsx from 'clsx'
import type { Service } from '../../../../crm/shared/data/services'
import SectionHeading from '../ui/SectionHeading'
import { StaggerGroup, StaggerItem } from '../ui/Reveal'
import MagneticButton from '../ui/MagneticButton'
import { localePath, useLang } from '../../lib/i18n'

const copy = {
  ru: {
    kicker: 'Тарифы',
    monthly: 'Месячная',
    yearly: 'Годовая',
    save: '−20%',
    perMonth: '/мес',
    billedYearly: 'при оплате за год',
    popular: 'Популярный',
    cta: 'Подключить',
    currency: 'BYN',
    creditsPerMonth: 'кредитов / мес',
    creditsLabel: 'кредитов',
    perCredit: 'за кредит',
    topupHint: 'Кредиты докупаются разово и не сгорают',
    bestValue: 'Выгодно',
    topupCustom: 'Свой объём',
    per100: 'за 100 кредитов',
    topupCta: 'Докупить',
    topupRequest: 'Запросить докупку',
    enterpriseCta: 'Обсудить условия',
    messagesPerMonth: 'сообщений / мес',
    messagesLabel: 'сообщений',
    per1000: 'за 1 000 сообщений',
    topupHintMessages: 'Сообщения докупаются разово и не сгорают',
    topupExtra: 'сверх месячного лимита тарифа',
    free: 'Бесплатно',
    perMessage: 'за сообщение',
  },
  en: {
    kicker: 'Pricing',
    monthly: 'Monthly',
    yearly: 'Annual',
    save: '−20%',
    perMonth: '/mo',
    billedYearly: 'billed annually',
    popular: 'Most popular',
    cta: 'Get started',
    currency: 'BYN',
    creditsPerMonth: 'credits / month',
    creditsLabel: 'credits',
    perCredit: 'per credit',
    topupHint: 'One-time packs, added to your balance right away',
    bestValue: 'Best value',
    topupCustom: 'Custom volume',
    per100: 'per 100 credits',
    topupCta: 'Purchase',
    topupRequest: 'Request top-up',
    enterpriseCta: 'Talk to us',
    messagesPerMonth: 'messages / month',
    messagesLabel: 'messages',
    per1000: 'per 1,000 messages',
    topupHintMessages: 'One-time packs, added to your balance right away',
    topupExtra: 'on top of your plan allowance',
    free: 'Free',
    perMessage: 'per message',
  },
} as const

/** Лаймовый бейдж — как в референсе: насыщенный лайм + чёрный текст. */
const lime = { background: 'var(--color-acid-solid)', color: 'var(--color-on-solid)' } as const

/** Код пакета в базе (packages.code) — единый ключ между админкой и сайтом. */
const dbCode = (key: string) => (key.startsWith('support-') ? key.slice('support-'.length) : key)

/** Визуал карточки тарифа: яркие градиенты из бренд-палитры (как у референса), у Базового — нейтральная. */
const PLAN_VISUALS: Record<string, { bg: string; glow: string }> = {
  'support-standard': { bg: 'linear-gradient(155deg,#1d4ed8 0%,#0b1226 100%)', glow: '#4d7bff' },
  'support-professional': { bg: 'linear-gradient(155deg,#7c3aed 0%,#db2777 100%)', glow: '#ff5fa8' },
  'support-ultimate': { bg: 'linear-gradient(155deg,#0891b2 0%,#155e75 100%)', glow: '#35e6c8' },
}

/** Блок пакетов: кредиты (из базы) + цена, переключатель месяц/год, докупка кредитов и «Интерпрайс». */
export default function Pricing({ service }: { service: Service }) {
  const lang = useLang()
  const navigate = useNavigate()
  const t = copy[lang]
  const cartHref = (kind: 'package' | 'topup', value: string | number, months = 1) =>
    localePath(lang, '/cabinet') + '?add=' + kind + ':' + value + (months > 1 ? '&months=' + months : '')
  const goCart = (href: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    navigate(href)
  }
  const block = service.pricing
  const accent = service.accent
  const [yearly, setYearly] = useState(false)
  const [credits, setCredits] = useState<Record<string, number | null>>({})
  const [prices, setPrices] = useState<Record<string, number | null>>({})
  const [stopIdx, setStopIdx] = useState(5)
  useEffect(() => {
    fetch('/api/packages', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const cm: Record<string, number | null> = {}
        const pm: Record<string, number | null> = {}
        for (const p of ((d?.packages ?? []) as { code: string; credits: number | null; price: number | null }[])) {
          cm[p.code] = p.credits
          pm[p.code] = p.price
        }
        setCredits(cm)
        setPrices(pm)
      })
      .catch(() => {})
  }, [])
  if (!block) return null

  const discount = (p: number) => Math.round(p * 0.8)
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US'
  const fmt = (n: number) => n.toLocaleString(locale)
  const topups = block.topups
  // Докупка: «было/стало», курс за 100 кредитов (или 1 000 сообщений) и ползунок объёма — как в референсе.
  const isMessages = (topups?.unit ?? 'credits') === 'messages'
  const unitLabel = isMessages ? t.messagesLabel : t.creditsLabel
  const unitPerMonth = isMessages ? t.messagesPerMonth : t.creditsPerMonth
  const perPackLabel = isMessages ? t.per1000 : t.per100
  const perPack = isMessages ? 1000 : 100
  const LIST_RATE = topups?.listRate ?? 0.4
  const TOPUP_RATE = topups?.topupRate ?? 0.3
  const per100Of = (price: number, amount: number) => Math.round((price / amount) * perPack)
  const plural = (n: number, one: string, few: string, many: string) => {
    const m10 = n % 10
    const m100 = n % 100
    if (m10 === 1 && m100 !== 11) return one
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few
    return many
  }
  const makeLabel = (c: number) => {
    const edits = Math.floor(c / 20)
    const features = Math.floor(c / 100)
    return lang === 'ru'
      ? `≈ ${fmt(edits)} ${plural(edits, 'правка', 'правки', 'правок')} или ${fmt(features)} ${plural(features, 'функция', 'функции', 'функций')}`
      : `≈ ${fmt(edits)} ${edits === 1 ? 'edit' : 'edits'} or ${fmt(features)} ${features === 1 ? 'feature' : 'features'}`
  }
  // Шкала ползунка: кредиты — 100…10 000 (как в референсе); продукт может задать свои ступени.
  const TOPUP_STOPS = topups?.stops ?? [100, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000]
  const customAmount = TOPUP_STOPS[stopIdx]
  const fmtStop = (c: number) =>
    c < 1000 ? String(c) : c % 1000 === 0 ? `${c / 1000}k` : `${(c / 1000).toFixed(1).replace(/\.0$/, '')}k`
  const customPrice = Math.round(customAmount * TOPUP_RATE)
  const customOld = Math.round(customAmount * LIST_RATE)
  // Скидка на докупку — только если курс докупки ниже листового; иначе «без скидки» и без зачёркнутой цены.
  const customHasDisc = customOld > customPrice
  const customDisc = customHasDisc ? Math.round((1 - customPrice / customOld) * 100) : 0

  return (
    <section id="pricing" className="relative overflow-hidden border-t border-ink-line py-20 sm:py-28">
      <span
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[46rem] -translate-x-1/2 rounded-full opacity-15 blur-[120px]"
        style={{ background: accent.solid }}
      />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mb-10 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading kicker={t.kicker} title={block.title} accent={accent.solid} />
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex items-center gap-1 rounded-full border border-ink-line bg-ink-soft p-1" role="group" aria-label={t.kicker}>
              <button
                type="button"
                onClick={() => setYearly(false)}
                aria-pressed={!yearly}
                className="rounded-full px-4 py-2 text-sm font-medium transition-colors"
                style={!yearly ? { background: accent.btn, color: 'var(--color-on-solid)' } : { color: 'var(--color-paper-dim)' }}
              >
                {t.monthly}
              </button>
              <button
                type="button"
                onClick={() => setYearly(true)}
                aria-pressed={yearly}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors"
                style={yearly ? { background: accent.btn, color: 'var(--color-on-solid)' } : { color: 'var(--color-paper-dim)' }}
              >
                {t.yearly}
                <span className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={lime}>
                  {t.save}
                </span>
              </button>
            </div>
            <p className="max-w-sm text-paper-dim">{block.lead}</p>
          </div>
        </div>

        <StaggerGroup className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {block.plans.map((plan) => {
            // Цена — из crm.packages (единый источник: админка «Поддержка» → «Пакеты»);
            // фолбэк на значение из services.ts — только если в базе цены ещё нет.
            const dbPrice = prices[dbCode(plan.key)] ?? null
            const base = dbPrice != null ? dbPrice : plan.price
            const price = yearly ? discount(base) : base
            const featured = Boolean(plan.featured)
            const c = credits[dbCode(plan.key)]
            const vis = PLAN_VISUALS[plan.key]
            const vivid = Boolean(vis)
            const fg = vivid ? 'text-white' : 'text-paper'
            const fgDim = vivid ? 'text-white/65' : 'text-paper-dim'
            const fgSoft = vivid ? 'text-white/50' : 'text-paper-dim'
            const line = vivid ? 'border-white/15' : 'border-ink-line'
            return (
              <StaggerItem key={plan.key}>
                <article
                  className={clsx(
                    'relative flex h-full flex-col overflow-hidden rounded-3xl border p-6',
                    vivid ? 'border-white/10' : 'border-ink-line bg-ink-soft',
                  )}
                  style={vivid ? { background: vis.bg } : undefined}
                >
                  {vivid && (
                    <span
                      className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full opacity-30 blur-[70px]"
                      style={{ background: vis.glow }}
                    />
                  )}
                  <div className="relative">
                    <h3 className={clsx('font-display text-base font-bold leading-tight break-words', fg)}>{plan.name}</h3>
                    <p className={clsx('mt-2 min-h-10 text-sm', fgDim)}>{plan.tagline}</p>

                    <div className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      {base === 0 ? (
                        <span className={clsx('font-display text-4xl font-bold tracking-tight', fg)}>{t.free}</span>
                      ) : (
                        <>
                          {yearly && <span className={clsx('text-sm line-through', fgSoft)}>{base} {t.currency}</span>}
                          <span className={clsx('font-display text-4xl font-bold tracking-tight', fg)}>{price}</span>
                          <span className={clsx('text-sm', fgDim)}>{t.currency}{t.perMonth}</span>
                        </>
                      )}
                      {featured && (
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={lime}>
                          {t.popular}
                        </span>
                      )}
                      {yearly && base > 0 && (
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={lime}>
                          {t.save}
                        </span>
                      )}
                    </div>
                    <span className={clsx('mt-1 block text-xs', fgSoft)}>{yearly && base > 0 ? t.billedYearly : '\u00A0'}</span>

                    {(() => {
                      // Объём — из crm.packages (единый источник), фолбэк на значения services.ts.
                      const volume = (c != null && c > 0 ? c : null) ?? plan.units ?? null
                      if (volume == null) return null
                      return (
                        <div className="mt-4 flex items-center gap-2">
                          <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: vivid ? vis.glow : accent.solid }} />
                          <span className={clsx('text-sm font-semibold', fg)}>
                            {fmt(volume)} {plan.unitsNote ?? unitPerMonth}
                          </span>
                        </div>
                      )
                    })()}
                  </div>

                  <ul className={clsx('relative mt-5 flex-1 space-y-2.5 border-t pt-5', line)}>
                    {plan.features.map((f) => (
                      <li key={f.label} className="flex items-start justify-between gap-3 text-sm">
                        <span className={fgDim}>{f.label}</span>
                        <span
                          className={clsx('shrink-0 font-semibold', f.value === '—' ? fgSoft : fg)}
                          style={f.value === '∞' ? { color: 'var(--color-acid-solid)' } : undefined}
                        >
                          {f.value}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="relative mt-6">
                    <MagneticButton
                      as="a"
                      href={cartHref('package', dbCode(plan.key), yearly ? 12 : 1)}
                      onClick={goCart(cartHref('package', dbCode(plan.key), yearly ? 12 : 1))}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white py-3.5 font-display text-sm font-semibold text-black transition-colors hover:bg-acid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      {t.cta}
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </MagneticButton>
                  </div>
                </article>
              </StaggerItem>
            )
          })}
        </StaggerGroup>

        {topups && (
          <div className="mt-20 sm:mt-28">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{topups.title}</h3>
                <p className="mt-3 max-w-xl text-paper-dim">{topups.lead}</p>
              </div>
              <p className="flex items-center gap-2 text-sm text-paper-dim">
                <Info className="h-4 w-4 shrink-0" />
                {isMessages ? t.topupHintMessages : t.topupHint}
              </p>
            </div>

            <div className="mt-8 space-y-4">
              <div
                className="relative overflow-hidden rounded-2xl border p-6 sm:p-7"
                style={{
                  borderColor: 'var(--color-acid)',
                  background: 'linear-gradient(160deg, rgba(216,255,63,0.10) 0%, rgba(216,255,63,0.02) 100%)',
                }}
              >
                <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-2xl font-bold">{fmt(customAmount)} {unitLabel}</span>
                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ borderColor: 'var(--color-ink-line)', color: 'var(--color-paper-dim)' }}
                      >
                        {t.topupCustom}
                      </span>
                      {customHasDisc && (
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={lime}>
                          −{customDisc}%
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-paper-dim">{isMessages ? t.topupExtra : makeLabel(customAmount)}</p>
                    <div className="mt-6">
                      <div className="relative h-3 text-[10px] leading-none text-paper-dim sm:text-[11px]">
                        {TOPUP_STOPS.map((s, i) => (
                          <span
                            key={s}
                            className={clsx(
                              'absolute top-0 whitespace-nowrap tabular-nums',
                              i === 0 ? '' : i === TOPUP_STOPS.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
                            )}
                            style={{
                              left: `${(i / (TOPUP_STOPS.length - 1)) * 100}%`,
                              ...(i === stopIdx ? { color: 'var(--color-paper)', fontWeight: 600 } : {}),
                            }}
                          >
                            {fmtStop(s)}
                          </span>
                        ))}
                      </div>
                      <div className="relative mt-2 h-6">
                        <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-ink-line" />
                        {TOPUP_STOPS.map((s, i) => (
                          <span
                            key={s}
                            className="pointer-events-none absolute top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full"
                            style={{
                              left: `${(i / (TOPUP_STOPS.length - 1)) * 100}%`,
                              background: i <= stopIdx ? 'var(--color-acid)' : 'var(--color-paper-dim)',
                              opacity: i <= stopIdx ? 1 : 0.45,
                            }}
                          />
                        ))}
                        <span
                          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper shadow-md"
                          style={{ left: `${(stopIdx / (TOPUP_STOPS.length - 1)) * 100}%` }}
                        />
                        <input
                          type="range"
                          min={0}
                          max={TOPUP_STOPS.length - 1}
                          step={1}
                          value={stopIdx}
                          onChange={(e) => setStopIdx(Number(e.target.value))}
                          aria-label={t.topupCustom}
                          aria-valuetext={`${fmt(customAmount)} ${unitLabel}`}
                          className="absolute inset-0 w-full cursor-pointer opacity-0"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
                    <div className="flex items-baseline gap-2">
                      {customHasDisc && <span className="text-sm text-paper-dim line-through">{fmt(customOld)} {t.currency}</span>}
                      <span className="font-display text-3xl font-bold">{fmt(customPrice)} {t.currency}</span>
                    </div>
                    <span className="text-xs text-paper-dim">{fmt(per100Of(customPrice, customAmount))} {t.currency} {perPackLabel}</span>
                    <MagneticButton
                      as="a"
                      href={isMessages ? '#lead' : cartHref('topup', customAmount)}
                      onClick={isMessages ? undefined : goCart(cartHref('topup', customAmount))}
                      className="mt-1 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                      style={{ background: 'var(--color-paper)', color: 'var(--color-ink)' }}
                    >
                      {isMessages ? t.topupRequest : t.topupCta}
                    </MagneticButton>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {topups.bundles.map((b) => {
                  const oldPrice = Math.round(b.amount * LIST_RATE)
                  const hasDisc = oldPrice > b.price
                  const discount = hasDisc ? Math.round((1 - b.price / oldPrice) * 100) : 0
                  return (
                    <div key={b.amount} className="flex flex-col rounded-2xl border border-ink-line bg-ink-soft p-6">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-2xl font-bold">{fmt(b.amount)} {unitLabel}</span>
                        {hasDisc && (
                          <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={lime}>
                            −{discount}%
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-sm text-paper-dim">{isMessages ? t.topupExtra : makeLabel(b.amount)}</p>
                      <div className="mt-auto flex items-end justify-between gap-3 pt-8">
                        <div>
                          {hasDisc && <span className="text-sm text-paper-dim line-through">{fmt(oldPrice)} {t.currency}</span>}
                          <div className="font-display text-3xl font-bold">
                            {fmt(b.price)}
                            <span className="ml-1 text-sm font-normal text-paper-dim">{t.currency}</span>
                          </div>
                          <span className="mt-1 block text-xs text-paper-dim">
                            {fmt(per100Of(b.price, b.amount))} {t.currency} {perPackLabel}
                          </span>
                        </div>
                        <MagneticButton
                          as="a"
                          href={isMessages ? '#lead' : cartHref('topup', b.amount)}
                          onClick={isMessages ? undefined : goCart(cartHref('topup', b.amount))}
                          className="shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                          style={{ background: 'var(--color-paper)', color: 'var(--color-ink)' }}
                        >
                          {isMessages ? t.topupRequest : t.topupCta}
                        </MagneticButton>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {block.enterprise && (
          <div className="mt-20 sm:mt-28">
            <div
              className="relative overflow-hidden rounded-3xl border border-white/10 p-8 sm:p-12"
              style={{ background: 'linear-gradient(150deg,#16162a 0%,#0b0b14 55%,#1a1030 100%)' }}
            >
              <span
                className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full opacity-25 blur-[100px]"
                style={{ background: '#8b6bff' }}
              />
              <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <h3 className="font-display text-3xl font-bold text-white sm:text-4xl">{block.enterprise.title}</h3>
                  <p className="mt-3 text-white/70">{block.enterprise.tagline}</p>
                  <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {block.enterprise.features.map((f) => (
                      <li key={f} className="flex items-center gap-2.5 text-sm text-white/80">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full" style={lime}>
                          <Check className="h-3 w-3" />
                        </span>
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
                <MagneticButton
                  as="a"
                  href="#lead"
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white px-8 py-4 font-display text-sm font-semibold text-black"
                >
                  {t.enterpriseCta}
                  <ArrowUpRight className="h-4 w-4" />
                </MagneticButton>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
