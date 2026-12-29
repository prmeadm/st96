// Настройки экземпляра Sale AI-агента: нормализация конфига виджета, каналов доставки,
// лимитов, сниппет и вычисление статуса продукта. Единый источник для API кабинета,
// публичного рантайма и админки.

import { AUTO_MODEL, CLIENT_MODEL, CUSTOM_PREFIX, CUSTOM_SETTING, isKnownModel, OPENCODE_PREFIX, parseCustom, PRIVATE_HOST } from '../../../st96_leads_bot/Consalt-agent/models'

type Db = any

/** Платформа, на которую клиент ставит скрипт: влияет только на инструкцию установки. */
export type Platform = 'custom' | 'tilda' | 'wordpress' | 'bitrix24'

/** Методика продаж (docs/SALE-AGENT-SPEC.md §6.1): влияет на системный промпт агента. */
export type SalesMethodology =
  | 'consultative'
  | 'spin'
  | 'aida'
  | 'challenger'
  | 'pas'
  | 'fab'
  | 'strict_script'
  | 'custom'

/** Характер/персона агента. */
export type Persona = 'friendly' | 'expert' | 'business' | 'youth' | 'premium' | 'humorous'

/** Глубина диалога: быстрый лид ↔ глубокая квалификация. */
export type DialogDepth = 'quick_lead' | 'balanced' | 'deep'

/** Периодичность сводки работы агента (docs/SALE-AGENT-MODULE.md §2, доставка). */
export type SummaryInterval = 'daily' | 'weekly'

/* ── Внешний вид виджета: маскот + аксессуары + тема чата + место ────────────
 * Клиент выбирает только из наборов, которые предложены глобальными
 * настройками продукта (app_settings.sale_agent_product, правит админ-панель).
 * Значения вне набора отбрасываются в normalizeConfig. */

export type MascotTheme = 'acid' | 'pink' | 'violet' | 'paper' | 'ink'
export const MASCOT_THEMES: MascotTheme[] = ['acid', 'pink', 'violet', 'paper', 'ink']
export type MascotAccessory = 'scarf' | 'glasses' | 'earrings'
export const MASCOT_ACCESSORIES: MascotAccessory[] = ['scarf', 'glasses', 'earrings']
export type AccessoryColor = 'pink' | 'acid' | 'violet' | 'paper' | 'ink'
export const ACCESSORY_COLORS: AccessoryColor[] = ['pink', 'acid', 'violet', 'paper', 'ink']
export type ChatTheme = 'acid' | 'pink' | 'violet' | 'paper'
export const CHAT_THEMES: ChatTheme[] = ['acid', 'pink', 'violet', 'paper']
export type WidgetPosition = 'right' | 'left'

/** Основной цвет интерфейса чата для каждой темы (совпадает с акцентом сайта). */
export const CHAT_ACCENTS: Record<ChatTheme, string> = {
  acid: '#d8ff3f',
  pink: '#ff5fa8',
  violet: '#8b6bff',
  paper: '#f5f4ef',
}

export type WidgetAppearance = {
  mascot: MascotTheme
  accessories: MascotAccessory[]
  accessory_color: AccessoryColor
  chat: ChatTheme
  position: WidgetPosition
}

/** Что разрешено предлагать клиенту: наборы из глобальных настроек продукта. */
export type AppearanceOptions = {
  mascot: MascotTheme[]
  accessories: MascotAccessory[]
  accessory_colors: AccessoryColor[]
  chat: ChatTheme[]
  positions: WidgetPosition[]
}

export type ProductFeatures = {
  /** Озвучивание ответов (Web Speech). */
  voice: boolean
  /** Форма заявки внутри виджета. */
  lead_form: boolean
  /** Действия на сайте клиента (переходы/подсветка) — общий выключатель. */
  site_actions: boolean
  /** Проактивные подсказки. */
  proactive: boolean
  /** Сводка работы агента клиенту. */
  summary: boolean
  /** Доступные каналы наполнения каталога (правит админ-панель). */
  catalog_site: boolean
  catalog_feed: boolean
  catalog_database: boolean
  /** Разрешённые интерактивные действия (общий site_actions + конкретное). */
  action_navigate: boolean
  action_scroll: boolean
  action_highlight: boolean
  action_form: boolean
  /** Карточка товара в чате (с кнопкой перехода на страницу товара). */
  action_product: boolean
  /** Добавление товара в корзину сайта клиента. */
  action_cart: boolean
}

/** Источник каталога у агента. */
export type CatalogMode = 'off' | 'site' | 'feed' | 'database'

/** Настройки каталога конкретного агента (клиент/техспециалист). */
export type CatalogConfig = {
  mode: CatalogMode
  site: { max_pages: number; include_services: boolean }
  feed: { url: string | null; format: 'yml' | 'xml' }
}

