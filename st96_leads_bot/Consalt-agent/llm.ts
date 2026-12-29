// Тонкий слой над любой моделью с OpenAI-совместимым API. По умолчанию Google Gemini Flash (бесплатный ключ из AI Studio).
// Заменить модель можно переменными окружения LLM_BASE_URL, LLM_MODEL, LLM_API_KEY, код менять не нужно.
/** feature: для какой функции платформы вызов (учёт токенов в «Аналитике») */
export type Llm = (req: { system: string; user: string; feature?: string }) => Promise<string>
export type UsageRow = { model: string; feature: string; prompt_tokens: number; completion_tokens: number; total_tokens: number; estimated: boolean }

export const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai'
/** Бесплатные модели Google меняются: пробуем по порядку, пока не найдётся доступная. Жёстко задать можно через LLM_MODEL. */
export const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']

export class LlmError extends Error {
  /** Попытки по каждой модели: «gemini-…: 404 …» — попадают в журнал техошибок виджета. */
  attempts?: string[]
}

/** Учёт токенов: берём usage ответа; если провайдер его не вернул, оцениваем по длине текста (~4 знака на токен). Сбой учёта вызов не ломает. */
async function record(onUsage: ((u: UsageRow) => Promise<void> | void) | undefined, a: { model: string; feature: string; system: string; user: string; text: string; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } }) {
  if (!onUsage) return
  try {
    const u = a.usage
    const has = !!u && (u.total_tokens || u.prompt_tokens || u.completion_tokens)
    const prompt = has ? (u!.prompt_tokens ?? 0) : Math.ceil((a.system.length + a.user.length) / 4)
    // у моделей с «размышлением» total больше суммы: разницу считаем выходными токенами
    const total = has ? (u!.total_tokens ?? prompt + (u!.completion_tokens ?? 0)) : prompt + Math.ceil(a.text.length / 4)
    const completion = has ? Math.max(u!.completion_tokens ?? 0, total - prompt) : total - prompt
    await onUsage({ model: a.model, feature: a.feature, prompt_tokens: prompt, completion_tokens: completion, total_tokens: total, estimated: !has })
  } catch { /* учёт необязателен */ }
}

export function openAiCompatible(cfg: { apiKey: string; baseUrl?: string; model?: string; models?: string[]; onUsage?: (u: UsageRow) => Promise<void> | void; deadlineMs?: number; reasoningEffort?: string; headers?: Record<string, string> }): Llm {
  // Общий срок на все обращения этого клиента: edge-функция должна ответить за 25 с, иначе платформа обрывает её без внятной ошибки
  const deadline = cfg.deadlineMs ? Date.now() + cfg.deadlineMs : null
  const base = (cfg.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '')
  const models = cfg.models?.length ? cfg.models : cfg.model ? [cfg.model] : DEFAULT_MODELS
  // Срок на попытку: одна зависшая модель не должна съедать весь общий лимит,
  // и запасным моделям нужен реальный срок на ответ. Раньше резерв был 1.5 с и
  // последние модели гарантированно не успевали ответить (29.12: все 4 Gemini
  // получили «aborted due to timeout», клиент увидел «Агент временно недоступен»).
  const MIN_START_MS = 1000
  const MIN_BUDGET_MS = 1200
  const MAX_ATTEMPT_MS = 10_000
  const RESERVE_MS = 4000
  const attemptBudget = (left: number, remaining: number): number => {
    if (remaining <= 1) return Math.floor(Math.min(MAX_ATTEMPT_MS, left))
    const fair = left / remaining
    const reserve = Math.min(RESERVE_MS, fair)
    const planned = left - reserve * (remaining - 1)
    return Math.floor(Math.min(MAX_ATTEMPT_MS, Math.max(MIN_BUDGET_MS, planned)))
  }
  const call = (model: string, system: string, user: string, attemptMs: number) =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}`, ...(cfg.headers ?? {}) },
      body: JSON.stringify({ model, temperature: 0.3, ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}), response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      signal: AbortSignal.timeout(Math.min(25_000, attemptMs)),
    }).catch((e: unknown) => ({ ok: false, status: 0, text: async () => (e instanceof Error ? e.message : String(e)) }) as Response)

  return async ({ system, user, feature }) => {
    let lastErr = ''
    let rateLimited = false
    const attempts: string[] = []
    for (let i = 0; i < models.length; i++) {
      const model = models[i]
      const left = deadline ? deadline - Date.now() : 25_000
      if (deadline && left < MIN_START_MS) {
        lastErr = `${model}: весь лимит времени исчерпан предыдущими попытками (осталось ${Math.round(left)} мс)`
        attempts.push(lastErr)
        continue
      }
      const r = await call(model, system, user, deadline ? attemptBudget(left, models.length - i) : 25_000)
      if (r.ok) {
        const data = (await r.json()) as { choices?: { message?: { content?: string; reasoning_content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } }
        // OpenCode Go может вернуть content: null и текст в reasoning_content — берём его как ответ.
        const msg = data.choices?.[0]?.message
        const text = msg?.content || msg?.reasoning_content
        if (text) {
          await record(cfg.onUsage, { model, feature: feature ?? 'other', system, user, text, usage: data.usage })
          return text
        }
        lastErr = `${model}: пустой ответ модели`
        attempts.push(lastErr)
        continue
      }
      if (r.status === 401 || r.status === 403) throw new LlmError('Ключ LLM_API_KEY не подходит или у него нет доступа')
      rateLimited = r.status === 429
      lastErr = `${model}: ${r.status} ${(await r.text()).replace(/\s+/g, ' ').slice(0, 120)}`
      attempts.push(lastErr)
      // 429 (лимит модели), 404 (модель недоступна), 400 (модель не поддерживает запрос) и 5xx/таймаут:
      // пробуем следующую модель — у моделей Google отдельные лимиты; прочие 4xx — окончательный отказ.
      if (r.status !== 429 && r.status !== 404 && r.status !== 400 && r.status !== 0 && r.status < 500) break
    }
    const e = new LlmError(rateLimited ? 'Достигнут лимит бесплатного тарифа модели, повторите позже' : `Модель недоступна: ${lastErr}`)
    if (attempts.length) e.attempts = attempts
    throw e
  }
}

/** Достаёт JSON из ответа (модели иногда оборачивают его в ```). */
export function parseJson<T = unknown>(raw: string): T {
  const s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(s) as T
  } catch {
    const a = s.indexOf('{')
    const b = s.lastIndexOf('}')
    if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1)) as T
    throw new LlmError('Модель вернула не JSON')
  }
}

/** Проверка одной модели строго: отвечает ли она на этот ключ. Возвращает время ответа или понятную причину. */
export async function testModel(cfg: { apiKey: string; baseUrl?: string; reasoningEffort?: string; headers?: Record<string, string> }, model: string): Promise<{ ok: true; ms: number } | { ok: false; error: string }> {
  const t0 = Date.now()
  try {
    await openAiCompatible({ ...cfg, model })({ system: 'Верни JSON {"ok": true}', user: 'проверка связи' })
    return { ok: true, ms: Date.now() - t0 }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, error: /404/.test(msg) ? 'Недоступна для вашего ключа' : msg.replace(/^Модель недоступна: /, '').slice(0, 140) }
  }
}
