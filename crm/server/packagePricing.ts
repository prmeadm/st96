import { discountedAmount, pickDiscount, secondSitePercent, type ActiveDiscount, type DiscountRow } from '../shared/discounts.js'

type Db = any

/** Цена пакета за период: месяц — как в crm.packages, год — 12 месяцев со скидкой 20%; скидки применяются сверху. */
export function packageAmount(monthly: number, months: number, discount: ActiveDiscount | null = null, extraPercent = 0): number {
  return discountedAmount(monthly, months, discount, extraPercent)
}

/**
 * Второй сайт: для Профессионального (−35%) и Бизнеса (−25%) скидка на второго агента
 * применяется автоматически, если у клиента уже есть активный агент на другом проекте
 * и текущий проект — новый/более поздний (не продление первого сайта).
 */
export async function packageExtraPercent(db: Db, clientId: string, packageCode: string, projectId: string | null): Promise<number> {
  const percent = secondSitePercent(packageCode)
  if (!percent || !projectId) return 0
  const { data: projects } = await db.from('client_projects').select('id').eq('client_id', clientId)
  const ids = ((projects ?? []) as { id: string }[]).map((p) => p.id)
  if (ids.length < 2) return 0
  const { data: periods } = await db
    .from('package_periods')
    .select('project_id, period_start, period_end, status, packages!inner(kind)')
    .in('project_id', ids)
    .eq('packages.kind', 'agent')
  const rows = (periods ?? []) as unknown as { project_id: string; period_start: string; period_end: string; status: string }[]
  const now = Date.now()
  const active = rows.filter((r) => (r.status === 'active' || r.status === 'pending_activation') && Date.parse(r.period_end) > now)
  if (!active.length) return 0
  const earliest = (pid: string) => {
    const starts = rows.filter((r) => r.project_id === pid).map((r) => Date.parse(r.period_start)).filter((t) => Number.isFinite(t))
    return starts.length ? Math.min(...starts) : null
  }
  const targetStart = earliest(projectId)
  for (const r of active) {
    if (r.project_id === projectId) continue
    const otherStart = earliest(r.project_id)
    if (targetStart == null || (otherStart != null && otherStart < targetStart)) return percent
  }
  return 0
}

export async function agentPackagePrice(
  db: Db,
  clientId: string,
  pkg: { id: string; code: string; price: number },
  projectId: string | null,
  months: number,
  discounts: DiscountRow[],
  nowMs: number,
): Promise<number> {
  const d = pickDiscount(discounts, { kind: 'package', packageId: pkg.id }, pkg.price, months, nowMs)
  const extra = await packageExtraPercent(db, clientId, pkg.code, projectId)
  return packageAmount(pkg.price, months, d, extra)
}