/** Какие действия клиент разрешил виджету на своём сайте. */
export type InteractivityConfig = {
  navigate: boolean
  scroll: boolean
  highlight: boolean
  lead: boolean
  /** Показывать карточку товара в чате. */
  product: boolean
  /** Добавлять товары в корзину сайта. */
  cart: boolean
}

export type ProductSettings = {
  appearance: AppearanceOptions
  features: ProductFeatures
  defaults: WidgetAppearance
}

export const DEFAULT_APPEARANCE: WidgetAppearance = {
  mascot: 'acid',
  accessories: [],
  accessory_color: 'pink',
  chat: 'acid',
  position: 'right',
}

export const DEFAULT_APPEARANCE_OPTIONS: AppearanceOptions = {
  mascot: [...MASCOT_THEMES],
  accessories: [...MASCOT_ACCESSORIES],
  accessory_colors: [...ACCESSORY_COLORS],
  chat: [...CHAT_THEMES],
  positions: ['right', 'left'],
}

export const DEFAULT_FEATURES: ProductFeatures = {
  voice: true,
  lead_form: true,
  site_actions: true,
  proactive: false,
  summary: true,
  catalog_site: true,
  catalog_feed: true,
  catalog_database: true,
  action_navigate: true,
  action_scroll: true,
  action_highlight: true,
  action_form: true,
  action_product: true,
  action_cart: true,
}

export const DEFAULT_CATALOG: CatalogConfig = {
  mode: 'off',
  site: { max_pages: 30, include_services: true },
  feed: { url: null, format: 'yml' },
}

export const DEFAULT_INTERACTIVITY: InteractivityConfig = {
  navigate: true,
  scroll: true,
  highlight: true,
  lead: true,
  product: true,
  cart: true,
}

export const DEFAULT_PRODUCT_SETTINGS: ProductSettings = {
  appearance: DEFAULT_APPEARANCE_OPTIONS,
  features: DEFAULT_FEATURES,
  defaults: DEFAULT_APPEARANCE,
}

const chatFromAccent = (accent: unknown): ChatTheme => {
  if (typeof accent !== 'string') return DEFAULT_APPEARANCE.chat
  const a = accent.toLowerCase()
  const hit = (Object.keys(CHAT_ACCENTS) as ChatTheme[]).find((k) => CHAT_ACCENTS[k] === a)
  return hit ?? DEFAULT_APPEARANCE.chat
}

/** Своя модель клиента: OpenAI-совместимый адрес и модель, ключ — только в secrets_enc агента. */
export type LlmClient = { baseUrl: string; model: string }

export type WidgetConfig = {
  name: string
  greeting: string
  tone: 'friendly' | 'expert' | 'concise' | 'sales'
  /** Акцент чата — вычисляется из appearance.chat (оставлен для старых клиентов). */
  accent: string
  position: WidgetPosition
  appearance: WidgetAppearance
  lang: 'ru' | 'en'
  privacy_url: string | null
  platform: Platform
  methodology: SalesMethodology
  persona: Persona
  /** 0 — мягкий консультант, 10 — активный продавец. */
  persistence: number
  depth: DialogDepth
  /** Правила-запреты (пресеты кабинета + свои правила). */
  forbidden: string[]
  /** Свой промпт (для methodology = custom / strict_script). */
  custom_prompt: string | null
  /** Модель ИИ этого виджета: auto (глобальная настройка) | id каталога Google | custom:<id> | opencode:<id> | client. */
  llm_model: string
  /** Адрес и модель своей модели клиента (llm_model = client); ключ хранится зашифрованным в секретах. */
  llm_client: LlmClient | null
  /** Источник каталога и его настройки. */
  catalog: CatalogConfig
  /** Разрешённые интерактивные действия на сайте клиента. */
  interactivity: InteractivityConfig
}

export type DeliveryConfig = {
  email: { enabled: boolean; addresses: string[] }
  telegram: { enabled: boolean; chat_id: string | null; thread_id: string | null }
  webhook: { enabled: boolean; url: string | null }
  /** Сводка работы агента в каналы клиента (бот/email). */
  summary: { enabled: boolean; interval: SummaryInterval }
}

export type AgentLimits = { messages_per_min: number; credits_per_message: number; ip_messages_per_min: number; ip_messages_per_day: number }

export const DEFAULT_CONFIG: WidgetConfig = {
  name: 'AI-агент',
  greeting: 'Здравствуйте! Чем могу помочь?',
  tone: 'friendly',
  accent: CHAT_ACCENTS.acid,
  position: 'right',
  appearance: { ...DEFAULT_APPEARANCE, accessories: [] },
  lang: 'ru',
  privacy_url: null,
  platform: 'custom',
  methodology: 'consultative',
  persona: 'friendly',
  persistence: 5,
  depth: 'balanced',
  forbidden: [],
  custom_prompt: null,
  llm_model: 'auto',
  llm_client: null,
  catalog: { mode: 'off', site: { max_pages: 30, include_services: true }, feed: { url: null, format: 'yml' } },
  interactivity: { navigate: true, scroll: true, highlight: true, lead: true, product: true, cart: true },
}

