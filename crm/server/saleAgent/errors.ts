// Технические ошибки модуля агента. Клиенту они не показываются никогда:
// пишем в crm.sale_agent_errors (только service_role), читает админка.
// Ошибка журнала не должна ломать основной поток — поэтому все сбои глотаем.

type Db = any

export type TechErrorInput = {
  level?: 'info' | 'warning' | 'error'
  scope: string
  code?: string | null
  message?: string | null
  client_id?: string | null
  agent_id?: string | null
  lead_id?: string | null
  meta?: Record<string, unknown>
}

/** Обрезаем всё, что может прилететь из внешнего мира: длинные стектрейсы, секреты в URL и т.п. */
function clean(v: string | null | undefined, max: number): string | null {
  if (typeof v !== 'string' || !v.trim()) return null
  return v
    .replace(/([?&](?:token|key|secret|password|api_key)=)[^&\s]+/gi, '$1***')
    .replace(/(bot)\d{6,}:[A-Za-z0-9_-]{10,}/g, '$1***')
    .slice(0, max)
    .trim()
}

export function sanitizeMeta(meta: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!meta) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(meta).slice(0, 20)) {
    if (typeof v === 'string') out[k] = clean(v, 500)
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v
    else if (Array.isArray(v)) out[k] = v.slice(0, 20).map((x) => (typeof x === 'string' ? clean(x, 200) : typeof x === 'number' ? x : null))
    else if (v && typeof v === 'object') out[k] = JSON.parse(JSON.stringify(v).slice(0, 2000))
  }
  return out
}

export async function logTechError(db: Db, input: TechErrorInput): Promise<void> {
  try {
    await db.from('sale_agent_errors').insert({
      level: input.level ?? 'error',
      scope: clean(input.scope, 80) ?? 'unknown',
      code: clean(input.code ?? null, 120),
      message: clean(input.message ?? null, 2000),
      client_id: input.client_id ?? null,
      agent_id: input.agent_id ?? null,
      lead_id: input.lead_id ?? null,
      meta: sanitizeMeta(input.meta),
    })
  } catch {
    /* журнал не должен ломать поток: ошибка останется в логах Vercel */
  }
}
