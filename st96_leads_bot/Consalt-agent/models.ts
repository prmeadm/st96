// Каталог моделей, которые можно выбрать для агента и перевода. Все работают через один ключ LLM_API_KEY (Google AI Studio).
// Цены и бесплатный доступ: https://ai.google.dev/gemini-api/docs/pricing (на 2026-10-20). Описания возможностей общие, по семейству модели.
export type ModelInfo = {
  id: string
  name: string
  family: 'Flash' | 'Flash-Lite'
  recommended?: boolean
  blurb: string
  strengths: string[]
  tradeoffs: string[]
  price: string
}

export const AUTO_MODEL = 'auto'

const FLASH_PRICE = 'Бесплатно в пределах лимитов Google. Платно: $0,75 за 1 млн входных и $3,75 за 1 млн выходных токенов до конца 2026 года, затем $1,50 и $7,50.'

export const MODELS: ModelInfo[] = [
  {
    id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', family: 'Flash', recommended: true,
    blurb: 'Новейшая быстрая модель Google, которую сама компания рекомендует для новых проектов. Лучший выбор по качеству среди доступных бесплатно.',
    strengths: ['Составляет планы заданий из нескольких шагов', 'Точный перевод с сохранением переменных и ссылок', 'Пишет тексты в нужном тоне на русском и английском', 'Надёжно отвечает строгим JSON'],
    tradeoffs: ['Чуть медленнее и дороже Flash-Lite при платном тарифе'],
    price: FLASH_PRICE,
  },
  {
    id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash', family: 'Flash',
    blurb: 'Предыдущая стабильная версия Flash. Запасной вариант, если новейшая недоступна или упёрлась в лимиты.',
    strengths: ['Планы, тексты и перевод на уровне семейства Flash', 'Стабильное поведение на длинных заданиях'],
    tradeoffs: ['Не самая новая версия'],
    price: FLASH_PRICE,
  },
  {
    id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', family: 'Flash-Lite',
    blurb: 'Облегчённая модель: быстрее и заметно дешевле. Подходит для перевода и простых заданий.',
    strengths: ['Самая быстрая из каталога', 'Дешевле всего при платном тарифе', 'Хорошо справляется с переводом и короткими текстами'],
    tradeoffs: ['Сложные планы и длинные тексты может строить хуже, чем Flash', 'Чаще требует правки результата'],
    price: 'Бесплатно в пределах лимитов Google. Платно: $0,30 за 1 млн входных и $2,50 за 1 млн выходных токенов.',
  },
  {
    id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', family: 'Flash-Lite',
    blurb: 'Прошлое поколение облегчённой модели. Запасной вариант на случай, если остальные недоступны.',
    strengths: ['Быстрая и лёгкая', 'Годится для перевода и простых заданий'],
    tradeoffs: ['Старее 3.5 Flash-Lite', 'Платные цены смотрите на странице Google'],
    price: 'Бесплатно в пределах лимитов Google. Платные цены: ai.google.dev/gemini-api/docs/pricing.',
  },
]

export const MODEL_IDS = MODELS.map((m) => m.id)
export const isKnownModel = (v: unknown): v is string => typeof v === 'string' && (v === AUTO_MODEL || MODEL_IDS.includes(v))

/** Порядок попыток: сначала выбранная модель, затем остальные (бесплатные модели Google иногда исчезают для новых ключей). */
export function modelChain(selected: string | null | undefined, envModel?: string): string[] {
  const first = selected && selected !== AUTO_MODEL ? selected : envModel || null
  return first ? [first, ...MODEL_IDS.filter((m) => m !== first)] : [...MODEL_IDS]
}

// ───────── OpenCode Go: модели подписки владельца (OpenAI-совместимый API) ─────────
// Ключ владельца — только из окружения (OPENCODE_API_KEY, фолбэк LLM_KEY_OPENCODE), в БД не хранится.
// Список моделей подписки берётся из API; снапшот ниже — фолбэк, когда ключа нет или API не ответил.
export const OPENCODE_PREFIX = 'opencode:'
/** Модель по умолчанию для всех клиентских виджетов (если у агента не выбран явный вариант). */
export const DEFAULT_OPENCODE_MODEL = 'deepseek-v4.1-flash'
export const DEFAULT_AGENT_MODEL = OPENCODE_PREFIX + DEFAULT_OPENCODE_MODEL
export const CLIENT_MODEL = 'client'
export const OPENCODE_GO_BASE_URL = 'https://opencode.ai/inference/go/openai/v1'
export const OPENCODE_MODELS_URL = 'https://opencode.ai/inference/go/v1/models'
// «client» — своя модель клиента: адрес и модель в config.llm_client, ключ зашифрован в секретах агента.
export type OcModel = { id: string; name: string; context?: number; structured?: boolean; monthly?: Record<string, number> }

