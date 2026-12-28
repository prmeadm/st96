import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Check, Coins, Info, MessageCircle, Minus } from 'lucide-react'
import clsx from 'clsx'
import type { Service } from '../../../../crm/shared/data/services'
import { monthlyPrice, secondSitePercent, type DiscountKind } from '../../../../crm/shared/discounts'
import SectionHeading from '../ui/SectionHeading'
import { StaggerGroup, StaggerItem } from '../ui/Reveal'
import MagneticButton from '../ui/MagneticButton'
import { localePath, useLang } from '../../lib/i18n'

const copy = {
  ru: {
    kicker: 'Тарифы',
    monthly: 'Месячная',
    yearly: 'Годовая',
    until: 'до',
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
    save: 'Скидка',
    addSecondSite: 'Добавить второй сайт',
    secondSitePrice: 'Второй сайт',
    creditsPerYear: 'кредитов за год',
    metricsTitle: 'Эффективность',
    featureHint: 'Пояснение',
    metricLabels: {
      speed: 'Скорость ответа',
      accuracy: 'Точность ответов',
      power: 'Производительность модели',
    },
  },
  en: {
    kicker: 'Pricing',
    monthly: 'Monthly',
    yearly: 'Annual',
    until: 'until',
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
    save: 'Save',
    addSecondSite: 'Add a second website',
    secondSitePrice: 'Second website',
    creditsPerYear: 'credits / year',
    metricsTitle: 'Performance',
    featureHint: 'Details',
    metricLabels: {
      speed: 'Response speed',
      accuracy: 'Answer accuracy',
      power: 'Model performance',
    },
  },
} as const

/** Лаймовый бейдж — как в референсе: насыщенный лайм + чёрный текст. */
const lime = { background: 'var(--color-acid-solid)', color: 'var(--color-on-solid)' } as const

/** Код пакета в базе (packages.code) — единый ключ между админкой и сайтом. */
const dbCode = (key: string) => (key.startsWith('support-') ? key.slice('support-'.length) : key)

