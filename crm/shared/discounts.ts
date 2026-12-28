export type DiscountKind = 'percent' | 'amount'
export type DiscountScope = 'all' | 'packages' | 'catalog'

export type DiscountRow = {
  id?: string
  title?: string | null
  kind: DiscountKind
  value: number | string
  scope: DiscountScope
  package_ids?: string[] | null
  catalog_item_ids?: string[] | null
  starts_at?: string | null
  ends_at?: string | null
  is_active?: boolean | null
}

export type DiscountTarget =
  | { kind: 'package'; packageId?: string | null }
  | { kind: 'catalog'; catalogItemId?: string | null }

export type ActiveDiscount = {
  kind: DiscountKind
  value: number
  ends_at: string | null
  title: string
}

const round2 = (n: number) => Math.round(n * 100) / 100
/** Годовая скидка пакетов: 20% (ед. источник для витрины и биллинга). */
export const ANNUAL_PERCENT = 20

export function isDiscountActive(d: DiscountRow, nowMs: number = Date.now()): boolean {
  if (d.is_active === false) return false
  const starts = d.starts_at ? Date.parse(d.starts_at) : NaN
  if (Number.isFinite(starts) && starts > nowMs) return false
  const ends = d.ends_at ? Date.parse(d.ends_at) : NaN
  if (Number.isFinite(ends) && ends <= nowMs) return false
  return true
}

export function discountTargets(d: DiscountRow, t: DiscountTarget): boolean {
  if (d.scope === 'all') return true
  if (d.scope === 'packages') {
    return t.kind === 'package' && !!t.packageId && (Array.isArray(d.package_ids) ? d.package_ids : []).includes(t.packageId)
  }
  if (d.scope === 'catalog') {
    return t.kind === 'catalog' && !!t.catalogItemId && (Array.isArray(d.catalog_item_ids) ? d.catalog_item_ids : []).includes(t.catalogItemId)
  }
  return false
}

export function discountValue(d: DiscountRow): number {
  const v = Number(d.value)
  return Number.isFinite(v) && v > 0 ? v : 0
}

/** Цена за период (1 или 12 месяцев): годовая скидка 20% складывается с процентной. */
export function discountedAmount(base: number, months: number, d: { kind: DiscountKind; value: number } | null): number {
  if (!(base > 0)) return base
  const m = months === 12 ? 12 : 1
  if (d?.kind === 'percent') {
    const pct = Math.min(100, Math.max(0, d.value + (m === 12 ? ANNUAL_PERCENT : 0)))
    return round2(base * m * (1 - pct / 100))
  }
  const monthly = d?.kind === 'amount' ? Math.max(0, base - d.value) : base
  return round2(monthly * m * (m === 12 ? 0.8 : 1))
}

/** Цена за месяц для витрины: при годовой оплате — месячный эквивалент. */
export function monthlyPrice(base: number, annual: boolean, d: { kind: DiscountKind; value: number } | null): number {
  const m = annual ? 12 : 1
  return round2(discountedAmount(base, m, d) / m)
}

/** Лучшая активная скидка для позиции: из нескольких берём ту, что даёт меньшую цену. */
export function pickDiscount(
  rows: DiscountRow[],
  target: DiscountTarget,
  base: number,
  months: number,
  nowMs: number = Date.now(),
): ActiveDiscount | null {
  let best: ActiveDiscount | null = null
  let bestAmount = discountedAmount(base, months, null)
  for (const r of rows) {
    if (!isDiscountActive(r, nowMs) || !discountTargets(r, target)) continue
    const value = discountValue(r)
    if (!value) continue
    const d: ActiveDiscount = { kind: r.kind, value, ends_at: r.ends_at ?? null, title: r.title ?? '' }
    const amount = discountedAmount(base, months, d)
    if (amount < bestAmount) {
      bestAmount = amount
      best = d
    }
  }
  return best
}
