// Общие типы кабинета клиента (API и сайт). Формат — snake_case как в БД,
// чтобы не плодить маппинг; UI переводит подписи и статусы.

export type CabinetOnboardingStatus = 'telegram_required' | 'complete'

export type CabinetProfile = {
  client_id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  name: string | null
  phone: string | null
  company: string | null
  language: 'ru' | 'en'
  telegram_username: string | null
  telegram_linked_at: string | null
  onboarding_status: CabinetOnboardingStatus
}

export type CabinetBootstrap = {
  profile: CabinetProfile
  created: boolean
  linked_existing: boolean
}

export type CabinetProject = {
  id: string
  title: string | null
  domain: string | null
  platform: string | null
  public_url: string | null
  package_code: string | null
  package_title: string | null
  /** Английское название пакета для /en/cabinet (fallback — package_title). */
  package_title_en?: string | null
  period_end: string | null
  credits_left: number
}

export type CabinetTask = {
  id: string
  project_id: string | null
  project_title: string | null
  request_text: string
  status: string
  st_credits: number
  created_at: string
}

export type CabinetOrder = {
  id: string
  number: string
  kind: string
  status: string
  amount: number
  currency: string
  payer_type: string
  created_at: string
  project_title: string | null
  documents_count: number
  items: string[]
  /** Английские названия позиций (параллельный items массив; null — перевода нет). */
  items_en?: (string | null)[]
  receipt_id: string | null
  payment: {
    id: string
    status: string
    amount_minor: number
    currency: string
    provider: string
    paid_at: string | null
    created_at: string
    md_order_id: string | null
    bank_status: number | null
  } | null
}

export type CabinetDocument = {
  id: string
  kind: 'invoice' | 'act' | 'receipt'
  number: string
  status: 'draft' | 'issued' | 'void'
  amount: number
  currency: string
  issued_at: string | null
  order_id: string | null
  order_number: string | null
  file_available: boolean
  source: 'document' | 'legacy'
}

export type CabinetSummary = {
  profile: CabinetProfile
  projects: CabinetProject[]
  credits: {
    period_left: number
    topup_left: number
    total_left: number
    period_end: string | null
  }
  tasks_recent: CabinetTask[]
  orders_recent: CabinetOrder[]
  documents_recent: CabinetDocument[]
  cart_count: number
  alerts: string[]
}

export type CabinetApiError = { error: { code: string; message: string } }
// ── Модули продуктов и услуг (кабинет v2) ─────────────────────────────────────
// Модуль — оплаченный экземпляр продукта ИЛИ услуги, привязанный к проекту.
// Детали по типу продукта (config/knowledge/delivery и т.п.) добавляются в CabinetModuleDetail
// на следующих фазах; здесь — общий контракт списка и карточки.
export type ProductType =
  | 'sale_agent'
  | 'support'
  | 'ai_agents'
  | 'web_apps'
  | 'saas'
  | 'custom'
  | 'service'

export type ModuleStatus = 'draft' | 'active' | 'paused' | 'expired' | 'done'

export type ModuleCredits = {
  period_left: number
  topup_left: number
  total_left: number
  /** Сколько кредитов входит в оплаченный пакет (из Каталога). */
  included: number
  period_end: string | null
}

export type ModuleDocument = {
  id: string
  kind: 'invoice' | 'act' | 'receipt'
  number: string
  status: 'draft' | 'issued' | 'void'
}

/** Проект внутри модуля (модуль = оплаченный продукт, проектов может быть несколько). */
export type ModuleProject = {
  id: string
  title: string | null
  auto_renew: boolean
  period_end: string | null
  credits_left: number
  status: ModuleStatus
}

export type CabinetModule = {
  module_id: string
  product_type: ProductType
  product_title: string
  product_title_en: string | null
  /** Код пакета (`crm.packages.code`) — для повторной покупки/второго сайта. */
  package_code?: string | null
  /** Первичный (первый) проект — для обратной совместимости; полный список в projects. */
  project_id: string | null
  project_title: string | null
  projects: ModuleProject[]
  status: ModuleStatus
  /** Конец оплаченного периода (продукты). */
  period_end: string | null
  /** Дедлайн (разовые услуги); null для продуктов. */
  deadline: string | null
  auto_renew: boolean
  credits: ModuleCredits
  documents: ModuleDocument[]
  stats: {
    leads?: number
    messages?: number
    tasks?: number
  }
}

export type CabinetModulesResponse = { modules: CabinetModule[] }

// ── Клиентский статус заказа (единый для дашборда, списка и карточки) ──────────
export type ClientOrderStatus =
  | 'pending_payment'
  | 'paid_processing'
  | 'paid'
  | 'fulfilled'
  | 'cancelled'
  | 'expired'

/**
 * Производный статус для клиента: учитывает и статус заказа, и статус платежа.
 * pending_payment + payment.paid → paid_processing («Оплата получена, обрабатываем»),
 * чтобы клиент не видел «Ожидает оплаты» после списания денег.
 */
export function orderDisplayStatus(
  order: { status: string },
  payment: { status: string } | null | undefined,
): ClientOrderStatus {
  if (order.status === 'cancelled') return 'cancelled'
  if (order.status === 'expired') return 'expired'
  if (order.status === 'fulfilled') return 'fulfilled'
  if (order.status === 'paid') return 'paid'
  if (order.status === 'pending_payment') {
    if (payment && payment.status === 'paid') return 'paid_processing'
    return 'pending_payment'
  }
  return 'pending_payment'
}
