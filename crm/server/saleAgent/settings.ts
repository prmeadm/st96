// Настройки экземпляра Sale AI-агента: нормализация конфига виджета, каналов доставки,
// лимитов, сниппет и вычисление статуса продукта. Единый источник для API кабинета,
// публичного рантайма и админки.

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

export type WidgetConfig = {
  name: string
  greeting: string
  tone: 'friendly' | 'expert' | 'concise' | 'sales'
  accent: string
  position: 'right' | 'left'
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
}

export type DeliveryConfig = {
  email: { enabled: boolean; addresses: string[] }
  telegram: { enabled: boolean; chat_id: string | null; thread_id: string | null }
  webhook: { enabled: boolean; url: string | null }
  /** Сводка работы агента в каналы клиента (бот/email). */
  summary: { enabled: boolean; interval: SummaryInterval }
}

export type AgentLimits = { messages_per_min: number; credits_per_message: number }

export const DEFAULT_CONFIG: WidgetConfig = {
  name: 'AI-агент',
  greeting: 'Здравствуйте! Чем могу помочь?',
  tone: 'friendly',
  accent: '#d8ff3f',
  position: 'right',
  lang: 'ru',
  privacy_url: null,
  platform: 'custom',
  methodology: 'consultative',
  persona: 'friendly',
  persistence: 5,
  depth: 'balanced',
  forbidden: [],
  custom_prompt: null,
}

export const DEFAULT_LIMITS: AgentLimits = { messages_per_min: 20, credits_per_message: 1 }

const TONES = new Set(['friendly', 'expert', 'concise', 'sales'])
const PLATFORMS = new Set<Platform>(['custom', 'tilda', 'wordpress', 'bitrix24'])
const METHODOLOGIES = new Set<SalesMethodology>(['consultative', 'spin', 'aida', 'challenger', 'pas', 'fab', 'strict_script', 'custom'])
const PERSONAS = new Set<Persona>(['friendly', 'expert', 'business', 'youth', 'premium', 'humorous'])
const DEPTHS = new Set<DialogDepth>(['quick_lead', 'balanced', 'deep'])
const INTERVALS = new Set<SummaryInterval>(['daily', 'weekly'])
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : fallback)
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

export function normalizeConfig(raw: unknown, prev?: unknown): WidgetConfig {
  const base = { ...DEFAULT_CONFIG, ...(prev && typeof prev === 'object' ? (prev as Partial<WidgetConfig>) : {}) }
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const tone = typeof r.tone === 'string' && TONES.has(r.tone) ? (r.tone as WidgetConfig['tone']) : base.tone
  const persistence = r.persistence !== undefined
    ? (Number.isFinite(Number(r.persistence)) ? Math.min(10, Math.max(0, Math.round(Number(r.persistence)))) : base.persistence)
    : base.persistence
  return {
    name: r.name !== undefined ? str(r.name, 80) || DEFAULT_CONFIG.name : base.name,
    greeting: r.greeting !== undefined ? str(r.greeting, 500) || DEFAULT_CONFIG.greeting : base.greeting,
    tone,
    accent: r.accent !== undefined ? hex(r.accent, base.accent) : base.accent,
    position: r.position === 'left' ? 'left' : r.position === 'right' ? 'right' : base.position,
    lang: r.lang === 'en' ? 'en' : r.lang === 'ru' ? 'ru' : base.lang,
    privacy_url: r.privacy_url !== undefined ? normalizeSiteUrl(r.privacy_url) : base.privacy_url ?? null,
    platform: oneOf(r.platform, PLATFORMS, base.platform),
    methodology: oneOf(r.methodology, METHODOLOGIES, base.methodology),
    persona: oneOf(r.persona, PERSONAS, base.persona),
    persistence,
    depth: oneOf(r.depth, DEPTHS, base.depth),
    forbidden: r.forbidden !== undefined ? normalizeForbidden(r.forbidden, base.forbidden) : base.forbidden,
    custom_prompt: r.custom_prompt !== undefined
      ? (typeof r.custom_prompt === 'string' && r.custom_prompt.trim() ? str(r.custom_prompt, 2000) : null)
      : base.custom_prompt ?? null,
  }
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
