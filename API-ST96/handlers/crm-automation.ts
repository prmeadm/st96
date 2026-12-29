/// <reference types="node" />
// Роботы CRM из админки: смена стадии канбана с запуском автоматизации.
//   POST { action: 'stage', lead_id, status }  — лид
//   POST { action: 'stage_booking', booking_id, status } — запись (стадия канбана)
// Только администраторы.
import { createClient } from '@supabase/supabase-js'
import { requireAdmin, json } from '../../crm/server/adminAuth.js'
import { dbSchema } from '../../crm/server/env.js'
import { CRM_STAGES, bookingStatusForStage, runCrmAutomation, type CrmStage } from '../../crm/server/crmAutomation.js'

export const config = { runtime: 'edge' }

type Db = any

export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const denied = await requireAdmin(req, url, key, ['owner','manager','support'])
  if (denied) return denied

  let b: { action?: string; lead_id?: string; booking_id?: string; status?: string }
  try {
    b = (await req.json()) as typeof b
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const status = CRM_STAGES.includes(b.status as CrmStage) ? (b.status as CrmStage) : null
  if (!status) return json({ error: 'bad_status' }, 400)
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })

  if (b.action === 'stage') {
    const id = typeof b.lead_id === 'string' ? b.lead_id : ''
    if (!id) return json({ error: 'lead_id is required' }, 400)
    const { data: lead } = await db.from('leads').select('id, status, client_id, source, service_key, title, amount, name, phone, telegram, company, comment').eq('id', id).maybeSingle()
    if (!lead) return json({ error: 'not_found' }, 404)
    const from = (lead as { status: string }).status
    if (from !== status) {
      const { error } = await db.from('leads').update({ status }).eq('id', id)
      if (error) return json({ error: 'update_failed' }, 500)
      const fired = await runCrmAutomation(db, { trigger: 'stage_changed', lead, statusFrom: from, statusTo: status })
      return json({ ok: true, status, fired })
    }
    return json({ ok: true, status, fired: 0 })
  }

  if (b.action === 'stage_booking') {
    const id = typeof b.booking_id === 'string' ? b.booking_id : ''
    if (!id) return json({ error: 'booking_id is required' }, 400)
    const { data: booking } = await db.from('bookings').select('*').eq('id', id).maybeSingle()
    if (!booking) return json({ error: 'not_found' }, 404)
    const next = bookingStatusForStage(status)
    const { error } = await db.from('bookings').update({ status: next }).eq('id', id)
    if (error) return json({ error: 'update_failed' }, 500)
    return json({ ok: true, status: next })
  }

  return json({ error: 'Unknown action' }, 404)
}
