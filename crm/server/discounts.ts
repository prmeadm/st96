import type { DiscountRow } from '../shared/discounts.js'

/** Активные скидки из crm.discounts; до применения миграции таблицы нет — работаем без скидок. */
export async function loadDiscounts(db: any): Promise<DiscountRow[]> {
  try {
    const { data, error } = await db.from('discounts').select('*').eq('is_active', true)
    if (error) return []
    return (data ?? []) as DiscountRow[]
  } catch {
    return []
  }
}
