// Учёт кредитов Sale AI-агента. Все списания — через RPC crm.sale_agent_charge (атомарно,
// сначала активный период пакета, потом докупленные кредиты). Здесь только типы и обёртки.

type Db = any

export type AgentBalance = {
  period_left: number
  topup_left: number
  total_left: number
  period_end: string | null
}

export type ChargeResult =
  | { ok: true; charged: number; source: 'period' | 'topup' | 'mixed'; balance: AgentBalance }
  | { ok: false; error: 'insufficient_credits' | 'agent_not_found' | 'project_missing' | 'rpc_failed'; balance?: AgentBalance }

const toInt = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

function normalize(raw: unknown): AgentBalance {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    period_left: toInt(r.period_left),
    topup_left: toInt(r.topup_left),
    total_left: toInt(r.total_left),
    period_end: typeof r.period_end === 'string' ? r.period_end : null,
  }
}

export async function getBalance(db: Db, agentId: string): Promise<AgentBalance> {
  const { data, error } = await db.rpc('sale_agent_balance', { p_agent_id: agentId })
  if (error) throw new Error(error.message || 'balance_failed')
  return normalize(data)
}

export async function chargeCredits(db: Db, agentId: string, credits = 1): Promise<ChargeResult> {
  const { data, error } = await db.rpc('sale_agent_charge', { p_agent_id: agentId, p_credits: credits })
  if (error) return { ok: false, error: 'rpc_failed' }
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (d.ok === true) {
    const source = d.source === 'period' || d.source === 'topup' || d.source === 'mixed' ? d.source : 'period'
    return { ok: true, charged: toInt(d.charged) || credits, source, balance: normalize(d.balance) }
  }
  const code = typeof d.error === 'string' ? d.error : 'insufficient_credits'
  const allowed = ['insufficient_credits', 'agent_not_found', 'project_missing'] as const
  return {
    ok: false,
    error: (allowed as readonly string[]).includes(code) ? (code as (typeof allowed)[number]) : 'rpc_failed',
    ...(d.balance ? { balance: normalize(d.balance) } : {}),
  }
}
