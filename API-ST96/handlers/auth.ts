/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { publicOrigin } from '../../crm/server/publicUrl.js'
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  cookieHeader,
  encryptSession,
  readSession,
  resolveUser,
  isSecure,
  type SessionPayload,
  type SessionUser,
} from '../../crm/server/authSession.js'
import { startGoogleOAuth } from '../../crm/server/googleOAuth.js'
import { aalOfToken } from '../../crm/server/adminAuth.js'
import { dbSchema } from '../../crm/server/env.js'

export const config = { runtime: 'edge' }

type Db = any

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

function authClient(): Db | null {
  const url = process.env.SUPABASE_URL
  const anon =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon) return null
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }) as any
}

function userOf(session: { user: { id: string; email?: string | null } } | null | undefined): SessionUser | null {
  if (!session?.user) return null
  return { id: session.user.id, email: session.user.email ?? null }
}

function payloadOf(session: any): SessionPayload | null {
  if (!session) return null
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at ?? null,
    user: { id: session.user.id, email: session.user.email ?? null },
  }
}

async function setSessionCookie(res: Response, payload: SessionPayload, secure: boolean): Promise<void> {
  const value = await encryptSession(payload)
  res.headers.set('Set-Cookie', cookieHeader(SESSION_COOKIE, value, SESSION_MAX_AGE, secure))
}

function clearSessionCookie(secure: boolean): string {
  return cookieHeader(SESSION_COOKIE, '', 0, secure)
}

function svgToDataUri(svg: string): string {
  if (svg.startsWith('data:')) return svg
  const bytes = new TextEncoder().encode(svg)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return 'data:image/svg+xml;base64,' + btoa(bin)
}

function serviceClient(): Db | null {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { db: { schema: dbSchema() }, auth: { persistSession: false, autoRefreshToken: false } }) as any
}

/** Статус MFA для сотрудника: обязателен для owner/billing и для тех, у кого уже есть фактор. */
async function mfaInfo(userId: string, token: string): Promise<{ required: boolean; enrolled: boolean } | null> {
  const db = serviceClient()
  if (!db) return null
  const { data: adm } = await db.from('admins').select('role').eq('user_id', userId).maybeSingle()
  if (!adm) return null
  const { data: au } = await db.auth.admin.getUserById(userId)
  const factors = ((au?.user?.factors ?? []) as { status?: string }[])
  const enrolled = factors.some((f) => f.status === 'verified')
  const role = String((adm as { role?: unknown }).role || '')
  const required = (role === 'owner' || role === 'billing' || enrolled) && aalOfToken(token) !== 'aal2'
  return { required, enrolled }
}

async function clientWithSession(payload: SessionPayload): Promise<Db | null> {
  const url = process.env.SUPABASE_URL
  const anon = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon) return null
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }) as any
  const { error } = await c.auth.setSession({ access_token: payload.access_token, refresh_token: payload.refresh_token })
  return error ? null : c
}

// Публичный боевой origin: за прокси req.url может быть служебным *.vercel.app.
function originOf(req: Request): string {
  return publicOrigin(req)
}

