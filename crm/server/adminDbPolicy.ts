// Белый список серверного DB-прокси админки: браузер видит только таблицы и RPC,
// которые реально использует интерфейс. Служебные таблицы (платежи, очередь писем,
// токены, сотрудники) и произвольные RPC через прокси недоступны.

export const ADMIN_TABLES = new Set([
  'app_settings',
  'templates',
  'leads',
  'client_projects',
  'broadcasts',
  'funnels',
  'clients',
  'package_periods',
  'filter_presets',
  'crm_automation_rules',
  'catalog_items',
  'packages',
  'media',
  'discounts',
  'agent_scenarios',
  'template_events',
  'sale_agents',
  'lead_notes',
  'email_templates',
  'invoices',
  'bookings',
  'tags',
  'support_jobs',
  'sale_agent_usage',
  'sale_agent_leads',
  'sale_agent_deliveries',
  'run_events',
  'messages',
  'funnel_runs',
  'crm_automation_log',
  'client_notes',
  'client_credit_topups',
  'broadcast_recipients',
  'agent_tasks',
  'admins',
])

export const ADMIN_RPCS = new Set(['clients_by_note_words', 'analytics_templates', 'analytics_llm'])

/** Таблицу можно запросить через прокси (admins дополнительно проверяется ниже). */
export function allowedAdminTable(table: string): boolean {
  return ADMIN_TABLES.has(table)
}

export function allowedAdminRpc(name: string): boolean {
  return ADMIN_RPCS.has(name)
}

/** admins через прокси читается только как своя строка (проверка входа в админку); запись запрещена. */
export function allowedAdminRowQuery(ops: unknown, userId: string): boolean {
  if (!Array.isArray(ops) || !userId) return false
  let selected = false
  let own = false
  for (const op of ops) {
    if (!Array.isArray(op)) return false
    const [method, column, value] = op
    if (method === 'select') selected = true
    else if (method === 'eq' && column === 'user_id' && value === userId) own = true
    else return false
  }
  return selected && own
}

/** Секреты агента не уходят в браузер даже в шифрованном виде: показываем только «задан/не задан». */
export function maskAgentSecrets(data: unknown): unknown {
  const mask = (row: unknown): unknown => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row
    const r = row as Record<string, unknown>
    if (!('secrets_enc' in r)) return row
    const s = r.secrets_enc
    if (!s || typeof s !== 'object') return { ...r, secrets_enc: null }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(s as Record<string, unknown>)) if (v != null && v !== '') out[k] = '***'
    return { ...r, secrets_enc: out }
  }
  return Array.isArray(data) ? data.map(mask) : mask(data)
}
