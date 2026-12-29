// Матрица доступа админки: роль сотрудника → таблица/RPC и чтение/запись.
// owner — всё; manager — операционка без биллинга и реквизитов; support — клиенты/заявки/переписка;
// analyst — read-only отчёты без ПД; billing — счета/операции без переписки.
// Плюс маскирование ПД в ответах прокси: менеджер/поддержка не видят юр/банк-реквизиты,
// аналитик не видит контакты клиентов и лидов.

export type AdminRole = 'owner' | 'manager' | 'support' | 'analyst' | 'billing'
export type AdminAccess = 'r' | 'rw'

type Rule = Partial<Record<AdminRole, AdminAccess>>

const POLICY: Record<string, Rule> = {
  app_settings: { owner: 'rw', manager: 'r' },
  templates: { owner: 'rw', manager: 'rw', analyst: 'r' },
  leads: { owner: 'rw', manager: 'rw', support: 'rw', analyst: 'r', billing: 'r' },
  client_projects: { owner: 'rw', manager: 'rw', support: 'r', analyst: 'r', billing: 'r' },
  broadcasts: { owner: 'rw', manager: 'rw', analyst: 'r' },
  funnels: { owner: 'rw', manager: 'rw', analyst: 'r' },
  clients: { owner: 'rw', manager: 'rw', support: 'rw', analyst: 'r', billing: 'r' },
  package_periods: { owner: 'rw', manager: 'r', support: 'r', analyst: 'r', billing: 'rw' },
  filter_presets: { owner: 'rw', manager: 'rw', support: 'rw' },
  crm_automation_rules: { owner: 'rw', manager: 'rw' },
  catalog_items: { owner: 'rw', manager: 'rw', support: 'r', analyst: 'r', billing: 'r' },
  packages: { owner: 'rw', manager: 'rw', support: 'r', analyst: 'r', billing: 'r' },
  media: { owner: 'rw', manager: 'rw', support: 'rw' },
  discounts: { owner: 'rw', manager: 'rw', analyst: 'r', billing: 'rw' },
  agent_scenarios: { owner: 'rw', manager: 'rw' },
  template_events: { owner: 'r', manager: 'r', analyst: 'r' },
  sale_agents: { owner: 'rw', manager: 'rw', analyst: 'r' },
  lead_notes: { owner: 'rw', manager: 'rw', support: 'rw' },
  email_templates: { owner: 'rw', manager: 'rw' },
  invoices: { owner: 'rw', manager: 'r', analyst: 'r', billing: 'rw' },
  bookings: { owner: 'rw', manager: 'rw', support: 'rw' },
  tags: { owner: 'rw', manager: 'rw', support: 'rw', analyst: 'r' },
  support_jobs: { owner: 'rw', manager: 'r', support: 'rw' },
  sale_agent_usage: { owner: 'r', manager: 'r', analyst: 'r' },
  sale_agent_leads: { owner: 'rw', manager: 'rw', support: 'r', analyst: 'r' },
  sale_agent_deliveries: { owner: 'r', manager: 'r', analyst: 'r' },
  run_events: { owner: 'r', manager: 'r', analyst: 'r' },
  messages: { owner: 'rw', manager: 'rw', support: 'rw' },
  funnel_runs: { owner: 'r', manager: 'r', analyst: 'r' },
  crm_automation_log: { owner: 'r', manager: 'r', analyst: 'r' },
  client_notes: { owner: 'rw', manager: 'rw', support: 'rw' },
  client_credit_topups: { owner: 'rw', manager: 'r', analyst: 'r', billing: 'rw' },
  broadcast_recipients: { owner: 'rw', manager: 'rw', support: 'r' },
  agent_tasks: { owner: 'rw', manager: 'rw', support: 'rw' },
  admins: { owner: 'r', manager: 'r', support: 'r', analyst: 'r', billing: 'r' },
}

export const ADMIN_TABLES = new Set(Object.keys(POLICY))

const RPC_POLICY: Record<string, AdminRole[]> = {
  clients_by_note_words: ['owner', 'manager', 'support'],
  analytics_templates: ['owner', 'manager', 'analyst'],
  analytics_llm: ['owner', 'manager', 'analyst'],
}

export const ADMIN_RPCS = new Set(Object.keys(RPC_POLICY))

export function adminTableAccess(table: string, role: string): AdminAccess | null {
  return POLICY[table]?.[role as AdminRole] ?? null
}

export function allowedAdminTable(table: string, role: string): boolean {
  return adminTableAccess(table, role) !== null
}

export function allowedAdminRpc(name: string, role: string): boolean {
  return RPC_POLICY[name]?.includes(role as AdminRole) ?? false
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

// Поля, которые не нужны менеджеру/поддержке: юридические и банковские реквизиты.
const CONTACT_ROLE_MASK: Record<string, string[]> = {
  clients: ['legal_name', 'unp', 'legal_address', 'bank_details', 'iban', 'bic', 'bank_name'],
}

// Аналитик получает только агрегаты: любые контакты и идентификаторы физлица скрываются.
const ANALYST_MASK: Record<string, string[]> = {
  clients: [
    'tg_user_id', 'tg_username', 'name', 'phone', 'email', 'company', 'vars',
    'legal_name', 'unp', 'legal_address', 'bank_details', 'iban', 'bic', 'bank_name',
    'contact_position', 'contact_name',
  ],
  leads: ['name', 'phone', 'telegram', 'email', 'company', 'comment', 'raw_text', 'tg_chat_id', 'tg_message_id'],
  sale_agent_leads: ['name', 'contact', 'contact_text', 'context'],
}

function maskFields(row: unknown, fields: string[]): unknown {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return row
  const r = row as Record<string, unknown>
  let out: Record<string, unknown> | null = null
  for (const f of fields) {
    if (!(f in r)) continue
    const v = r[f]
    if (v == null || v === '') continue
    if (!out) out = { ...r }
    out[f] = '***'
  }
  return out ?? row
}

/** Маскирование ПД в ответе прокси по роли и таблице; секреты агентов — всегда. */
export function maskAdminData(table: string, role: string, data: unknown): unknown {
  const maskOne = (row: unknown): unknown => {
    if (table === 'sale_agents') return maskAgentSecrets(row)
    if (role === 'analyst') {
      const fields = ANALYST_MASK[table]
      return fields ? maskFields(row, fields) : row
    }
    if (role === 'manager' || role === 'support') {
      const fields = CONTACT_ROLE_MASK[table]
      return fields ? maskFields(row, fields) : row
    }
    return row
  }
  return Array.isArray(data) ? data.map(maskOne) : maskOne(data)
}
