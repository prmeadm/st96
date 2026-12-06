// Единый источник строк заказа: наименование из Каталога (пакет/услуга), цена, кредиты.
// Документы, письма и админ-уведомления используют этот резолвер, а не snapshot order_items.title.
// Snapshot остаётся fallback на случай удалённого пакета/услуги из каталога.

type Db = any

export type OrderLine = {
  item_id: string
  kind: 'package' | 'topup' | 'service'
  title: string
  title_en: string | null
  package_id: string | null
  catalog_item_id: string | null
  months: number
  quantity: number
  unit_price: number
  amount: number
  credits: number | null
}

export async function resolveOrderLines(db: Db, orderId: string): Promise<OrderLine[]> {
  const { data: raw } = await db
    .from('order_items')
    .select('id, kind, package_id, catalog_item_id, credits, title, unit_price, quantity, amount, months, meta')
    .eq('order_id', orderId)
    .order('id', { ascending: true })
  const items = (raw ?? []) as any[]
  if (!items.length) return []

  const packageIds = Array.from(new Set(items.map((i) => i.package_id).filter((x): x is string => !!x)))
  const catalogIds = Array.from(new Set(items.map((i) => i.catalog_item_id).filter((x): x is string => !!x)))
  const [{ data: pkgRows }, { data: catRows }] = await Promise.all([
    packageIds.length ? db.from('packages').select('id, title, title_en, credits, price, kind').in('id', packageIds) : Promise.resolve({ data: [] }),
    catalogIds.length ? db.from('catalog_items').select('id, title, title_en, price, kind').in('id', catalogIds) : Promise.resolve({ data: [] }),
  ])
  const pkgs = new Map<string, any>(((pkgRows ?? []) as any[]).map((p) => [p.id, p]))
  const cats = new Map<string, any>(((catRows ?? []) as any[]).map((c) => [c.id, c]))

  return items.map((i) => {
    const pkg = i.package_id ? pkgs.get(i.package_id) : null
    const cat = i.catalog_item_id ? cats.get(i.catalog_item_id) : null
    const title =
      i.kind === 'package'
        ? (pkg?.title ?? i.title ?? 'Пакет')
        : i.kind === 'service'
          ? (cat?.title ?? i.title ?? 'Услуга')
          : (i.title ?? 'Докупа кредитов')
    const titleEn =
      i.kind === 'package' ? (pkg?.title_en ?? null) : i.kind === 'service' ? (cat?.title_en ?? null) : null
    const credits =
      i.kind === 'package'
        ? (i.credits != null ? Number(i.credits) : pkg?.credits != null ? Number(pkg.credits) : null)
        : (i.credits != null ? Number(i.credits) : typeof i.meta?.credits === 'number' ? Number(i.meta.credits) : null)
    return {
      item_id: i.id,
      kind: i.kind,
      title,
      title_en: titleEn,
      package_id: i.package_id ?? null,
      catalog_item_id: i.catalog_item_id ?? null,
      months: Number(i.months || 1),
      quantity: Number(i.quantity || 1),
      unit_price: Number(i.unit_price || 0),
      amount: Number(i.amount || 0),
      credits,
    } as OrderLine
  })
}

/** Название строки для показа: из Каталога + срок (для пакета на 12 мес.). */
export function lineDisplayTitle(line: OrderLine, en = false): string {
  const base = en && line.title_en ? line.title_en : line.title
  const term = line.months > 1 ? (en ? ' · ' + line.months + ' mo.' : ' · ' + line.months + ' мес.') : ''
  return base + term
}