export const DEFAULT_LIMITS: AgentLimits = { messages_per_min: 20, credits_per_message: 1, ip_messages_per_min: 15, ip_messages_per_day: 200 }

const TONES = new Set(['friendly', 'expert', 'concise', 'sales'])
const PLATFORMS = new Set<Platform>(['custom', 'tilda', 'wordpress', 'bitrix24'])
const METHODOLOGIES = new Set<SalesMethodology>(['consultative', 'spin', 'aida', 'challenger', 'pas', 'fab', 'strict_script', 'custom'])
const PERSONAS = new Set<Persona>(['friendly', 'expert', 'business', 'youth', 'premium', 'humorous'])
const DEPTHS = new Set<DialogDepth>(['quick_lead', 'balanced', 'deep'])
const INTERVALS = new Set<SummaryInterval>(['daily', 'weekly'])
const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '')
const oneOf = <T extends string>(v: unknown, set: Set<T>, fallback: T): T => (typeof v === 'string' && set.has(v as T) ? (v as T) : fallback)

/** Сайт без схемы дополняем https://; мусор отбрасываем. */
export function normalizeSiteUrl(raw: unknown): string | null {
  const s = str(raw, 500)
  if (!s) return null
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s)
    if (!/^https?:$/.test(u.protocol)) return null
    if (!u.hostname.includes('.')) return null
    return u.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

/** Список правил-запретов: строки, дедупликация, ограничение длины и числа. */
function normalizeForbidden(v: unknown, fallback: string[]): string[] {
  if (!Array.isArray(v)) return fallback
  const out: string[] = []
  for (const item of v) {
    const s = str(item, 200)
    if (s && !out.includes(s)) out.push(s)
    if (out.length >= 20) break
  }
  return out
}

