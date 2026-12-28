import { useEffect, useState } from 'react'
import { solutionScenes } from '../../data/solutionScenes'
import type { Lang } from '../../lib/i18n'

export type CatalogButton = { label: string; action: 'cart' | 'discuss' | 'link'; href?: string }
/** Тариф (пакет) товара — приходит из crm.packages через /api/catalog. */
export type CatalogPackage = {
  code: string
  title: string
  /** Английские поля из crm.packages (миграция 0042); null — берём русские. */
  title_en: string | null
  description: string | null
  description_en: string | null
  price: number
  /** Базовая цена до скидки; null — скидки нет. */
  old_price?: number | null
  currency: string
  period: string | null
  /** Месячный объём кредитов пакета поддержки; null/0 — пакет без кредитов. */
  credits: number | null
  limits: Record<string, string | number>
  limits_en: Record<string, string | number> | null
}
export type Advantage = { title: string; text: string }
export type HowStep = { step: string; title: string; text: string }
export type CatalogItem = {
  id: string
  kind: 'service' | 'product'
  slug: string
  title: string
  description: string | null
  details: string | null
  price: number | null
  /** Базовая цена до скидки; null — скидки нет. */
  old_price?: number | null
  currency: string
  buttons: CatalogButton[]
  media_type: 'photo' | 'video' | null
  media_url: string | null
  gallery: string[]
  video_url: string | null
  advantages: Advantage[]
  how_it_works: HowStep[]
  for_whom: string[]
  cta_title: string | null
  cta_text: string | null
  // Английские варианты контента (миграция 0042).
  title_en: string | null
  description_en: string | null
  details_en: string | null
  advantages_en: Advantage[]
  how_it_works_en: HowStep[]
  for_whom_en: string[]
  cta_title_en: string | null
  cta_text_en: string | null
  mascot: boolean
  page: string
  sort: number
  packages: CatalogPackage[]
}

export const catalogCopy = {
  ru: {
    kicker: 'Каталог',
    title: 'Услуги и продукты',
    lead: 'Интернет-магазин ST96: выбирайте услуги и продукты, фильтруйте по категории и оформляйте заказ в пару кликов.',
    search: 'Поиск по названию или описанию…',
    filter: 'Категория',
    all: 'Все',
    services: 'Услуги',
    products: 'Продукты',
    empty: 'Ничего не найдено — попробуйте изменить фильтр или запрос.',
    priceFrom: 'от',
    onRequest: 'цена по запросу',
    details: 'Подробнее',
    servicePage: 'Перейти на страницу услуги',
    addToCart: 'В корзину',
    inCart: 'В корзине',
    discuss: 'Обсудить проект',
    orderNow: 'Оформить заказ',
    howItWorks: 'Как это работает',
    advantages: 'Преимущества',
    forWhom: 'Для кого подходит',
    video: 'Видео',
    plans: 'Тариф',
    perMonth: '/мес',
    free: 'Бесплатно',
    choosePlan: 'Выбрать тариф',
    includes: 'Что входит',
    planAdded: 'Тариф в корзине',
    requestCta: 'Оставить заявку',
    cart: 'Корзина',
    cartEmpty: 'Корзина пуста — добавьте услуги или продукты.',
    total: 'Итого',
    checkout: 'Перейти к оформлению',
    remove: 'Убрать',
    close: 'Закрыть',
    items: 'позиций',
  },
  en: {
    kicker: 'Catalog',
    title: 'Services and products',
    lead: 'The ST96 online store: pick services and products, filter by category and order in a couple of clicks.',
    search: 'Search by title or description…',
    filter: 'Category',
    all: 'All',
    services: 'Services',
    products: 'Products',
    empty: 'Nothing found — try changing the filter or query.',
    priceFrom: 'from',
    onRequest: 'price on request',
    details: 'Details',
    servicePage: 'Open service page',
    addToCart: 'Add to cart',
    inCart: 'In cart',
    discuss: 'Discuss a project',
    orderNow: 'Order now',
    howItWorks: 'How it works',
    advantages: 'Advantages',
    forWhom: 'Who it is for',
    video: 'Video',
    plans: 'Plan',
    perMonth: '/mo',
    free: 'Free',
    choosePlan: 'Choose plan',
    includes: "What's included",
    planAdded: 'Plan in cart',
    requestCta: 'Leave a request',
    cart: 'Cart',
    cartEmpty: 'Your cart is empty — add services or products.',
    total: 'Total',
    checkout: 'Proceed to checkout',
    remove: 'Remove',
    close: 'Close',
    items: 'items',
  },
} as const

export type CatalogCopy = { [K in keyof (typeof catalogCopy)['ru']]: string }