export const OPENCODE_GO_SNAPSHOT: OcModel[] = [
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214', context: 1000000, structured: true, monthly: { go: 100, 'go-plus': 200, 'go-teams': 105 } },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'glm-5.3', name: 'GLM-5.3', context: 1000000, structured: true, monthly: { go: 200, 'go-plus': 400, 'go-teams': 205 } },
  { id: 'grok-4.7', name: 'Grok 4.7', context: 500000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'glm-5.3-flash', name: 'GLM-5.3-Flash', context: 1000000, structured: true, monthly: { go: 60, 'go-plus': 180, 'go-teams': 65 } },
  { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', context: 1050000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', context: 1050000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'kimi-k3', name: 'Kimi K3', context: 1048576, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'mimo-v2.6-flash', name: 'MiMo-V2.6-Flash', context: 1048576, structured: false, monthly: { go: 60, 'go-plus': 120, 'go-teams': 65 } },
  { id: 'mimo-v2.6-pro', name: 'MiMo-V2.6-Pro', context: 1048576, structured: false, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'minimax-m3', name: 'MiniMax-M3', context: 1000000, structured: false, monthly: { go: 60, 'go-plus': 180, 'go-teams': 65 } },
  { id: 'minimax-m3.1-flash', name: 'MiniMax M3.1 Flash', context: 1000000, structured: false, monthly: { go: 20, 'go-plus': 80, 'go-teams': 25 } },
  { id: 'qwen3.8-max', name: 'Qwen3.8 Max', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'qwen3.8-flash', name: 'Qwen3.8 Flash', context: 1000000, structured: true, monthly: { go: 30, 'go-plus': 90, 'go-teams': 35 } },
  { id: 'qwen3.7-plus', name: 'Qwen3.7 Plus', context: 1000000, structured: false, monthly: { go: 60, 'go-plus': 180, 'go-teams': 65 } },
  { id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', context: 1048576, structured: true, monthly: { go: 60, 'go-plus': 120, 'go-teams': 65 } },
  { id: 'iceman-contributor-free', name: 'Iceman Contributor Free', context: 1048576, structured: false },
  { id: 'gemini-4-argon', name: 'Gemini 4 Argon', context: 1048576, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'hy4', name: 'Hy4', context: 1048576, structured: false, monthly: { go: 60, 'go-plus': 240, 'go-teams': 65 } },
  { id: 'qwen4-max', name: 'Qwen4 Max', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'longcat-2.5', name: 'LongCat-2.5', context: 1000000, structured: false, monthly: { go: 60, 'go-plus': 240, 'go-teams': 65 } },
  { id: 'step-5', name: 'Step 5', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'jev-1.14', name: 'Jev 1.14', context: 64000, structured: true, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'gemini-decision-1', name: 'Gemini Decision 1', context: 262144, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'gpt-6-luna-decision', name: 'GPT-6 Luna Decision', context: 1050000, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'text-embedding-3-small', name: 'text-embedding-3-small', context: 8192, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'qwen3-embedding-8b', name: 'Qwen3 Embedding 8B', context: 32768, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'gemini-embedding-2', name: 'Gemini Embedding 2', context: 8192, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'hy4-flash', name: 'Hy4.1 flash', context: 1048576, structured: true, monthly: { go: 100, 'go-plus': 200, 'go-teams': 105 } },
  { id: 'beam-contributor', name: 'Beam Contributor', context: 1048576, structured: true },
  { id: 'glm-5.4', name: 'GLM-5.4', context: 1000000, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'minimax-m4', name: 'MiniMax M4', context: 1000000, structured: false, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'muse-ember-1.1', name: 'Muse Ember 1.1', context: 1048576, structured: true, monthly: { go: 60, 'go-plus': 240, 'go-teams': 65 } },
  { id: 'deepseek-v4.1-flash-fast', name: 'DeepSeek V4.1 Flash 1214 Fast', context: 1000000, structured: true, monthly: { go: 20, 'go-plus': 80, 'go-teams': 25 } },
  { id: 'gemini-decision-2', name: 'Gemini Decision 2', context: 262144, structured: false, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'jev-1.16', name: 'Jev 1.16', context: 64000, structured: true, monthly: { go: 10, 'go-plus': 40, 'go-teams': 15 } },
  { id: 'glm-5.3-fast', name: 'GLM-5.3 Fast', context: 1000000, structured: true, monthly: { go: 20, 'go-plus': 80, 'go-teams': 25 } },
  { id: 'kimi-k3.1-pro-fast', name: 'Kimi K3.1 Pro Fast', context: 1048576, structured: true, monthly: { go: 20, 'go-plus': 80, 'go-teams': 25 } },
  { id: 'kimi-k3.2-flash', name: 'Kimi K3.2 Flash', context: 1048576, structured: true, monthly: { go: 15, 'go-plus': 60, 'go-teams': 20 } },
  { id: 'subq-savant-1.4', name: 'SubQ Savant 1.4', context: 4194304, structured: true, monthly: { go: 60, 'go-plus': 240, 'go-teams': 65 } },
  { id: 'subq-savant-1.5', name: 'SubQ Savant 1.5', context: 4194304, structured: true, monthly: { go: 60, 'go-plus': 240, 'go-teams': 65 } },
]

// ───────── Свои модели: любой OpenAI-совместимый сервис (Groq, OpenRouter, свой сервер) ─────────
// Ключ в базе не хранится: у модели записано только имя переменной окружения в Vercel (LLM_API_KEY или LLM_KEY_<ИМЯ>).
export type CustomModel = { id: string; name: string; baseUrl: string; model: string; keyEnv: string }
export const CUSTOM_PREFIX = 'custom:'
export const CUSTOM_SETTING = 'llm_custom_models'
export const MAX_CUSTOM_MODELS = 12

export const PRESETS = [
  { key: 'google', label: 'Google AI Studio', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'LLM_API_KEY', modelHint: 'gemini-…' },
  { key: 'opencode', label: 'OpenCode Go (подписка)', baseUrl: OPENCODE_GO_BASE_URL, keyEnv: 'OPENCODE_API_KEY', modelHint: 'модель из списка подписки' },
  { key: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'LLM_KEY_GROQ', modelHint: 'например, llama-3.3-70b-versatile' },
  { key: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'LLM_KEY_OPENROUTER', modelHint: 'идентификатор модели с openrouter.ai, бесплатные оканчиваются на :free' },
  { key: 'other', label: 'Другой сервис', baseUrl: '', keyEnv: 'LLM_KEY_CUSTOM', modelHint: 'идентификатор модели у провайдера' },
] as const

export function parseCustom(raw: string | null): CustomModel[] {
  try {
    const v = JSON.parse(raw ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((m): m is CustomModel => !!m && typeof m === 'object' && typeof (m as CustomModel).id === 'string' && typeof (m as CustomModel).baseUrl === 'string') : []
  } catch {
    return []
  }
}

export const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[.*\])/i

/** Проверка введённой модели: только https и публичный адрес, ключ только из разрешённых переменных. */
export function validateCustom(input: { name?: unknown; baseUrl?: unknown; model?: unknown; keyEnv?: unknown }): { ok: true; value: Omit<CustomModel, 'id'> } | { ok: false; error: string } {
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const model = typeof input.model === 'string' ? input.model.trim() : ''
  const keyEnv = typeof input.keyEnv === 'string' ? input.keyEnv.trim() : ''
  if (!name || name.length > 40) return { ok: false, error: 'Название от 1 до 40 знаков' }
  if (!/^[A-Za-z0-9._:/@-]{1,100}$/.test(model)) return { ok: false, error: 'Идентификатор модели: латиница, цифры и знаки . _ : / - (до 100 знаков)' }
  if (!/^LLM_(API_KEY|KEY_[A-Z0-9_]{1,40})$/.test(keyEnv)) return { ok: false, error: 'Имя переменной ключа: LLM_API_KEY или LLM_KEY_ИМЯ (заглавные буквы, цифры и _)' }
  let u: URL
  try {
    u = new URL(String(input.baseUrl ?? '').trim())
  } catch {
    return { ok: false, error: 'Адрес API указан неверно' }
  }
  if (u.protocol !== 'https:' || u.username || u.password) return { ok: false, error: 'Адрес должен начинаться с https:// и без логина и пароля' }
  if (PRIVATE_HOST.test(u.hostname)) return { ok: false, error: 'Внутренние адреса запрещены' }
  return { ok: true, value: { name, model, keyEnv, baseUrl: u.origin + u.pathname.replace(/\/$/, '') } }
}