/** Проверка своей модели клиента: только https, без логина/пароля, не внутренний хост, нормализованный адрес. */
function parseLlmClient(raw: unknown): LlmClient | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const model = typeof o.model === 'string' ? o.model.trim() : ''
  if (!/^[A-Za-z0-9._:/@-]{1,100}$/.test(model)) return null
  let u: URL
  try {
    u = new URL(String(o.baseUrl ?? '').trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  if (PRIVATE_HOST.test(u.hostname)) return null
  return { baseUrl: u.origin + u.pathname.replace(/\/$/, ''), model }
}

/** llm_client из запроса: невалидно → prev (если валиден), иначе null. */
export function normalizeLlmClient(raw: unknown, prev?: unknown): LlmClient | null {
  const fallback = parseLlmClient(prev)
  if (raw === undefined) return fallback
  return parseLlmClient(raw) ?? fallback
}

export function normalizeConfig(raw: unknown, prev?: unknown, options: AppearanceOptions = DEFAULT_APPEARANCE_OPTIONS, defaults?: WidgetAppearance, productFeatures?: ProductFeatures): WidgetConfig {
  const base = { ...DEFAULT_CONFIG, ...(prev && typeof prev === 'object' ? (prev as Partial<WidgetConfig>) : {}) }
  const seedAppearance: WidgetAppearance = defaults && typeof defaults === 'object' ? defaults : DEFAULT_APPEARANCE
  const baseAppearance: WidgetAppearance = {
    ...seedAppearance,
    ...(base.appearance && typeof base.appearance === 'object' ? base.appearance : {}),
    accessories: Array.isArray(base.appearance?.accessories) ? [...base.appearance.accessories] : [],
  }
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const tone = typeof r.tone === 'string' && TONES.has(r.tone) ? (r.tone as WidgetConfig['tone']) : base.tone
  const persistence = r.persistence !== undefined
    ? (Number.isFinite(Number(r.persistence)) ? Math.min(10, Math.max(0, Math.round(Number(r.persistence)))) : base.persistence)
    : base.persistence

  // Наборы из глобальных настроек продукта; пустой набор трактуем как «все известные».
  const allowed = {
    mascot: options.mascot?.length ? options.mascot : MASCOT_THEMES,
    accessories: options.accessories?.length ? options.accessories : MASCOT_ACCESSORIES,
    accessory_colors: options.accessory_colors?.length ? options.accessory_colors : ACCESSORY_COLORS,
    chat: options.chat?.length ? options.chat : CHAT_THEMES,
    positions: options.positions?.length ? options.positions : (['right', 'left'] as WidgetPosition[]),
  }
  const one = <T extends string>(v: unknown, set: readonly T[], fallback: T): T =>
    typeof v === 'string' && (set as readonly string[]).includes(v) ? (v as T) : fallback
  const fallbackAppearance: WidgetAppearance = {
    mascot: one(baseAppearance.mascot, allowed.mascot, allowed.mascot[0]),
    accessories: baseAppearance.accessories.filter((a) => (allowed.accessories as string[]).includes(a)),
    accessory_color: one(baseAppearance.accessory_color, allowed.accessory_colors, allowed.accessory_colors[0]),
    chat: one(baseAppearance.chat, allowed.chat, allowed.chat[0]),
    position: one(baseAppearance.position, allowed.positions, allowed.positions[0]),
  }

  // Новый формат — appearance{}; старый — accent/position в корне конфига.
  let appearance = fallbackAppearance
  if (r.appearance !== undefined) {
    const a = r.appearance && typeof r.appearance === 'object' ? (r.appearance as Record<string, unknown>) : {}
    const accessories = Array.isArray(a.accessories)
      ? Array.from(new Set(a.accessories
          .filter((x): x is string => typeof x === 'string')
          .filter((x) => (allowed.accessories as string[]).includes(x))
          .map((x) => x as MascotAccessory))).slice(0, 3)
      : fallbackAppearance.accessories
    appearance = {
      mascot: one(a.mascot, allowed.mascot, fallbackAppearance.mascot),
      accessories,
      accessory_color: one(a.accessory_color, allowed.accessory_colors, fallbackAppearance.accessory_color),
      chat: one(a.chat, allowed.chat, fallbackAppearance.chat),
      position: one(a.position, allowed.positions, fallbackAppearance.position),
    }
  } else {
    appearance = {
      ...fallbackAppearance,
      chat: r.accent !== undefined ? chatFromAccent(r.accent) : fallbackAppearance.chat,
      position: r.position !== undefined ? one(r.position, allowed.positions, fallbackAppearance.position) : fallbackAppearance.position,
    }
  }

  // Каталог: режим ограничен тем, что разрешил продукт (admin-panel).
  const pf = productFeatures ?? DEFAULT_FEATURES
  const catalogAllowed: CatalogMode[] = []
  if (pf.catalog_site) catalogAllowed.push('site')
  if (pf.catalog_feed) catalogAllowed.push('feed')
  if (pf.catalog_database) catalogAllowed.push('database')
  const rc = r.catalog && typeof r.catalog === 'object' ? (r.catalog as Record<string, unknown>) : {}
  const baseCat = base.catalog && typeof base.catalog === 'object' ? (base.catalog as Record<string, unknown>) : {}
  const prevSite = baseCat.site && typeof baseCat.site === 'object' ? (baseCat.site as Record<string, unknown>) : {}
  const prevFeed = baseCat.feed && typeof baseCat.feed === 'object' ? (baseCat.feed as Record<string, unknown>) : {}
  const prevMode = typeof baseCat.mode === 'string' ? baseCat.mode : DEFAULT_CATALOG.mode
  const rawMode = typeof rc.mode === 'string' ? rc.mode : prevMode
  const mode: CatalogMode = rawMode === 'off' ? 'off' : (catalogAllowed as string[]).includes(rawMode) ? (rawMode as CatalogMode) : (prevMode as CatalogMode)
  const siteRaw = rc.site && typeof rc.site === 'object' ? (rc.site as Record<string, unknown>) : {}
  const feedRaw = rc.feed && typeof rc.feed === 'object' ? (rc.feed as Record<string, unknown>) : {}
  const prevPages = Number(prevSite.max_pages ?? DEFAULT_CATALOG.site.max_pages)
  const maxPagesRaw = Number(siteRaw.max_pages ?? prevPages)
  const prevUrl = typeof prevFeed.url === 'string' ? prevFeed.url : null
  const catalog: CatalogConfig = {
    mode,
    site: {
      max_pages: Number.isFinite(maxPagesRaw) ? Math.min(100, Math.max(5, Math.round(maxPagesRaw))) : prevPages,
      include_services: typeof siteRaw.include_services === 'boolean' ? siteRaw.include_services : (typeof prevSite.include_services === 'boolean' ? prevSite.include_services : true),
    },
    feed: {
      url: feedRaw.url !== undefined ? normalizeSiteUrl(feedRaw.url) : prevUrl,
      format: feedRaw.format === 'xml' ? 'xml' : feedRaw.format === 'yml' ? 'yml' : (prevFeed.format === 'xml' ? 'xml' : 'yml'),
    },
  }

  // Интерактивность: клиент может выключить любое действие; продукт — мастер-выключатель.
  const ri = r.interactivity && typeof r.interactivity === 'object' ? (r.interactivity as Record<string, unknown>) : {}
  const pi = base.interactivity ?? DEFAULT_INTERACTIVITY
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  const interactivity: InteractivityConfig = {
    navigate: bool(ri.navigate, pi.navigate),
    scroll: bool(ri.scroll, pi.scroll),
    highlight: bool(ri.highlight, pi.highlight),
    lead: bool(ri.lead, pi.lead),
    product: bool(ri.product, pi.product),
    cart: bool(ri.cart, pi.cart),
  }

  // Модель ИИ: 'auto' (глобальная настройка), id каталога Google, custom:<id> (проверка
  // существования своей модели — в productSaveResponse, там есть доступ к app_settings),
  // opencode:<id> (модель подписки владельца) или client (своя модель на ключе клиента).
  const rawLlm = r.llm_model !== undefined ? r.llm_model : base.llm_model
  const llmRaw = typeof rawLlm === 'string' ? rawLlm.trim() : ''
  const llmKnown = !!llmRaw && (
    isKnownModel(llmRaw as unknown) ||
    llmRaw.startsWith(CUSTOM_PREFIX) ||
    llmRaw === CLIENT_MODEL ||
    (llmRaw.startsWith(OPENCODE_PREFIX) && /^opencode:[A-Za-z0-9._-]{1,100}$/.test(llmRaw))
  )
  const llmModel = llmKnown ? llmRaw : AUTO_MODEL
  const llmClient = normalizeLlmClient(r.llm_client !== undefined ? r.llm_client : base.llm_client, base.llm_client)

  return {
    name: r.name !== undefined ? str(r.name, 80) || DEFAULT_CONFIG.name : base.name,
    greeting: r.greeting !== undefined ? str(r.greeting, 500) || DEFAULT_CONFIG.greeting : base.greeting,
    tone,
    accent: CHAT_ACCENTS[appearance.chat],
    position: appearance.position,
    appearance,
    lang: r.lang === 'en' ? 'en' : r.lang === 'ru' ? 'ru' : base.lang,
    privacy_url: r.privacy_url !== undefined ? normalizeSiteUrl(r.privacy_url) : base.privacy_url ?? null,
    platform: oneOf(r.platform, PLATFORMS, base.platform),
    methodology: oneOf(r.methodology, METHODOLOGIES, base.methodology),
    persona: oneOf(r.persona, PERSONAS, base.persona),
    persistence,
    depth: oneOf(r.depth, DEPTHS, base.depth),
    forbidden: r.forbidden !== undefined ? normalizeForbidden(r.forbidden, base.forbidden) : base.forbidden,
    llm_model: llmModel,
    llm_client: llmClient,
    custom_prompt: r.custom_prompt !== undefined
      ? (typeof r.custom_prompt === 'string' && r.custom_prompt.trim() ? str(r.custom_prompt, 2000) : null)
      : base.custom_prompt ?? null,
    catalog,
    interactivity,
  }
}

/** Читает глобальные настройки продукта из app_settings; ошибка/пусто → значения по умолчанию. */
export async function loadProductSettings(db: Db): Promise<ProductSettings> {
  try {
    const { data } = await db.from('app_settings').select('value').eq('key', 'sale_agent_product').maybeSingle()
    return normalizeProductSettings((data as { value?: unknown } | null)?.value)
  } catch {
    return DEFAULT_PRODUCT_SETTINGS
  }
}

/** Глобально выбранная модель ИИ (Настройки → Модель); null — не выбрана ('auto' поведение). */
export async function loadModelSetting(db: Db): Promise<string | null> {
  try {
    const { data } = await db.from('app_settings').select('value').eq('key', 'llm_model').maybeSingle()
    const v = (data as { value?: unknown } | null)?.value
    return typeof v === 'string' && v.trim() ? v.trim() : null
  } catch {
    return null
  }
}

/** Свои модели (OpenAI-совместимые сервисы) из app_settings; ошибка/пусто → []. */
export async function loadCustomModels(db: Db) {
  try {
    const { data } = await db.from('app_settings').select('value').eq('key', CUSTOM_SETTING).maybeSingle()
    const v = (data as { value?: unknown } | null)?.value
    return parseCustom(typeof v === 'string' ? v : null)
  } catch {
    return []
  }
}

/** Приводит сохранённые глобальные настройки к безопасному виду (только известные значения). */
export function normalizeProductSettings(raw: unknown): ProductSettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const app = r.appearance && typeof r.appearance === 'object' ? (r.appearance as Record<string, unknown>) : {}
  const list = <T extends string>(v: unknown, known: readonly T[], fallback: T[]): T[] => {
    if (!Array.isArray(v)) return fallback
    const out = Array.from(new Set(v.filter((x): x is string => typeof x === 'string').filter((x) => (known as readonly string[]).includes(x)))) as T[]
    return out.length ? out : fallback
  }
  const appearance: AppearanceOptions = {
    mascot: list(app.mascot, MASCOT_THEMES, MASCOT_THEMES),
    accessories: list(app.accessories, MASCOT_ACCESSORIES, MASCOT_ACCESSORIES),
    accessory_colors: list(app.accessory_colors, ACCESSORY_COLORS, ACCESSORY_COLORS),
    chat: list(app.chat, CHAT_THEMES, CHAT_THEMES),
    positions: list(app.positions, ['right', 'left'] as WidgetPosition[], ['right', 'left'] as WidgetPosition[]),
  }
  const f = r.features && typeof r.features === 'object' ? (r.features as Record<string, unknown>) : {}
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  const features: ProductFeatures = {
    voice: flag(f.voice, DEFAULT_FEATURES.voice),
    lead_form: flag(f.lead_form, DEFAULT_FEATURES.lead_form),
    site_actions: flag(f.site_actions, DEFAULT_FEATURES.site_actions),
    proactive: flag(f.proactive, DEFAULT_FEATURES.proactive),
    summary: flag(f.summary, DEFAULT_FEATURES.summary),
    catalog_site: flag(f.catalog_site, DEFAULT_FEATURES.catalog_site),
    catalog_feed: flag(f.catalog_feed, DEFAULT_FEATURES.catalog_feed),
    catalog_database: flag(f.catalog_database, DEFAULT_FEATURES.catalog_database),
    action_navigate: flag(f.action_navigate, DEFAULT_FEATURES.action_navigate),
    action_scroll: flag(f.action_scroll, DEFAULT_FEATURES.action_scroll),
    action_highlight: flag(f.action_highlight, DEFAULT_FEATURES.action_highlight),
    action_form: flag(f.action_form, DEFAULT_FEATURES.action_form),
    action_product: flag(f.action_product, DEFAULT_FEATURES.action_product),
    action_cart: flag(f.action_cart, DEFAULT_FEATURES.action_cart),
  }
  const d = r.defaults && typeof r.defaults === 'object' ? (r.defaults as Record<string, unknown>) : {}
  const one = <T extends string>(v: unknown, set: readonly T[], fallback: T): T =>
    typeof v === 'string' && (set as readonly string[]).includes(v) ? (v as T) : fallback
  const defaults: WidgetAppearance = {
    mascot: one(d.mascot, appearance.mascot, appearance.mascot[0]),
    accessories: Array.isArray(d.accessories)
      ? d.accessories.filter((x): x is string => typeof x === 'string').filter((x) => (appearance.accessories as string[]).includes(x)).slice(0, 3) as MascotAccessory[]
      : [],
    accessory_color: one(d.accessory_color, appearance.accessory_colors, appearance.accessory_colors[0]),
    chat: one(d.chat, appearance.chat, appearance.chat[0]),
    position: one(d.position, appearance.positions, appearance.positions[0]),
  }
  return { appearance, features, defaults }
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i

/** Доставка заявок: email-адреса (до 5), Telegram-чат, webhook. Секреты здесь не хранятся. */
export function normalizeDelivery(raw: unknown, prev?: unknown): DeliveryConfig {
  const p = (prev && typeof prev === 'object' ? prev : {}) as Partial<DeliveryConfig>
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: DeliveryConfig = {
    email: {
      enabled: p.email?.enabled ?? false,
      addresses: Array.isArray(p.email?.addresses) ? [...p.email!.addresses] : [],
    },
    telegram: {
      enabled: p.telegram?.enabled ?? false,
      chat_id: p.telegram?.chat_id ?? null,
      thread_id: p.telegram?.thread_id ?? null,
    },
    webhook: { enabled: p.webhook?.enabled ?? false, url: p.webhook?.url ?? null },
    summary: {
      enabled: p.summary?.enabled ?? false,
      interval: oneOf(p.summary?.interval, INTERVALS, 'daily'),
    },
  }

  if (r.summary && typeof r.summary === 'object') {
    const s = r.summary as Record<string, unknown>
    if (typeof s.enabled === 'boolean') out.summary.enabled = s.enabled
    if (s.interval !== undefined) out.summary.interval = oneOf(s.interval, INTERVALS, out.summary.interval)
  }

  if (r.email && typeof r.email === 'object') {
    const e = r.email as Record<string, unknown>
    if (Array.isArray(e.addresses)) {
      out.email.addresses = Array.from(new Set(
        e.addresses.map((a) => str(a, 160)).filter((a) => EMAIL_RE.test(a)),
      )).slice(0, 5)
    }
    out.email.enabled = typeof e.enabled === 'boolean' ? e.enabled : out.email.enabled
    if (!out.email.addresses.length) out.email.enabled = false
  }

  if (r.telegram && typeof r.telegram === 'object') {
    const t = r.telegram as Record<string, unknown>
    if (t.chat_id !== undefined) {
      const id = str(t.chat_id, 64).replace(/\s+/g, '')
      out.telegram.chat_id = /^-?\d{3,32}$/.test(id) ? id : null
    }
    if (t.thread_id !== undefined) {
      const th = str(t.thread_id, 32).replace(/\s+/g, '')
      out.telegram.thread_id = /^\d{1,16}$/.test(th) ? th : null
    }
    out.telegram.enabled = typeof t.enabled === 'boolean' ? t.enabled : out.telegram.enabled
    if (!out.telegram.chat_id) out.telegram.enabled = false
  }

  if (r.webhook && typeof r.webhook === 'object') {
    const w = r.webhook as Record<string, unknown>
    if (w.url !== undefined) {
      const url = normalizeSiteUrl(w.url)
      out.webhook.url = url && url.startsWith('https://') ? url : null
    }
    out.webhook.enabled = typeof w.enabled === 'boolean' ? w.enabled : out.webhook.enabled
    if (!out.webhook.url) out.webhook.enabled = false
  }

  return out
}

export function normalizeLimits(raw: unknown, prev?: unknown): AgentLimits {
  const p = (prev && typeof prev === 'object' ? prev : {}) as Partial<AgentLimits>
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
  }
  return {
    messages_per_min: num(r.messages_per_min, p.messages_per_min ?? DEFAULT_LIMITS.messages_per_min, 1, 120),
    credits_per_message: num(r.credits_per_message, p.credits_per_message ?? DEFAULT_LIMITS.credits_per_message, 1, 10),
    ip_messages_per_min: num(r.ip_messages_per_min, p.ip_messages_per_min ?? DEFAULT_LIMITS.ip_messages_per_min, 1, 120),
    ip_messages_per_day: num(r.ip_messages_per_day, p.ip_messages_per_day ?? DEFAULT_LIMITS.ip_messages_per_day, 1, 10000),
  }
}

