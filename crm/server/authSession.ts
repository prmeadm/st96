// Серверная сессия авторизации в HTTP-only cookie.
// Убирает Supabase из браузера: браузер не видит ни supabase.co, ни anon-ключ, ни sb- токен.
// Работает и в edge (Vercel), и в nodejs-рантайме (Web Crypto + atob/btoa есть в обоих).

export const SESSION_COOKIE = 'st96_sid'

export type SessionUser = { id: string; email: string | null }
export type SessionPayload = {
  access_token: string
  refresh_token: string
  expires_at: number | null
  user: SessionUser
}

import { createClient } from '@supabase/supabase-js'

const enc = new TextEncoder()
const dec = new TextDecoder()

// Ключ шифрования cookie. Отдельный SESSION_SECRET предпочтителен; без него — service_role.
// Ротация ключа: поменять SESSION_SECRET — все сессии сбросятся.
function secret(): string {
  return process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
}

async function deriveKey(raw: string) {
  if (!raw) throw new Error('Session secret is not configured (SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY)')
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(raw))
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

function b64url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unb64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// Шифрует произвольный JSON тем же ключом (сессия, OAuth-state и т.п.).
export async function sealJson(value: unknown): Promise<string> {
  const key = await deriveKey(secret())
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)))
  const body = new Uint8Array(ct)
  const buf = new Uint8Array(12 + body.length)
  buf.set(iv, 0)
  buf.set(body, 12)
  return b64url(buf)
}

export async function openJson<T>(token: string): Promise<T | null> {
  if (!token) return null
  try {
    const key = await deriveKey(secret())
    const buf = unb64url(token)
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12))
    return JSON.parse(dec.decode(pt)) as T
  } catch {
    return null
  }
}

export async function encryptSession(payload: SessionPayload): Promise<string> {
  return sealJson(payload)
}

export async function decryptSession(token: string): Promise<SessionPayload | null> {
  return openJson<SessionPayload>(token)
}

export function parseCookies(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    const v = part.slice(i + 1).trim()
    if (k) {
      try {
        out[k] = decodeURIComponent(v)
      } catch {
        out[k] = v // кривой % в cookie не должен ронять весь парсинг
      }
    }
  }
  return out
}

export async function readSession(req: Request): Promise<SessionPayload | null> {
  return decryptSession(parseCookies(req.headers.get('cookie'))[SESSION_COOKIE])
}

// Читает cookie из «сырых» заголовков (nodejs-рантайм cabinet-pdf, где Request недоступен).
export async function readSessionFromHeaders(headers: Record<string, string | string[] | undefined>): Promise<SessionPayload | null> {
  const raw = headers['cookie']
  const cookie = Array.isArray(raw) ? raw[0] : raw || ''
  return decryptSession(parseCookies(cookie)[SESSION_COOKIE])
}

export function cookieHeader(name: string, value: string, maxAge: number, secure: boolean): string {
  const parts = [name + '=' + encodeURIComponent(value), 'Path=/', 'HttpOnly', 'SameSite=Lax']
  if (secure) parts.push('Secure')
  // Max-Age добавляется всегда: 0 — корректное удаление cookie при logout.
  parts.push('Max-Age=' + maxAge)
  return parts.join('; ')
}

export const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 дней — как persistSession раньше

export function isSecure(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto') || ''
  if (proto) return proto.split(',')[0].trim() === 'https'
  const u = new URL(req.url)
  return u.protocol === 'https:'
}

// Разрешает пользователя из payload. Если access-токен истёк — обновляет через refresh-токен.
// Возвращает актуальный payload (когда токен был обновлён) или null (сессия недействительна).
export async function resolveUser(payload: SessionPayload): Promise<{ user: SessionUser; payload: SessionPayload } | null> {
  const url = process.env.SUPABASE_URL
  const anon = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon) return null
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data } = await client.auth.getUser(payload.access_token)
  if (data.user) {
    return { user: { id: data.user.id, email: data.user.email ?? null }, payload }
  }
  if (payload.refresh_token) {
    const { data: r } = await client.auth.refreshSession({ refresh_token: payload.refresh_token })
    if (r.session) {
      const u = r.session.user
      const fresh: SessionPayload = {
        access_token: r.session.access_token,
        refresh_token: r.session.refresh_token ?? payload.refresh_token,
        expires_at: r.session.expires_at ?? null,
        user: { id: u.id, email: u.email ?? null },
      }
      return { user: fresh.user, payload: fresh }
    }
  }
  return null
}
