/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { requireAdmin, json } from '../../crm/server/adminAuth.js'

export const config = { runtime: 'edge' }

// Серверные операции с Supabase Storage для админки (service_role), чтобы браузер не видел supabase.co.
export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const denied = await requireAdmin(req, url, key, ['owner','manager','support'])
  if (denied) return denied

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const u = new URL(req.url)
  const action = u.searchParams.get('action') || ''

  if (action === 'upload') {
    const bucket = u.searchParams.get('bucket') || 'media'
    const path = u.searchParams.get('path') || ''
    if (!path || !/^[a-z_][a-z0-9_]*$/i.test(bucket)) return json({ error: 'bad params' }, 400)
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof Blob)) return json({ error: 'file required' }, 400)
    const contentType = String(form.get('contentType') || file.type || 'application/octet-stream')
    const { data, error } = await db.storage.from(bucket).upload(path, file, { contentType, cacheControl: '31536000', upsert: true })
    return json({ data, error: error ? { message: error.message } : null })
  }

  if (action === 'remove') {
    let b: { bucket?: string; paths?: string[] } = {}
    try { b = (await req.json()) as typeof b } catch { /* пусто */ }
    const bucket = b.bucket && /^[a-z_][a-z0-9_]*$/i.test(b.bucket) ? b.bucket : 'media'
    const { data, error } = await db.storage.from(bucket).remove(Array.isArray(b.paths) ? b.paths : [])
    return json({ data, error: error ? { message: error.message } : null })
  }

  return json({ error: 'Unknown action' }, 400)
}