export function formatPrice(value: number, currency: string, lang: Lang): string {
  return value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US') + ' ' + currency
}

/** Есть ли у позиции каталога анимированный баннер (сцена с /ai или созданная в том же стиле). */
export function hasCatalogScene(slug: string) {
  return slug === 'ai-agents' || Boolean(solutionScenes[slug])
}

export type CartLine = {
  id: string
  slug: string
  title: string
  /** Английский заголовок: корзина живёт между переключениями языка. */
  title_en?: string | null
  price: number | null
  currency: string
  /** 'package' — позиция-тариф (в кабинет уходит ?add=package:<code>), иначе услуга/товар. */
  kind?: 'service' | 'package'
  /** Код тарифа в crm.packages (для kind='package'). */
  code?: string
  /** Название тарифа для отображения в корзине. */
  packageTitle?: string
  packageTitle_en?: string | null
}

const CART_KEY = 'st96-catalog-cart'

function readCart(): CartLine[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CART_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === 'string') : []
  } catch {
    return []
  }
}

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>(readCart)
  useEffect(() => {
    try { window.localStorage.setItem(CART_KEY, JSON.stringify(lines)) } catch { /* приватный режим */ }
  }, [lines])
  const has = (id: string) => lines.some((l) => l.id === id)
  const add = (line: CartLine) => setLines((ls) => (ls.some((l) => l.id === line.id) ? ls : [...ls, line]))
  /** Добавляет позицию; для тарифа заменяет прежний тариф этого же товара (в заказе он один). */
  const addLine = (line: CartLine) => setLines((ls) => {
    const keep = line.kind === 'package'
      ? ls.filter((l) => !(l.kind === 'package' && l.id.split(':')[0] === line.id.split(':')[0]))
      : ls
    return keep.some((l) => l.id === line.id) ? keep : [...keep, line]
  })
  const remove = (id: string) => setLines((ls) => ls.filter((l) => l.id !== id))
  const clear = () => setLines([])
  const total = lines.reduce((s, l) => s + (l.price ?? 0), 0)
  return { lines, has, add, addLine, remove, clear, total }
}

export function formatNumber(value: number, lang: Lang): string {
  return value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')
}

/** Локализованное значение: для EN берём английский вариант, если он заполнен. */
export function loc<T>(lang: Lang, ru: T, en: T | null | undefined): T {
  if (lang !== 'en' || en == null) return ru
  if (typeof en === 'string' && !en) return ru
  if (Array.isArray(en) && en.length === 0) return ru
  return en
}

/** Все текстовые поля товара на нужном языке (фолбэк — русский). */
export function itemLoc(item: CatalogItem, lang: Lang) {
  return {
    title: loc(lang, item.title, item.title_en),
    description: loc(lang, item.description, item.description_en),
    details: loc(lang, item.details, item.details_en),
    advantages: loc(lang, item.advantages, item.advantages_en),
    how_it_works: loc(lang, item.how_it_works, item.how_it_works_en),
    for_whom: loc(lang, item.for_whom, item.for_whom_en),
    ctaTitle: loc(lang, item.cta_title, item.cta_title_en),
    ctaText: loc(lang, item.cta_text, item.cta_text_en),
  }
}

/** Лимиты тарифа на нужном языке (числа общие, текстовые значения — из limits_en). */
export function packageLimitsMap(pkg: CatalogPackage, lang: Lang): Record<string, string | number> {
  return lang === 'en' && pkg.limits_en && Object.keys(pkg.limits_en).length ? pkg.limits_en : pkg.limits
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few
  return many
}

/** Подпись объёма кредитов пакета: «1 070 кредитов/мес»; null — у пакета нет кредитов. */
export function packageCredits(pkg: CatalogPackage, lang: Lang): string | null {
  const c = pkg.credits
  if (c == null || c <= 0) return null
  return formatNumber(c, lang) + (lang === 'ru' ? ' кредитов/мес' : ' credits/mo')
}

