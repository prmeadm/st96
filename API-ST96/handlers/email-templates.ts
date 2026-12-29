/// <reference types="node" />
import { requireAdmin, json } from '../../crm/server/adminAuth.js'
import { byKey } from '../../crm/server/emailTemplates.js'

export const config = { runtime: 'edge' }

// Синхронизация шаблонов писем авторизации в Supabase Auth (Management API).
// Только для админов: письма заказов меняются напрямую в БД (crm.email_templates) и подхватываются воркером почты.
export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const denied = await requireAdmin(req, url, key, ['owner','manager'])
  if (denied) return denied

  let b: { action?: string; key?: string; subject?: string; html?: string }
  try { b = (await req.json()) as typeof b } catch { return json({ error: 'Invalid JSON' }, 400) }
  if (b.action !== 'apply' || typeof b.key !== 'string' || typeof b.subject !== 'string' || typeof b.html !== 'string') {
    return json({ error: 'Invalid request' }, 400)
  }

  const t = byKey(b.key)
  if (!t?.mgmt) return json({ error: 'Not an auth template' }, 400)

  const pat = process.env.SUPABASE_ACCESS_TOKEN
  if (!pat) return json({ error: 'SUPABASE_ACCESS_TOKEN is not configured' }, 503)
  const ref = (url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/) ?? [])[1]
  if (!ref) return json({ error: 'Cannot detect Supabase project ref' }, 500)

  const payload: Record<string, string> = { [t.mgmt.subject]: b.subject, [t.mgmt.content]: b.html }
  const r = await fetch('https://api.supabase.com/v1/projects/' + ref + '/config/auth', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + pat, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => null)
  if (!r) return json({ error: 'Supabase API unreachable' }, 502)
  if (!r.ok) {
    const text = await r.text().catch(() => '')
    return json({ error: 'Supabase API error ' + r.status, detail: text.slice(0, 300) }, 502)
  }
  return json({ ok: true })
}
