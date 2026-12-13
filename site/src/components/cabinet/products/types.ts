// Общие типы экранов «Продукты» (Sale AI-агент) в кабинете клиента.

import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductT } from './i18n'

export type Lang = 'ru' | 'en'

/** Хелпер запросов кабинета: пробрасывается из Cabinet.tsx, чтобы не дублировать fetch/refresh. */
export type Api = <T>(action: string, init?: RequestInit, query?: Record<string, string | undefined>) => Promise<T>

/** Перевод кода ошибки API в человеческий текст (ERR_MSG + fallback в Cabinet.tsx). */
export type ErrText = (e: string | null | undefined, lang: Lang) => string

/** Подразделы экрана продукта. */
export type ProductSubTab = 'settings' | 'appearance' | 'integration' | 'billing' | 'support' | 'analytics'

export type CabinetTab = 'overview' | 'tasks' | 'modules' | 'orders' | 'documents' | 'profile'

/** Всё, что нужно подэкранам продукта от страницы кабинета. */
export type ProductCtx = {
  api: Api
  errText: ErrText
  t: ProductT
  lang: Lang
  /** Локализованная дата (уже с учётом языка страницы). */
  date: (s: string | null) => string
  /** Продукт изменился на сервере — обновляем состояние страницы. */
  onChanged: (p: CabinetProductDetail) => void
  /** Перечитать продукт (например, после перевыпуска ключа или смены статуса). */
  onReload: () => Promise<CabinetProductDetail | null>
  onBack: () => void
  goTab: (tab: CabinetTab) => void
  /** Добавить кредиты в корзину кабинета и перейти к оформлению. */
  onTopup: (credits: number) => Promise<void>
}
