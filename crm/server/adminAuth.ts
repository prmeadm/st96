import { createClient } from '@supabase/supabase-js'
import { dbSchema } from './env.js'
import { readSession, resolveUser } from './authSession.js'

export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

function client(url: string, key: string) {
  return createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } })
}

/** Уровень assurance из Supabase JWT (aal1 — только пароль, aal2 — пройден MFA). */
export function aalOfToken(token: string): string | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const pad = '='.repeat((4 - (part.length % 4)) % 4)
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/') + pad)
    const aal = (JSON.parse(json) as { aal?: unknown }).aal
    return typeof aal === 'string' ? aal : null
  } catch {
    return null
  }
}

export type AdminActor = { userId: string; role: string; token: string; aal: string | null }

/** Идентификатор админа из cookie-сессии st96_sid (или старый Bearer). Для audit_log: ручное
 * подтверждение оплаты при cookie-входе иначе писалось бы без актора. null = не найден. */
export async function adminUserId(req: Request, url: string, key: string): Promise<string | null> {
  const s = await readSession(req)
  if (s) {
    const r = await resolveUser(s)
    if (r) return r.user.id
  }
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return null
  const db = client(url, key)
  const { data: u } = await db.auth.getUser(jwt).catch(() => ({ data: { user: null } }))
  return u.user?.id ?? null
}

/**
 * Проверяет сотрудника: сессия/токен действителен, есть в admins, роль из allowed (если задана).
 * MFA: для owner/billing и для всех, у кого есть подтверждённый фактор, требуется aal2.
 * Возвращает актора для дальнейших проверок роли либо готовый Response с ошибкой.
 */
export async function currentAdmin(req: Request, url: string, key: string, allowed?: string[]): Promise<AdminActor | Response> {
  const db = client(url, key)
  let uid: string
  let token: string
  const s = await readSession(req)
  if (s) {
    const r = await resolveUser(s)
    if (!r) return json({ error: 'Unauthorized' }, 401)
    uid = r.user.id
    token = r.payload.access_token
  } else {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!jwt) return json({ error: 'Unauthorized' }, 401)
    const { data: u, error } = await db.auth.getUser(jwt)
    if (error || !u.user) return json({ error: 'Unauthorized' }, 401)
    uid = u.user.id
    token = jwt
  }
  const { data: adm } = await db.from('admins').select('user_id, role').eq('user_id', uid).maybeSingle()
  if (!adm) return json({ error: 'Forbidden' }, 403)
  const role = String((adm as { role?: unknown }).role || '')
  if (allowed && !allowed.includes(role)) return json({ error: 'Forbidden' }, 403)

  const { data: au } = await db.auth.admin.getUserById(uid)
  const factors = ((au?.user?.factors ?? []) as { status?: string }[])
  const hasVerifiedFactor = factors.some((f) => f.status === 'verified')
  const aal = aalOfToken(token)
  if ((role === 'owner' || role === 'billing' || hasVerifiedFactor) && aal !== 'aal2') {
    return json({ error: 'mfa_required', mfa_enrolled: hasVerifiedFactor }, 403)
  }
  return { userId: uid, role, token, aal }
}

/** Пускает только сотрудников (опционально — только указанные роли) и с пройденным MFA, если он обязателен. */
export async function requireAdmin(req: Request, url: string, key: string, allowed?: string[]): Promise<Response | null> {
  const r = await currentAdmin(req, url, key, allowed)
  return r instanceof Response ? r : null
}

/** Пускает только администратора с одной из допустимых ролей (напр. ['owner']). null = можно. */
export async function requireRole(req: Request, url: string, key: string, allowed: string[]): Promise<Response | null> {
  return requireAdmin(req, url, key, allowed)
}
