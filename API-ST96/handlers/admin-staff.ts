/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { dbSchema } from '../../crm/server/env.js'
import { requireRole, json } from '../../crm/server/adminAuth.js'

export const config = { runtime: 'edge' }

type Db = any

const ROLES = ['owner', 'manager', 'support', 'analyst', 'billing']
const ADMIN = 'https://st96.by/admin'


const callerId = async (req: Request, db: Db) => {
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return null
  const { data } = await db.auth.getUser(jwt)
  return data?.user?.id ?? null
}

export default async function handler(req: Request) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 503)
  const denied = await requireRole(req, url, key, ['owner'])
  if (denied) return denied
  const db: Db = createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
  const action = new URL(req.url).searchParams.get('action') || 'list'

  if (action === 'list') {
    const { data, error } = await db.from('admins').select('user_id, email, name, surname, phone, role, invited_at, created_at').order('created_at', { ascending: true })
    if (error) return json({ error: 'list_failed' }, 500)
    return json({ items: data ?? [] })
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const me = await callerId(req, db)

  if (action === 'invite') {
    const email = String(body.email || '').trim().toLowerCase()
    const name = String(body.name || '').trim()
    const surname = String(body.surname || '').trim()
    const phone = String(body.phone || '').trim()
    const role = String(body.role || 'manager')
    if (!email.includes('@')) return json({ error: 'bad_email' }, 400)
    if (!ROLES.includes(role)) return json({ error: 'bad_role' }, 400)
    const { data: au, error: auErr } = await db.auth.admin.createUser({
      email, email_confirm: true,
      user_metadata: { name: name || undefined, surname: surname || undefined },
    })
    if (auErr || !au?.user) return json({ error: auErr?.message || 'create_user_failed' }, 400)
    const { error: insErr } = await db.from('admins').insert({
      user_id: au.user.id, role, email, name: name || null, surname: surname || null, phone: phone || null, invited_at: new Date().toISOString(),
    })
    if (insErr) return json({ error: 'admins_insert_failed' }, 500)
    // Пароль больше не отправляется письмом (plaintext в почте — P3 ревью): сотрудник
    // получает одноразовую ссылку Supabase recovery и сам устанавливает пароль.
    const link = await db.auth.admin.generateLink({ type: 'recovery', email })
      .then((r: { data?: { properties?: { action_link?: string }; action_link?: string } }) => (r.data?.properties?.action_link ?? r.data?.action_link) as string | undefined)
      .catch(() => undefined)
    await db.from('email_outbox').insert({ to_email: email, template: 'staff_invite', status: 'queued', payload: { email, setup_url: link, admin_url: ADMIN } })
    return json({ ok: true, user_id: au.user.id })
  }

  if (action === 'update') {
    const user_id = String(body.user_id || '')
    if (!user_id) return json({ error: 'user_id_required' }, 400)
    const patch: Record<string, unknown> = {}
    if (body.role != null) {
      if (!ROLES.includes(String(body.role))) return json({ error: 'bad_role' }, 400)
      if (user_id === me && body.role !== 'owner') return json({ error: 'cannot_demote_self' }, 400)
      patch.role = body.role
    }
    if (body.name != null) patch.name = body.name
    if (body.surname != null) patch.surname = body.surname
    if (body.phone != null) patch.phone = body.phone
    if (!Object.keys(patch).length) return json({ error: 'nothing_to_update' }, 400)
    const { error } = await db.from('admins').update(patch).eq('user_id', user_id)
    if (error) return json({ error: 'update_failed' }, 500)
    return json({ ok: true })
  }

  if (action === 'remove') {
    const user_id = String(body.user_id || '')
    if (!user_id) return json({ error: 'user_id_required' }, 400)
    if (user_id === me) return json({ error: 'cannot_remove_self' }, 400)
    const { error } = await db.from('admins').delete().eq('user_id', user_id)
    if (error) return json({ error: 'remove_failed' }, 500)
    return json({ ok: true })
  }

  return json({ error: 'unknown_action' }, 400)
}