/** Короткая строка лимитов для списка тарифов: «1 сайт · 1 000 кр.» или «1 проект · 10 правок/мес». */
export function packageShort(pkg: CatalogPackage, lang: Lang): string {
  const out: string[] = []
  const limits = packageLimitsMap(pkg, lang)
  const sites = limits.sites
  const messages = limits.messages
  const credits = limits.credits
  const projects = limits.projects
  const corrections = limits.corrections
  if (typeof sites === 'number') {
    out.push(lang === 'ru' ? sites + ' ' + plural(sites, 'сайт', 'сайта', 'сайтов') : sites + (sites === 1 ? ' site' : ' sites'))
  }
  if (typeof messages === 'number') {
    out.push(formatNumber(messages, lang) + (lang === 'ru' ? ' сообщ./мес' : ' msg/mo'))
  }
  if (typeof credits === 'number') {
    out.push(formatNumber(credits, lang) + (lang === 'ru' ? ' кр.' : ' cr.'))
  }
  if (typeof projects === 'number') {
    out.push(lang === 'ru' ? projects + ' ' + plural(projects, 'проект', 'проекта', 'проектов') : projects + (projects === 1 ? ' project' : ' projects'))
  }
  if (typeof corrections === 'number') {
    out.push(formatNumber(corrections, lang) + (lang === 'ru' ? ' правок/мес' : ' edits/mo'))
  }
  return out.join(' · ')
}

/** Полный набор лимитов выбранного тарифа — плашки «Что входит». */
export function packageLimits(pkg: CatalogPackage, lang: Lang): string[] {
  const ru = lang === 'ru'
  const out: string[] = []
  const limits = packageLimitsMap(pkg, lang)
  const sites = limits.sites
  const messages = limits.messages
  const credits = limits.credits
  if (typeof sites === 'number') out.push((ru ? 'Сайтов: ' : 'Sites: ') + sites)
  if (typeof messages === 'number') out.push((ru ? 'Сообщений/мес: ' : 'Messages/mo: ') + formatNumber(messages, lang))
  if (typeof credits === 'number') out.push((ru ? 'Кредитов: ' : 'Credits: ') + formatNumber(credits, lang))
  const labels: Record<string, [string, string]> = {
    scenarios: ['Сценарии', 'Scenarios'],
    integrations: ['Интеграции', 'Integrations'],
    extra: ['Дополнительно', 'Extras'],
  }
  for (const key of ['scenarios', 'integrations', 'extra']) {
    const v = limits[key]
    if (typeof v === 'string' && v) out.push((ru ? labels[key][0] : labels[key][1]) + ': ' + v)
  }
  // Лимиты пакетов «Поддержки»: проекты/правки/функции/консультации (числа или «∞»).
  const numLabels: Record<string, [string, string]> = {
    projects: ['Проектов', 'Projects'],
    corrections: ['Правок/мес', 'Edits/mo'],
    features: ['Функций/мес', 'Features/mo'],
    consultations: ['Консультаций', 'Consultations'],
  }
  for (const key of ['projects', 'corrections', 'features', 'consultations']) {
    const v = limits[key]
    if (typeof v === 'number' || (typeof v === 'string' && v)) out.push((ru ? numLabels[key][0] : numLabels[key][1]) + ': ' + v)
  }
  return out
}

/** Короткое имя тарифа для каталога: в базе тариф назван «Товар — Тариф». */
export function pkgLabel(pkg: CatalogPackage, itemTitle: string, lang: Lang): string {
  const title = loc(lang, pkg.title, pkg.title_en)
  const prefix = itemTitle + ' — '
  return title.startsWith(prefix) ? title.slice(prefix.length) : title
}

/** Самый дешёвый платный тариф — дефолт выбора и «от … BYN/мес» на карточке. */
export function defaultPackage(item: CatalogItem): CatalogPackage | null {
  if (!item.packages.length) return null
  const paid = item.packages.filter((p) => p.price > 0)
  const list = paid.length ? paid : item.packages
  return list.reduce((a, b) => (b.price < a.price ? b : a))
}

const shortPkg = (full: string, base: string): string => {
  const prefix = base + ' — '
  return full.startsWith(prefix) ? full.slice(prefix.length) : full
}

/** Строка локальной корзины: тариф (package) или обычная услуга/товар. Храним оба языка. */
export function cartLineFor(item: CatalogItem, pkg?: CatalogPackage | null): CartLine {
  const baseEn = item.title_en || item.title
  if (pkg) {
    return {
      id: item.id + ':' + pkg.code,
      slug: pkg.code,
      title: item.title,
      title_en: item.title_en,
      packageTitle: shortPkg(pkg.title, item.title),
      packageTitle_en: pkg.title_en ? shortPkg(pkg.title_en, baseEn) : null,
      price: pkg.price,
      currency: pkg.currency,
      kind: 'package',
      code: pkg.code,
    }
  }
  return { id: item.id, slug: item.slug, title: item.title, title_en: item.title_en, price: item.price, currency: item.currency, kind: 'service' }
}

/** Есть ли в корзине хоть одна позиция этого товара (тариф или услуга). */
export function inCartAny(lines: CartLine[], item: CatalogItem): boolean {
  return lines.some((l) => l.id === item.id || l.id.startsWith(item.id + ':'))
}