export function embedSnippet(publicKey: string, lang: 'ru' | 'en' = 'ru'): string {
  return '<script src="https://st96.by/embed/sale-agent.js" data-agent-key="' + publicKey +
    '" data-lang="' + lang + '" defer></script>'
}

// ───────── Платформы и инструкция установки (docs/SALE-AGENT-MODULE.md §6) ─────────

export type PlatformOption = { key: Platform; label: string }

export function platformOptions(lang: 'ru' | 'en' = 'ru'): PlatformOption[] {
  const labels: Record<Platform, { ru: string; en: string }> = {
    custom: { ru: 'Свой сайт / другой конструктор', en: 'Custom website / other' },
    tilda: { ru: 'Tilda', en: 'Tilda' },
    wordpress: { ru: 'WordPress', en: 'WordPress' },
    bitrix24: { ru: 'Битрикс24 (сайт)', en: 'Bitrix24 (site)' },
  }
  return (['custom', 'tilda', 'wordpress', 'bitrix24'] as Platform[]).map((k) => ({
    key: k,
    label: lang === 'en' ? labels[k].en : labels[k].ru,
  }))
}

/** Пошаговая инструкция установки сниппета под выбранную платформу (локализована). */
export function installInstructions(platform: Platform, lang: 'ru' | 'en' = 'ru'): string[] {
  const isEn = lang === 'en'
  const steps: Record<Platform, { ru: string[]; en: string[] }> = {
    custom: {
      ru: [
        'Скопируйте код сниппета выше.',
        'Вставьте его перед закрывающим тегом </body> на всех страницах сайта.',
        'Сохраните и опубликуйте изменения — агент появится в углу страницы через пару секунд.',
      ],
      en: [
        'Copy the snippet above.',
        'Paste it right before the closing </body> tag on every page of the site.',
        'Save and publish — the agent appears in the corner within seconds.',
      ],
    },
    tilda: {
      ru: [
        'В Tilda откройте библиотеку блоков и добавьте блок «Другое» → «T123 — HTML-код».',
        'Вставьте код сниппета в поле блока и сохраните.',
        'Разместите блок на нужных страницах (или в общем блоке, который наследуется всеми страницами).',
        'Опубликуйте страницы — агент появится в углу.',
      ],
      en: [
        'In Tilda, open the block library and add “Other” → “T123 — HTML code”.',
        'Paste the snippet into the block and save.',
        'Place the block on the pages you need (or into a shared block inherited by all pages).',
        'Publish the pages — the agent appears in the corner.',
      ],
    },
    wordpress: {
      ru: [
        'Установите плагин «Insert Headers and Footers» (или откройте «Внешний вид» → «Редактор темы» → footer.php).',
        'Вставьте код сниппета в подвал (перед </body>).',
        'Либо добавьте блок «Пользовательский HTML» в футер через редактор блоков.',
        'Сохраните — агент появится на всех страницах сайта.',
      ],
      en: [
        'Install the “Insert Headers and Footers” plugin (or open Appearance → Theme editor → footer.php).',
        'Paste the snippet into the footer (before </body>).',
        'Or add a “Custom HTML” block to the footer via the block editor.',
        'Save — the agent appears on every page.',
      ],
    },
    bitrix24: {
      ru: [
        'Откройте «Настройки» → «Настройки продукта» → «Сайты» → выберите ваш сайт.',
        'В шаблоне сайта найдите файл footer.php (шаблон подвала).',
        'Вставьте код сниппета перед </body> и сохраните.',
        'Очистите кэш сайта — агент появится в углу страницы.',
      ],
      en: [
        'Open Settings → Product settings → Sites and select your site.',
        'In the site template, open footer.php (the footer template).',
        'Paste the snippet before </body> and save.',
        'Clear the site cache — the agent appears in the corner.',
      ],
    },
  }
  return isEn ? steps[platform].en : steps[platform].ru
}

