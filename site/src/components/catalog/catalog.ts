import { useEffect, useState } from 'react'
import type { Lang } from '../../lib/i18n'

export type CatalogButton = { label: string; action: 'cart' | 'discuss' | 'link'; href?: string }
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

export type CartLine = { id: string; slug: string; title: string; price: number | null; currency: string }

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
  const remove = (id: string) => setLines((ls) => ls.filter((l) => l.id !== id))
  const clear = () => setLines([])
  const total = lines.reduce((s, l) => s + (l.price ?? 0), 0)
  return { lines, has, add, remove, clear, total }
}