export default async function handler(req: Request) {
  const secure = isSecure(req)
  const url = new URL(req.url)
  const action = url.searchParams.get('action') || 'session'
  const client = authClient()

  // --- GET /api/auth?action=session ---
  if (action === 'session') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const payload = await readSession(req)
    if (!payload) return json({ user: null })
    const resolved = await resolveUser(payload)
    if (!resolved) {
      const res = json({ user: null })
      res.headers.set('Set-Cookie', clearSessionCookie(secure))
      return res
    }
    const mfa = await mfaInfo(resolved.user.id, resolved.payload.access_token)
    const res = json({ user: resolved.user, ...(mfa ? { mfa } : {}) })
    if (resolved.payload.access_token !== payload.access_token) {
      await setSessionCookie(res, resolved.payload, secure)
    }
    return res
  }

  // --- GET /api/auth?action=google → вход через Google ---
  if (action === 'google') {
    // Свой обмен кода на st96.by (Google показывает «st96.by», а не *.supabase.co), когда
    // заданы GOOGLE_CLIENT_ID/SECRET; иначе — прежний путь через Supabase OAuth (fallback).
    const started = await startGoogleOAuth(req, url.searchParams.get('redirect'))
    if (started) return started
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    let redirect = url.searchParams.get('redirect') || '/succes'
    if (!redirect.startsWith('/') || redirect.startsWith('//')) redirect = '/succes'
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: originOf(req) + redirect },
    })
    if (error || !data?.url) return json({ error: { code: 'oauth_failed', message: error?.message || 'oauth_failed' } }, 502)
    return Response.redirect(data.url, 302)
  }

  if (req.method !== 'POST') return json({ error: { code: 'method_not_allowed', message: 'Method not allowed' } }, 405)

  let body: Record<string, unknown> = {}
  try {
    const raw = await req.text()
    if (raw) body = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return json({ error: { code: 'invalid_json', message: 'Invalid JSON' } }, 400)
  }

  // --- POST /api/auth?action=signin ---
  if (action === 'signin') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!email || !password) return json({ error: { code: 'bad_request', message: 'Email and password are required' } }, 400)
    const { data, error } = await client.auth.signInWithPassword({ email, password })
    if (error || !data.session) {
      const m = (error?.message || '').toLowerCase()
      if (m.includes('email not confirmed')) return json({ error: { code: 'email_not_confirmed', message: 'Email not confirmed' } }, 403)
      if (m.includes('invalid login credentials')) return json({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } }, 401)
      return json({ error: { code: 'auth_failed', message: error?.message || 'auth_failed' } }, 401)
    }
    const payload = payloadOf(data.session)
    if (!payload) return json({ error: { code: 'auth_failed', message: 'No session' } }, 500)
    const mfa = await mfaInfo(payload.user.id, payload.access_token)
    const res = json({ user: payload.user, ...(mfa ? { mfa } : {}) })
    await setSessionCookie(res, payload, secure)
    return res
  }

  // --- POST /api/auth?action=mfa_enroll / mfa_verify (TOTP для сотрудников) ---
  if (action === 'mfa_enroll' || action === 'mfa_verify') {
    const payload = await readSession(req)
    if (!payload) return json({ error: { code: 'unauthorized', message: 'Not signed in' } }, 401)
    const resolved = await resolveUser(payload)
    if (!resolved) {
      const res = json({ error: { code: 'unauthorized', message: 'Session expired' } }, 401)
      res.headers.set('Set-Cookie', clearSessionCookie(secure))
      return res
    }
    const db = serviceClient()
    if (!db) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const { data: adm } = await db.from('admins').select('role').eq('user_id', resolved.user.id).maybeSingle()
    if (!adm) return json({ error: { code: 'forbidden', message: 'Not a staff account' } }, 403)
    const auth = await clientWithSession(resolved.payload)
    if (!auth) return json({ error: { code: 'unauthorized', message: 'Session expired' } }, 401)

    if (action === 'mfa_enroll') {
      const { data: list, error: listErr } = await auth.auth.mfa.listFactors()
      if (listErr) return json({ error: { code: 'mfa_failed', message: listErr.message } }, 400)
      const all = ((list?.all ?? []) as { status?: string }[])
      if (all.some((f) => f.status === 'verified')) return json({ error: { code: 'mfa_already_enrolled', message: 'MFA is already enabled' } }, 409)
      const { data, error } = await auth.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ST96 admin' })
      if (error || !data?.totp) return json({ error: { code: 'mfa_enroll_failed', message: error?.message || 'enroll_failed' } }, 400)
      return json({ factorId: data.id, qr_code: svgToDataUri(data.totp.qr_code), secret: data.totp.secret, uri: data.totp.uri })
    }

    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (!/^\d{6}$/.test(code)) return json({ error: { code: 'bad_code', message: 'Enter a 6-digit code' } }, 400)
    let factorId = typeof body.factorId === 'string' ? body.factorId : ''
    if (!factorId) {
      const { data: list } = await auth.auth.mfa.listFactors()
      const f = ((list?.all ?? []) as { id?: string; factor_type?: string; status?: string }[])
        .find((x) => x.factor_type === 'totp' && x.status === 'verified')
      factorId = f?.id ?? ''
    }
    if (!factorId) return json({ error: { code: 'mfa_not_enrolled', message: 'MFA is not set up' } }, 400)
    const { data, error } = await auth.auth.mfa.challengeAndVerify({ factorId, code })
    if (error || !data?.access_token) return json({ error: { code: 'mfa_invalid_code', message: 'Invalid code' } }, 401)
    const newPayload: SessionPayload = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
      user: { id: data.user.id, email: data.user.email ?? null },
    }
    const res = json({ user: newPayload.user })
    await setSessionCookie(res, newPayload, secure)
    return res
  }

  // --- POST /api/auth?action=signup ---
  if (action === 'signup') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const redirectTo = typeof body.redirectTo === 'string' && body.redirectTo.startsWith('/') ? body.redirectTo : '/succes'
    if (!email || !password) return json({ error: { code: 'bad_request', message: 'Email and password are required' } }, 400)
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: originOf(req) + redirectTo, data: { full_name: '' } },
    })
    if (error) {
      const m = (error.message || '').toLowerCase()
      if (m.includes('rate limit') || m.includes('too many')) return json({ error: { code: 'rate_limit', message: 'Too many requests' } }, 429)
      return json({ error: { code: 'signup_failed', message: error.message } }, 400)
    }
    if (data.session) {
      const payload = payloadOf(data.session)
      if (!payload) return json({ error: { code: 'auth_failed', message: 'No session' } }, 500)
      const res = json({ user: payload.user, needs_confirmation: false })
      await setSessionCookie(res, payload, secure)
      return res
    }
    return json({ user: userOf(data.user), needs_confirmation: true })
  }

  // --- POST /api/auth?action=setSession (обмен токенов из URL на cookie) ---
  if (action === 'setSession') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const access_token = typeof body.access_token === 'string' ? body.access_token : ''
    const refresh_token = typeof body.refresh_token === 'string' ? body.refresh_token : ''
    if (!access_token) return json({ error: { code: 'bad_request', message: 'access_token is required' } }, 400)
    const { data, error } = await client.auth.setSession({ access_token, refresh_token })
    if (error || !data.session) return json({ error: { code: 'auth_failed', message: error?.message || 'auth_failed' } }, 401)
    const payload = payloadOf(data.session)
    if (!payload) return json({ error: { code: 'auth_failed', message: 'No session' } }, 500)
    const res = json({ user: payload.user })
    await setSessionCookie(res, payload, secure)
    return res
  }

  // --- POST /api/auth?action=telegram (verifyOtp magiclink) ---
  if (action === 'telegram') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const token_hash = typeof body.token_hash === 'string' ? body.token_hash : ''
    if (!token_hash) return json({ error: { code: 'bad_request', message: 'token_hash is required' } }, 400)
    const { data, error } = await client.auth.verifyOtp({ token_hash, type: 'magiclink' })
    if (error || !data.session) return json({ error: { code: 'verify_failed', message: error?.message || 'verify_failed' } }, 401)
    const payload = payloadOf(data.session)
    if (!payload) return json({ error: { code: 'auth_failed', message: 'No session' } }, 500)
    const res = json({ user: payload.user })
    await setSessionCookie(res, payload, secure)
    return res
  }

  // --- POST /api/auth?action=resend ---
  if (action === 'resend') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const redirectTo = typeof body.redirectTo === 'string' && body.redirectTo.startsWith('/') ? body.redirectTo : '/succes'
    if (!email) return json({ error: { code: 'bad_request', message: 'email is required' } }, 400)
    const { error } = await client.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: originOf(req) + redirectTo },
    })
    if (error) return json({ error: { code: 'resend_failed', message: error.message } }, 400)
    return json({ ok: true })
  }

  // --- POST /api/auth?action=reset (запрос восстановления: проверка email + письмо) ---
  if (action === 'reset') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const redirectTo = typeof body.redirectTo === 'string' && body.redirectTo.startsWith('/') && !body.redirectTo.startsWith('//')
      ? body.redirectTo
      : '/auth?mode=reset'
    if (!email) return json({ error: { code: 'bad_request', message: 'email is required' } }, 400)
    // Не раскрываем, зарегистрирован ли email: ответ одинаковый (кроме rate-limit).
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: originOf(req) + redirectTo })
    if (error) {
      const m = (error.message || '').toLowerCase()
      if (m.includes('rate limit') || m.includes('too many')) return json({ error: { code: 'rate_limit', message: 'Too many requests' } }, 429)
      console.error('password reset failed', error.message)
    }
    return json({ ok: true })
  }

  // --- POST /api/auth?action=resetPassword (установка нового пароля по ссылке) ---
  if (action === 'resetPassword') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const access_token = typeof body.access_token === 'string' ? body.access_token : ''
    const refresh_token = typeof body.refresh_token === 'string' ? body.refresh_token : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!access_token || !password) return json({ error: { code: 'bad_request', message: 'access_token and password are required' } }, 400)
    const { data: s, error: serr } = await client.auth.setSession({ access_token, refresh_token })
    if (serr || !s.session) return json({ error: { code: 'reset_expired', message: 'Reset link expired or invalid' } }, 401)
    const email = s.session.user.email
    const { error: uerr } = await client.auth.updateUser({ password })
    if (uerr) {
      const m = (uerr.message || '').toLowerCase()
      if (m.includes('password') && (m.includes('least') || m.includes('short'))) return json({ error: { code: 'weak_password', message: uerr.message } }, 400)
      return json({ error: { code: 'reset_failed', message: uerr.message } }, 400)
    }
    // Свежий вход по новому паролю, чтобы cookie содержал валидную сессию после сброса.
    if (!email) return json({ error: { code: 'auth_failed', message: 'No email on session' } }, 500)
    const { data: s2, error: s2err } = await client.auth.signInWithPassword({ email, password })
    if (s2err || !s2.session) return json({ error: { code: 'reset_failed', message: s2err?.message || 'signin_failed' } }, 400)
    const payload = payloadOf(s2.session)
    if (!payload) return json({ error: { code: 'auth_failed', message: 'No session' } }, 500)
    const res = json({ user: payload.user })
    await setSessionCookie(res, payload, secure)
    return res
  }

  // --- POST /api/auth?action=refresh ---
  if (action === 'refresh') {
    if (!client) return json({ error: { code: 'not_configured', message: 'Auth is not configured' } }, 503)
    const payload = await readSession(req)
    if (!payload) return json({ user: null }, 401)
    const resolved = await resolveUser(payload)
    if (!resolved) {
      const res = json({ user: null }, 401)
      res.headers.set('Set-Cookie', clearSessionCookie(secure))
      return res
    }
    const res = json({ user: resolved.user })
    await setSessionCookie(res, resolved.payload, secure)
    return res
  }

  // --- POST /api/auth?action=logout ---
  if (action === 'logout') {
    const res = json({ ok: true })
    res.headers.set('Set-Cookie', clearSessionCookie(secure))
    return res
  }

  return json({ error: { code: 'unknown_action', message: 'Unknown action' } }, 404)
}