/** Маска ключа клиента: только последние 4 знака, полный ключ наружу не отдаётся. */
export const maskTail = (key: string): string => '***' + key.slice(-4)

export function maskKey(key: string | null | undefined): string {
  if (!key) return '—'
  return key.length <= 8 ? key : key.slice(0, 6) + '…' + key.slice(-4)
}

export function hasTelegramSecret(secretsEnc: unknown): boolean {
  const s = (secretsEnc && typeof secretsEnc === 'object' ? secretsEnc : {}) as Record<string, unknown>
  return typeof s.telegram_bot_token === 'string' && s.telegram_bot_token.includes('.')
}

export function hasWebhookSecret(secretsEnc: unknown): boolean {
  const s = (secretsEnc && typeof secretsEnc === 'object' ? secretsEnc : {}) as Record<string, unknown>
  return typeof s.webhook_secret === 'string' && s.webhook_secret.includes('.')
}

export type Readiness = { install: boolean; delivery: boolean; knowledge: boolean }
export type ProductStatus = 'draft' | 'active' | 'paused' | 'expired'

/** Готовность продукта: скрипт ставился, канал доставки рабочий, база знаний заполнена. */
export function readiness(agent: { last_seen_at?: string | null; delivery?: unknown; knowledge_text?: string | null }, knowledgeRows = 0): Readiness {
  const d = (agent.delivery && typeof agent.delivery === 'object' ? agent.delivery : {}) as Partial<DeliveryConfig>
  const delivery = Boolean(
    (d.email?.enabled && (d.email.addresses?.length ?? 0) > 0) ||
    (d.telegram?.enabled && d.telegram.chat_id) ||
    (d.webhook?.enabled && d.webhook.url),
  )
  const text = typeof agent.knowledge_text === 'string' ? agent.knowledge_text.trim() : ''
  return {
    install: Boolean(agent.last_seen_at),
    delivery,
    knowledge: text.length >= 200 || knowledgeRows > 0,
  }
}