/** Блок пакетов: кредиты (из базы) + цена, переключатель месяц/год, докупка кредитов и «Интерпрайс». */
export default function Pricing({ service }: { service: Service }) {
  const lang = useLang()
  const navigate = useNavigate()
  const t = copy[lang]
  const cartHref = (kind: 'package' | 'topup', value: string | number, months = 1, extra = '') =>
    localePath(lang, '/cabinet') + '?add=' + kind + ':' + value + (months > 1 ? '&months=' + months : '') + extra
  const goCart = (href: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    navigate(href)
  }
  const block = service.pricing
  const accent = service.accent
  const [yearly, setYearly] = useState(false)
  const [credits, setCredits] = useState<Record<string, number | null>>({})
  const [prices, setPrices] = useState<Record<string, number | null>>({})
  const [discounts, setDiscounts] = useState<Record<string, { kind: DiscountKind; value: number; ends_at: string | null } | null>>({})
  const [stopIdx, setStopIdx] = useState(5)
  const reduceMotion = useReducedMotion() ?? false
  useEffect(() => {
    fetch('/api/packages', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const cm: Record<string, number | null> = {}
        const pm: Record<string, number | null> = {}
        const dm: Record<string, { kind: DiscountKind; value: number; ends_at: string | null } | null> = {}
        for (const p of ((d?.packages ?? []) as { code: string; credits: number | null; price: number | null; discount?: { kind: DiscountKind; value: number; ends_at: string | null } | null }[])) {
          cm[p.code] = p.credits
          pm[p.code] = p.price
          dm[p.code] = p.discount ?? null
        }
        setCredits(cm)
        setPrices(pm)
        setDiscounts(dm)
      })
      .catch(() => {})
  }, [])
  if (!block) return null

  const locale = lang === 'ru' ? 'ru-RU' : 'en-US'
  const fmt = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 })
  const until = (iso: string | null) => {
    if (!iso) return ''
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  }
  const promoPercent = Math.max(0, ...Object.values(discounts).filter(Boolean).map((d) => (d!.kind === 'percent' ? d!.value : 0)))
  const yearlySave = '−' + Math.round(20 + promoPercent) + '%'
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
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[46rem] -translate-x-1/2 rounded-full opacity-15 glow-soft"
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
                  {yearlySave}
                </span>
              </button>
            </div>
            {block.lead && <p className="max-w-sm text-paper-dim">{block.lead}</p>}
          </div>
        </div>

        <StaggerGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {block.plans.map((plan, i) => {
            // Цена — из crm.packages (единый источник: админка «Поддержка» → «Пакеты»);
            // фолбэк на значение из services.ts — только если в базе цены ещё нет.
            const dbPrice = prices[dbCode(plan.key)] ?? null
            const base = dbPrice != null ? dbPrice : plan.price
            const planDiscount = discounts[dbCode(plan.key)] ?? null
            const price = monthlyPrice(base, yearly, planDiscount)
            const hasDisc = base > 0 && price < base
            const discPct = hasDisc ? Math.round((1 - price / base) * 100) : 0
            const featured = Boolean(plan.featured)
            const c = credits[dbCode(plan.key)]
            // Объём — из crm.packages (единый источник), фолбэк на значения services.ts.
            const monthlyVolume = (c != null && c > 0 ? c : null) ?? plan.units ?? null
            // При годовой оплате период 12 месяцев, поэтому и кредитов за период в 12 раз больше.
            const volume = monthlyVolume != null ? (yearly ? monthlyVolume * 12 : monthlyVolume) : null
            const volumeNote = yearly ? t.creditsPerYear : plan.unitsNote ?? unitPerMonth
            const secondPct = secondSitePercent(dbCode(plan.key))
            const secondPrice = monthlyPrice(base, yearly, planDiscount, secondPct)
            const secondHref = cartHref('package', dbCode(plan.key), yearly ? 12 : 1, '&second=1')
            // Шапка карточки: два радиальных пятна от акцента услуги, сила и угол
            // зависят от индекса плана — у каждой карточки свой оттенок при одной палитре.
            const band = `radial-gradient(115% 95% at 12% 0%, color-mix(in oklab, ${accent.from} ${40 + ((i % 3) * 5)}%, transparent) 0%, transparent 62%), radial-gradient(70% 60% at 100% 0%, color-mix(in oklab, ${accent.to} ${12 + ((i % 2) * 4)}%, transparent) 0%, transparent 55%)`
            return (
              <StaggerItem key={plan.key} className="h-full">
                <article className="relative flex h-full flex-col overflow-hidden rounded-3xl border border-ink-line bg-ink-soft p-5 transition-colors duration-300 hover:border-paper-dim/40 sm:p-6 lg:p-7">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-72"
                    style={{ background: band }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 opacity-20 glow-soft"
                    style={{ background: accent.from }}
                  />

                  <div className="relative flex flex-1 flex-col">
                    <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                      {featured && (
                        <span
                          className="rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap"
                          style={lime}
                        >
                          {t.popular}
                        </span>
                      )}
                      {hasDisc && (
                        <span
                          className="rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap"
                          style={lime}
                        >
                          −{discPct}%
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg leading-[1.15] font-bold tracking-tight break-words sm:text-xl lg:text-2xl">
                      {plan.name}
                    </h3>
                    <p className="mt-2 min-h-10 text-sm leading-snug text-paper-dim">{plan.tagline}</p>

                    <div className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      {base === 0 ? (
                        <span className="font-display text-4xl font-bold tracking-tight break-words sm:text-[2.75rem]">
                          {t.free}
                        </span>
                      ) : (
                        <>
                          {hasDisc && (
                            <span className="text-lg text-paper-dim line-through decoration-paper-dim/60">
                              {fmt(base)} {t.currency}
                            </span>
                          )}
                          <span className="font-display text-[2.5rem] leading-none font-bold tracking-tight sm:text-[2.75rem]">
                            {fmt(price)}
                          </span>
                          <span className="text-sm text-paper-dim">{t.currency}{t.perMonth}</span>
                        </>
                      )}
                    </div>
                    {hasDisc && (
                      <div className="mt-1 text-xs font-semibold" style={{ color: accent.solid }}>
                        {t.save}: −{fmt(base - price)} {t.currency}
                      </div>
                    )}
                    <div className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-paper-dim">
                      {yearly && base > 0 && <span>{t.billedYearly}</span>}
                      {hasDisc && planDiscount?.ends_at && (
                        <span>{t.until} {until(planDiscount.ends_at)}</span>
                      )}
                    </div>

                    <MagneticButton
                      as="a"
                      href={cartHref('package', dbCode(plan.key), yearly ? 12 : 1)}
                      onClick={goCart(cartHref('package', dbCode(plan.key), yearly ? 12 : 1))}
                      strength={10}
                      className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-paper py-3.5 font-display text-sm font-semibold text-ink transition-[background-color,color,scale] duration-200 ease-out hover:bg-acid-solid hover:text-on-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper active:scale-[0.98]"
                    >
                      {t.cta}
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </MagneticButton>

                    {secondPct > 0 && (
                      <>
                        <MagneticButton
                          as="a"
                          href={secondHref}
                          onClick={goCart(secondHref)}
                          strength={10}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-paper/25 py-3 font-display text-sm font-semibold text-paper transition-colors duration-200 hover:border-acid-solid hover:text-acid-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper active:scale-[0.98]"
                        >
                          {t.addSecondSite}
                          <span className="rounded-full px-1.5 py-0.5 text-[11px] font-bold" style={lime}>
                            −{secondPct}%
                          </span>
                        </MagneticButton>
                        <p className="mt-2 text-center text-xs text-paper-dim">
                          {t.secondSitePrice}:{' '}
                          <span className="font-semibold text-paper">
                            {fmt(secondPrice)} {t.currency}{t.perMonth}
                          </span>
                          {' · '}
                          {t.save}: −{fmt(base - secondPrice)} {t.currency}
                        </p>
                      </>
                    )}

                    {volume != null && (
                      <div className="mt-5 flex items-center gap-2.5">
                        <span
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
                          style={{ background: accent.soft, color: accent.btn }}
                          aria-hidden="true"
                        >
                          {isMessages ? (
                            <MessageCircle className="h-3.5 w-3.5" />
                          ) : (
                            <Coins className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <span className="min-w-0 text-sm leading-snug">
                          <span className="font-semibold tabular-nums">{fmt(volume)}</span>{' '}
                          <span className="text-paper-dim">{volumeNote}</span>
                        </span>
                      </div>
                    )}

                    {/* Эффективность: компактный список с барами, растут от пакета к пакету. */}
                    {plan.metrics && plan.metrics.length > 0 && (
                      <div className="mt-5 rounded-2xl border border-ink-line/70 bg-ink/40 p-3.5">
                        <p className="text-[10px] font-semibold tracking-[0.14em] text-paper-dim uppercase">
                          {t.metricsTitle}
                        </p>
                        <ul className="mt-2.5 space-y-2">
                          {plan.metrics.map((m, mi) => {
                            const metricLabel = t.metricLabels[m.key as keyof typeof t.metricLabels] ?? m.key
                            return (
                              <li key={m.key}>
                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                  <span className="min-w-0 text-paper-dim">{metricLabel}</span>
                                  <span className="font-semibold tabular-nums">{m.value}</span>
                                </div>
                                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-line" aria-hidden="true">
                                  {reduceMotion ? (
                                    <span
                                      className="block h-full rounded-full"
                                      style={{ width: `${m.value}%`, background: `linear-gradient(90deg, ${accent.from}, ${accent.to})` }}
                                    />
                                  ) : (
                                    <motion.span
                                      className="block h-full rounded-full"
                                      style={{
                                        width: `${m.value}%`,
                                        background: `linear-gradient(90deg, ${accent.from}, ${accent.to})`,
                                        transformOrigin: 'left center',
                                      }}
                                      initial={{ scaleX: 0 }}
                                      whileInView={{ scaleX: 1 }}
                                      viewport={{ once: true, margin: '-80px' }}
                                      transition={{ duration: 0.5, delay: 0.25 + mi * 0.05, ease: [0.16, 1, 0.3, 1] }}
                                    />
                                  )}
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )}

                    <ul className="mt-5 flex-1 space-y-2.5 border-t border-ink-line pt-5">
                      {plan.features.map((f) => {
                        const excluded =
                          f.included !== undefined
                            ? !f.included
                            : f.value === '—' || /^Не /.test(f.value ?? '')
                        // Пояснение (hint) живёт только в плашке при наведении — без дубля «Включено / Не включено» в строке.
                        const value = !f.hint && f.value && f.value !== '—' && !/^(Не )?Включ/.test(f.value) ? f.value : null
                        const accented = value === '∞'
                        return (
                          <li key={f.label} className="group relative flex items-start gap-2.5 text-sm leading-snug">
                            <span
                              className={clsx(
                                'mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full',
                                excluded && 'border border-ink-line text-paper-dim',
                              )}
                              style={excluded ? undefined : { background: accent.btn, color: 'var(--color-on-solid)' }}
                              aria-hidden="true"
                            >
                              {excluded ? (
                                <Minus className="h-2.5 w-2.5" strokeWidth={3} />
                              ) : (
                                <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                              )}
                            </span>
                            <span className="min-w-0">
                              <span className={excluded ? 'text-paper-dim' : 'text-paper-dim'}>{f.label}</span>
                              {value && (
                                <>
                                  <span className="mx-1.5 text-paper-dim/40" aria-hidden="true">·</span>
                                  <span
                                    className={clsx('font-semibold', excluded ? 'text-paper-dim' : 'text-paper')}
                                    style={accented ? { color: accent.btn } : undefined}
                                  >
                                    {value}
                                  </span>
                                </>
                              )}
                              {f.hint && (
                                <button
                                  type="button"
                                  className="ml-1 inline-flex translate-y-px cursor-help items-center rounded-full text-paper-dim/70 transition-colors hover:text-paper focus-visible:text-paper focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-paper-dim"
                                  aria-label={`${t.featureHint}: ${f.label}`}
                                >
                                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </span>
                            {f.hint && (
                              <span
                                role="tooltip"
                                style={{ maxWidth: 'min(260px, 100%)' }}
                                className="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-2 w-max rounded-xl border border-paper-dim/20 bg-ink px-3 py-2 text-xs leading-snug font-medium text-paper opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                              >
                                {f.hint}
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ul>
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
                className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full opacity-25 glow-soft"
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
