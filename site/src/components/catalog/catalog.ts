import { useEffect, useState } from 'react'
import type { Lang } from '../../lib/i18n'

export type CatalogButton = { label: string; action: 'cart' | 'discuss' | 'link'; href?: string }
/** Тариф (пакет) товара — приходит из crm.packages через /api/catalog. */
export type CatalogPackage = {
  code: string
  title: string
  description: string | null
  price: number
  currency: string
  period: string | null
  limits: Record<string, string | number>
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
    trialCta: 'Запросить 14 дней',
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
    trialCta: 'Start 14-day trial',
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

export type CartLine = {
  id: string
  slug: string
  title: string
  price: number | null
  currency: string
  /** 'package' — позиция-тариф (в кабинет уходит ?add=package:<code>), иначе услуга/товар. */
  kind?: 'service' | 'package'
  /** Код тарифа в crm.packages (для kind='package'). */
  code?: string
  /** Название тарифа для отображения в корзине. */
  packageTitle?: string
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

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few
  return many
}

/** Короткая строка лимитов для списка тарифов: «1 сайт · 3 000 сообщ./мес». */
export function packageShort(pkg: CatalogPackage, lang: Lang): string {
  const out: string[] = []
  const sites = pkg.limits.sites
  const messages = pkg.limits.messages
  if (typeof sites === 'number') {
    out.push(lang === 'ru' ? sites + ' ' + plural(sites, 'сайт', 'сайта', 'сайтов') : sites + (sites === 1 ? ' site' : ' sites'))
  }
  if (typeof messages === 'number') {
    out.push(formatNumber(messages, lang) + (lang === 'ru' ? ' сообщ./мес' : ' msg/mo'))
  }
  return out.join(' · ')
}

/** Полный набор лимитов выбранного тарифа — плашки «Что входит». */
export function packageLimits(pkg: CatalogPackage, lang: Lang): string[] {
  const ru = lang === 'ru'
  const out: string[] = []
  const sites = pkg.limits.sites
  const messages = pkg.limits.messages
  if (typeof sites === 'number') out.push((ru ? 'Сайтов: ' : 'Sites: ') + sites)
  if (typeof messages === 'number') out.push((ru ? 'Сообщений/мес: ' : 'Messages/mo: ') + formatNumber(messages, lang))
  const labels: Record<string, [string, string]> = {
    scenarios: ['Сценарии', 'Scenarios'],
    integrations: ['Интеграции', 'Integrations'],
    extra: ['Дополнительно', 'Extras'],
  }
  for (const key of ['scenarios', 'integrations', 'extra']) {
    const v = pkg.limits[key]
    if (typeof v === 'string' && v) out.push((ru ? labels[key][0] : labels[key][1]) + ': ' + v)
  }
  return out
}

/** Короткое имя тарифа для каталога: в базе тариф назван «Товар — Тариф». */
export function pkgLabel(pkg: CatalogPackage, itemTitle: string): string {
  const prefix = itemTitle + ' — '
  return pkg.title.startsWith(prefix) ? pkg.title.slice(prefix.length) : pkg.title
}

/** Самый дешёвый платный тариф — дефолт выбора и «от … BYN/мес» на карточке. */
export function defaultPackage(item: CatalogItem): CatalogPackage | null {
  if (!item.packages.length) return null
  const paid = item.packages.filter((p) => p.price > 0)
  const list = paid.length ? paid : item.packages
  return list.reduce((a, b) => (b.price < a.price ? b : a))
}

/** Строка локальной корзины: тариф (package) или обычная услуга/товар. */
export function cartLineFor(item: CatalogItem, pkg?: CatalogPackage | null): CartLine {
  if (pkg) {
    return {
      id: item.id + ':' + pkg.code,
      slug: pkg.code,
      title: item.title,
      packageTitle: pkgLabel(pkg, item.title),
      price: pkg.price,
      currency: pkg.currency,
      kind: 'package',
      code: pkg.code,
    }
  }
  return { id: item.id, slug: item.slug, title: item.title, price: item.price, currency: item.currency, kind: 'service' }
}

/** Есть ли в корзине хоть одна позиция этого товара (тариф или услуга). */
export function inCartAny(lines: CartLine[], item: CatalogItem): boolean {
  return lines.some((l) => l.id === item.id || l.id.startsWith(item.id + ':'))
}