/** Статус продукта для кабинета: expired вычисляется, в БД не хранится. */
export function productStatus(agent: { status?: string | null }, hasActivePeriod: boolean, ready = true): ProductStatus {
  if (agent.status === 'paused') return 'paused'
  if (!hasActivePeriod) return 'expired'
  // status в БД — только ручная пауза; «активен» вычисляется по готовности продукта (контракт §4)
  return ready ? 'active' : 'draft'
}

/** Активный период пакета агента для проекта (или null). Пакеты поддержки не считаются. */
export async function activeAgentPeriod(db: Db, projectId: string | null): Promise<{
  id: string; package_id: string | null; period_end: string; credits_limit: number; credits_used: number
} | null> {
  if (!projectId) return null
  const { data } = await db
    .from('package_periods')
    .select('id, package_id, period_end, credits_limit, credits_used, status, packages!inner(kind)')
    .eq('project_id', projectId)
    .eq('status', 'active')
    .eq('packages.kind', 'agent')
    .gt('period_end', new Date().toISOString())
    .order('period_end', { ascending: false })
    .limit(1)
  const row = (data ?? [])[0]
  return row ?? null
}

/** Есть ли у проекта хоть один период пакета агента (для провижининга/статуса). */
export async function hasAgentPackage(db: Db, projectId: string | null): Promise<boolean> {
  if (!projectId) return false
  const { data } = await db
    .from('package_periods')
    .select('id, package_id')
    .eq('project_id', projectId)
    .in('status', ['active', 'pending_activation'])
    .limit(10)
  const rows = (data ?? []) as { package_id: string | null }[]
  const ids = Array.from(new Set(rows.map((r) => r.package_id).filter((id): id is string => !!id)))
  if (!ids.length) return false
  const { data: pkgs } = await db.from('packages').select('id, kind').in('id', ids)
  return ((pkgs ?? []) as { kind?: string }[]).some((p) => p.kind === 'agent')
}
