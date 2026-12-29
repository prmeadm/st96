// Общие типы модуля Sale AI-агента (кабинет клиента, API и админка).
// snake_case как в БД/API — UI переводит подписи сам.

export type ProductStatus = 'draft' | 'active' | 'paused' | 'expired'

export type AgentCredits = {
  period_left: number
  topup_left: number
  total_left: number
  period_end: string | null
}

/** Короткая карточка продукта в списке «Продукты» кабинета. */
export type CabinetProduct = {
  agent_id: string
  client_id: string
  project_id: string | null
  project_title: string | null
  package_code: string | null
  package_title: string | null
  package_title_en: string | null
  site_url: string | null
  status: ProductStatus
  /** null — пакет агента не оплачен (агент остался после окончания периода). */
  period_end: string | null
  auto_renew: boolean
  credits: AgentCredits
  /** Готовность к работе: установлен скрипт, настроена доставка заявок, заполнена база знаний. */
  readiness: {
    install: boolean
    delivery: boolean
    knowledge: boolean
  }
  leads_total: number
  messages_total: number
  last_activity_at: string | null
  created_at: string
}

export type AgentDeliveryEmail = { enabled: boolean; addresses: string[] }
export type AgentDeliveryTelegram = {
  enabled: boolean
  chat_id: string | null
  thread_id: string | null
  /** Токен бота клиента хранится на сервере зашифрованным; в браузер не отдаётся. */
  has_token: boolean
  bot_username: string | null
}
export type AgentDeliveryWebhook = { enabled: boolean; url: string | null; has_secret: boolean }
export type AgentDeliverySummary = { enabled: boolean; interval: 'daily' | 'weekly' }
export type AgentDelivery = {
  email: AgentDeliveryEmail
  telegram: AgentDeliveryTelegram
  webhook: AgentDeliveryWebhook
  summary: AgentDeliverySummary
}

export type Platform = 'custom' | 'tilda' | 'wordpress' | 'bitrix24'
export type SalesMethodology =
  | 'consultative' | 'spin' | 'aida' | 'challenger' | 'pas' | 'fab' | 'strict_script' | 'custom'
export type Persona = 'friendly' | 'expert' | 'business' | 'youth' | 'premium' | 'humorous'
export type DialogDepth = 'quick_lead' | 'balanced' | 'deep'

export type MascotTheme = 'acid' | 'pink' | 'violet' | 'paper' | 'ink'
export type MascotAccessory = 'scarf' | 'glasses' | 'earrings'
export type AccessoryColor = 'pink' | 'acid' | 'violet' | 'paper' | 'ink'
export type ChatTheme = 'acid' | 'pink' | 'violet' | 'paper'

export type WidgetAppearance = {
  mascot: MascotTheme
  accessories: MascotAccessory[]
  accessory_color: AccessoryColor
  chat: ChatTheme
  position: 'right' | 'left'
}

export type AppearanceOptions = {
  mascot: MascotTheme[]
  accessories: MascotAccessory[]
  accessory_colors: AccessoryColor[]
  chat: ChatTheme[]
  positions: ('right' | 'left')[]
}

export type ProductFeatures = {
  voice: boolean
  lead_form: boolean
  site_actions: boolean
  proactive: boolean
  summary: boolean
  catalog_site: boolean
  catalog_feed: boolean
  catalog_database: boolean
  action_navigate: boolean
  action_scroll: boolean
  action_highlight: boolean
  action_form: boolean
  action_product: boolean
  action_cart: boolean
}

export type CatalogMode = 'off' | 'site' | 'feed' | 'database'
export type CatalogConfig = {
  mode: CatalogMode
  site: { max_pages: number; include_services: boolean }
  feed: { url: string | null; format: 'yml' | 'xml' }
}
export type InteractivityConfig = {
  navigate: boolean
  scroll: boolean
  highlight: boolean
  lead: boolean
  product: boolean
  cart: boolean
}

/** Состояние синхронизации каталога (только чтение для кабинета). */
export type CatalogStatus = {
  mode: CatalogMode
  sync: 'idle' | 'running' | 'ok' | 'error'
  items: number
  last_sync_at: string | null
  error: string | null
  /** Для режима database: заявка на подключение ушла техспециалисту. */
  tech_pending: boolean
}

export type AgentWidgetConfig = {
  name: string
  greeting: string
  tone: 'friendly' | 'expert' | 'concise' | 'sales'
  /** Акцент чата: вычисляется сервером из appearance.chat. */
  accent: string
  position: 'right' | 'left'
  appearance: WidgetAppearance
  lang: 'ru' | 'en'
  privacy_url: string | null
  platform: Platform
  methodology: SalesMethodology
  persona: Persona
  /** 0 — мягкий консультант, 10 — активный продавец. */
  persistence: number
  depth: DialogDepth
  forbidden: string[]
  custom_prompt: string | null
  /** Модель ИИ виджета: auto (глобальная настройка) | id каталога Google | custom:<id> | opencode:<id> | client. */
  llm_model: string
  /** Адрес и модель своей модели клиента (llm_model = client); ключ на сервере зашифрован. */
  llm_client: { baseUrl: string; model: string } | null
  catalog: CatalogConfig
  interactivity: InteractivityConfig
}

/** Данные установки: платформа, список платформ, пошаговая инструкция. */
export type AgentInstall = {
  platform: Platform
  platforms: { key: Platform; label: string }[]
  steps: string[]
}

export type CabinetProductDetail = CabinetProduct & {
  public_key: string
  embed_snippet: string
  config: AgentWidgetConfig
  /** Модель ИИ и наличие ключа клиента: сам ключ наружу не отдаётся, только маска. */
  llm: { model: string; has_client_key: boolean; key_mask: string | null }
  /** Наборы внешнего вида из глобальных настроек продукта (правит админ-панель). */
  appearance_options: AppearanceOptions
  /** Включённые функции продукта (глобально, клиент не выключает). */
  features: ProductFeatures
  /** Текущее состояние наполнения каталога. */
  catalog_status: CatalogStatus
  install: AgentInstall
  knowledge_text: string
  delivery: AgentDelivery
  limits: { messages_per_min: number; credits_per_message: number; ip_messages_per_min?: number; ip_messages_per_day?: number }
  usage: {
    messages_today: number
    messages_total: number
    leads_total: number
    last_7d: { day: string; messages: number; leads: number }[]
  }
  leads_recent: {
    id: string
    name: string | null
    contact: string | null
    context: string | null
    status: string
    source_page: string | null
    created_at: string
    delivered: string[]
    failed: string[]
  }[]
}

export type CabinetProductSave = {
  id: string
  site_url?: string | null
  knowledge_text?: string | null
  config?: Partial<AgentWidgetConfig>
  delivery?: {
    email?: { enabled?: boolean; addresses?: string[] }
    telegram?: { enabled?: boolean; chat_id?: string | null; thread_id?: string | null }
    webhook?: { enabled?: boolean; url?: string | null }
    summary?: { enabled?: boolean; interval?: 'daily' | 'weekly' }
  }
  /** Секреты пишутся только на сервер; пустая строка = не менять. */
  secrets?: {
    telegram_bot_token?: string
    webhook_secret?: string
    llm_api_key?: string
  }
  clear_secrets?: ('telegram_bot_token' | 'webhook_secret' | 'llm_api_key')[]
}

export type CabinetProductsResponse = { products: CabinetProduct[] }
export type CabinetProductResponse = { product: CabinetProductDetail }
