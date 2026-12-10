import { createClient } from '@supabase/supabase-js'
import { dbSchema } from './env.js'
import { readSession, resolveUser } from './authSession.js'

export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

function client(url: string, key: string) {
  return createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
}

async function cookieUserId(req: Request): Promise<string | null> {
  const s = await readSession(req)
  if (!s) return null
  const r = await resolveUser(s)
  return r ? r.user.id : null
}

/** Идентификатор админа из cookie-сессии st96_sid (или старый Bearer). Для audit_log: ручное
 * подтверждение оплаты при cookie-входе иначе писалось бы без актора. null = не найден. */
export async function adminUserId(req: Request, url: string, key: string): Promise<string | null> {
  const uid = await cookieUserId(req)
  if (uid) return uid
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return null
  const db = client(url, key)
  const { data: u } = await db.auth.getUser(jwt).catch(() => ({ data: { user: null } }))
  return u.user?.id ?? null
}

/** Пускает только администраторов: cookie-сессия st96_sid (или старый Bearer) проверяется по таблице admins. null = можно. */
export async function requireAdmin(req: Request, url: string, key: string): Promise<Response | null> {
  const db = client(url, key)
  const uid = await cookieUserId(req)
  if (uid) {
    const { data: adm } = await db.from('admins').select('user_id').eq('user_id', uid).maybeSingle()
    return adm ? null : json({ error: 'Forbidden' }, 403)
  }
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return json({ error: 'Unauthorized' }, 401)
  const { data: u, error } = await db.auth.getUser(jwt)
  if (error || !u.user) return json({ error: 'Unauthorized' }, 401)
  const { data: adm } = await db.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle()
  return adm ? null : json({ error: 'Forbidden' }, 403)
}

/** Пускает только администратора с одной из допустимых ролей (напр. ['owner']). null = можно. */
export async function requireRole(req: Request, url: string, key: string, allowed: string[]): Promise<Response | null> {
  const db = client(url, key)
  const uid = await cookieUserId(req)
  if (uid) {
    const { data: adm } = await db.from('admins').select('role').eq('user_id', uid).maybeSingle()
    if (!adm) return json({ error: 'Forbidden' }, 403)
    return allowed.includes((adm as { role: string }).role) ? null : json({ error: 'Forbidden' }, 403)
  }
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return json({ error: 'Unauthorized' }, 401)
  const { data: u, error } = await db.auth.getUser(jwt)
  if (error || !u.user) return json({ error: 'Unauthorized' }, 401)
  const { data: adm } = await db.from('admins').select('role').eq('user_id', u.user.id).maybeSingle()
  if (!adm) return json({ error: 'Forbidden' }, 403)
  return allowed.includes((adm as { role: string }).role) ? null : json({ error: 'Forbidden' }, 403)
}
