/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { loadDiscounts } from '../../crm/server/discounts.js'
import { pickDiscount } from '../../crm/shared/discounts.js'

export const config = { runtime: 'edge' }

type PublicPackage = { id: string; code: string; title: string; credits: number | null; price: number | null; currency: string | null }

export default async function handler(req: Request) {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ packages: [] }, 200)
  try {
    const db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
    const [{ data }, { data: rateRow }, discounts] = await Promise.all([
      db.from('packages').select('id, code, title, credits, price, currency').eq('is_active', true).order('sort_order'),
      db.from('app_settings').select('value').eq('key', 'support.topup_rate').maybeSingle(),
      loadDiscounts(db),
    ])
    const rawRate = (rateRow as { value?: unknown } | null)?.value
    const topupRate = Number(typeof rawRate === 'string' ? rawRate.replace(/"/g, '') : rawRate)
    const now = Date.now()
    return json({
      topup_rate: Number.isFinite(topupRate) && topupRate > 0 ? topupRate : 0.3,
      packages: ((data ?? []) as PublicPackage[]).map((p) => {
        const price = p.price == null ? null : Number(p.price)
        const d = price != null ? pickDiscount(discounts, { kind: 'package', packageId: p.id }, price, 1, now) : null
        return {
          code: p.code,
          title: p.title,
          credits: p.credits == null ? null : Number(p.credits),
          price,
          currency: p.currency || 'BYN',
          discount: d ? { kind: d.kind, value: d.value, ends_at: d.ends_at, title: d.title } : null,
        }
      }),
    }, 200)
  } catch {
    return json({ packages: [] }, 200)
  }
}

function json(d: unknown, s: number) {
  return new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}
