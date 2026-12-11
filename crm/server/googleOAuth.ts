// Вход через Google на своём домене: OAuth 2.0 Authorization Code + PKCE.
//
// Зачем свой обмен кода, если есть Supabase OAuth: пока бренд приложения в Google не
// верифицирован, Google показывает на экране входа не имя приложения, а ДОМЕН редиректа.
// Через Supabase редирект идёт на `<project-ref>.supabase.co`, поэтому пользователь видит
// технический адрес. С редиректом на `https://st96.by/...` Google показывает `st96.by`.
//
// Сессию по-прежнему выдаёт Supabase Auth: id_token, полученный от Google на сервере,
// меняется на сессию через `signInWithIdToken` (grant_type=id_token). Провайдер `google`
// в Supabase остаётся тем же, пользователи не дублируются (id по sub провайдера).
//
// Безопасность (OAuth 2.0 Security BCP / RFC 9700):
// - state: случайные 32 байта, хранятся только в зашифрованной HttpOnly-cookie (10 мин),
//   сравнение с параметром URL в постоянном времени; защита от CSRF/подмешивания кода;
// - PKCE S256: verifier не покидает зашифрованную cookie, Google получает только challenge;
// - nonce: Google получает hex(sha256(nonce)), Supabase получает сам nonce — GoTrue
//   хеширует его и сверяет с claim, поэтому перехваченный/чужой id_token не подойдёт;
// - redirect_uri ровно один и задаётся на сервере (env GOOGLE_REDIRECT_URI), без домена из
//   запроса; сам код меняется только на нашем сервере вместе с client_secret;
// - анти-open-redirect: возврат только на относительный путь того же сайта;
// - cookie состояния: HttpOnly, SameSite=Lax, Secure на https, одноразовая (гасим в callback);
// - id_token проверяет Supabase (подпись, iss, aud, exp); мы дополнительно не пускаем
//   аккаунты с email_verified=false;
// - ошибки наружу generic (`/auth?error=google`), в логи — только код причины, без токенов.

import { createClient } from '@supabase/supabase-js'
import {
  cookieHeader,
  encryptSession,
  isSecure,
  openJson,
  parseCookies,
  sealJson,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  type SessionPayload,
} from './authSession.js'

export const OAUTH_COOKIE = 'st96_oauth'
export const OAUTH_TTL = 600 // 10 минут на весь вход
export const OAUTH_CALLBACK_PATH = '/api/auth-google-callback'
export const OAUTH_ERROR_PATH = '/auth?error=google'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const DEFAULT_REDIRECT = '/succes'
// Фиксированный origin callback. В проде всегда st96.by; локально/иначе — через GOOGLE_REDIRECT_URI.
const DEFAULT_CALLBACK_ORIGIN = 'https://st96.by'
const SERVICE_HOST = /(^|\.)vercel\.app$/i
const MAX_REDIRECT_LEN = 512
const MAX_CODE_LEN = 4096
const TOKEN_TIMEOUT_MS = 10_000

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string }

export type OAuthState = {
  state: string
  nonce: string
  verifier: string
  redirect: string
  exp: number
}

export type ExchangeResult = { idToken?: string; error?: string }

export type CallbackDeps = {
  now?: () => number
  exchangeCode?: (args: { code: string; config: GoogleConfig; verifier: string }) => Promise<ExchangeResult>
  signIn?: (idToken: string, nonce: string) => Promise<SessionPayload | null>
}

// Конфиг включается только когда заданы client id/secret; иначе /api/auth?action=google
// продолжает работать через Supabase (старый путь) — переключение без простоя.
export function googleConfig(): GoogleConfig | null {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim()
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
  if (!clientId || !clientSecret) return null
  const fromEnv = (process.env.GOOGLE_REDIRECT_URI || '').trim()
  const redirectUri = fromEnv || DEFAULT_CALLBACK_ORIGIN + OAUTH_CALLBACK_PATH
  try {
    const u = new URL(redirectUri)
    if (u.protocol !== 'https:' || !u.hostname) return null
  } catch {
    return null
  }
  return { clientId, clientSecret, redirectUri }
}

// Реальный публичный хост запроса (за nginx — x-forwarded-host; служебный *.vercel.app не считается).
function requestPublicHost(req: Request): string | null {
  const fwd = (req.headers.get('x-forwarded-host') || '').split(',')[0].trim()
  const host = (fwd || req.headers.get('host') || '').split(':')[0].trim().toLowerCase()
  if (!host || SERVICE_HOST.test(host)) return null
  return host
}

function b64url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return b64url(buf)
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return hex(digest)
}

export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32) // 43 символа base64url — в пределах RFC 7636
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: b64url(new Uint8Array(digest)) }
}

// Только относительный путь нашего сайта. Всё остальное — на дефолтную страницу.
export function safeRedirect(value: string | null | undefined, fallback = DEFAULT_REDIRECT): string {
  if (!value) return fallback
  const v = value.trim()
  if (!v || v.length > MAX_REDIRECT_LEN) return fallback
  if (!v.startsWith('/') || v.startsWith('//')) return fallback
  if (v.includes('\\')) return fallback
  for (let i = 0; i < v.length; i++) {
    const code = v.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f) return fallback
  }
  return v
}

// Страница ошибки в той же языковой версии, откуда пришли.
export function errorPath(redirect: string): string {
  return redirect.startsWith('/en/') ? '/en/auth?error=google' : OAUTH_ERROR_PATH
}

export function buildGoogleAuthUrl(
  config: GoogleConfig,
  params: { state: string; hashedNonce: string; challenge: string },
): string {
  const q = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: params.state,
    nonce: params.hashedNonce,
    code_challenge: params.challenge,
    code_challenge_method: 'S256',
    access_type: 'online',
    prompt: 'select_account',
    include_granted_scopes: 'true',
  })
  return GOOGLE_AUTH_URL + '?' + q.toString()
}

function redirectResponse(location: string, setCookies: string[] = []): Response {
  const res = new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
  for (const cookie of setCookies) res.headers.append('Set-Cookie', cookie)
  return res
}

function clearOAuthCookie(req: Request): string {
  return cookieHeader(OAUTH_COOKIE, '', 0, isSecure(req))
}

// Старт входа. null — конфиг не задан, вызывающий код откатывается на Supabase OAuth.
export async function startGoogleOAuth(req: Request, requestedRedirect: string | null): Promise<Response | null> {
  const config = googleConfig()
  if (!config) return null
  // Cookie состояния привязана к хосту: стартуем всегда на том же origin, что и callback,
  // иначе на www.st96.by cookie не долетит до st96.by.
  const callbackOrigin = new URL(config.redirectUri).origin
  const reqHost = requestPublicHost(req)
  if (reqHost && reqHost !== new URL(config.redirectUri).hostname) {
    const u = new URL(req.url)
    return redirectResponse(callbackOrigin + u.pathname + u.search)
  }
  const state = randomToken(32)
  const nonce = randomToken(32)
  const { verifier, challenge } = await pkcePair()
  const redirect = safeRedirect(requestedRedirect)
  const sealed = await sealJson({
    state,
    nonce,
    verifier,
    redirect,
    exp: Date.now() + OAUTH_TTL * 1000,
  } satisfies OAuthState)
  const location = buildGoogleAuthUrl(config, {
    state,
    hashedNonce: await sha256Hex(nonce),
    challenge,
  })
  return redirectResponse(location, [cookieHeader(OAUTH_COOKIE, sealed, OAUTH_TTL, isSecure(req))])
}

// Обмен кода на id_token: только server-to-server, client_secret не покидает сервер.
export async function exchangeGoogleCode(args: {
  code: string
  config: GoogleConfig
  verifier: string
}): Promise<ExchangeResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TOKEN_TIMEOUT_MS)
  try {
    const body = new URLSearchParams({
      client_id: args.config.clientId,
      client_secret: args.config.clientSecret,
      code: args.code,
      code_verifier: args.verifier,
      grant_type: 'authorization_code',
      redirect_uri: args.config.redirectUri,
    })
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      signal: controller.signal,
    })
    if (!res.ok) return { error: 'google_token_http_' + res.status }
    const data = (await res.json().catch(() => null)) as { id_token?: unknown } | null
    const idToken = typeof data?.id_token === 'string' ? data.id_token : ''
    if (!idToken || idToken.length > MAX_CODE_LEN * 4) return { error: 'google_no_id_token' }
    return { idToken }
  } catch (err) {
    return { error: err instanceof Error && err.name === 'AbortError' ? 'google_token_timeout' : 'google_token_failed' }
  } finally {
    clearTimeout(timer)
  }
}

// Payload id_token без проверки подписи — только для чтения email_verified.
// Подпись, iss, aud и exp проверяет Supabase (signInWithIdToken), не мы.
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const bin = atob(padded)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function emailUnverified(claims: Record<string, unknown> | null): boolean {
  if (!claims) return false // claim отсутствует — решение оставляем Supabase
  const v = claims.email_verified
  return v === false || v === 'false'
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Выдаёт сессию Supabase по id_token от Google. Клиент — anon/key из env (не service_role
// по возможности), сам пользователь создаётся/находится внутри GoTrue по provider+sub.
export async function signInWithGoogleIdToken(idToken: string, nonce: string): Promise<SessionPayload | null> {
  const url = process.env.SUPABASE_URL
  const key =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce })
  if (error || !data?.session) return null
  const s = data.session
  return {
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: s.expires_at ?? null,
    user: { id: s.user.id, email: s.user.email ?? null },
  }
}

export async function googleCallback(req: Request, deps: CallbackDeps = {}): Promise<Response> {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: { code: 'method_not_allowed' } }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  }
  const url = new URL(req.url)
  const fail = (redirect: string, reason: string): Response => {
    console.error('[google-oauth]', reason)
    return redirectResponse(errorPath(redirect), [clearOAuthCookie(req)])
  }

  const config = googleConfig()
  if (!config) return fail(DEFAULT_REDIRECT, 'not_configured')

  const raw = parseCookies(req.headers.get('cookie'))[OAUTH_COOKIE]
  const st = raw ? await openJson<OAuthState>(raw) : null
  if (!st || typeof st.state !== 'string' || !st.state || typeof st.exp !== 'number') {
    return fail(DEFAULT_REDIRECT, 'state_cookie_missing')
  }
  if (typeof st.verifier !== 'string' || !st.verifier || typeof st.nonce !== 'string' || !st.nonce) {
    return fail(DEFAULT_REDIRECT, 'state_cookie_invalid')
  }
  const redirect = safeRedirect(typeof st.redirect === 'string' ? st.redirect : null)

  const now = (deps.now ?? Date.now)()
  if (!Number.isFinite(st.exp) || st.exp <= now) return fail(redirect, 'state_expired')

  const stateParam = url.searchParams.get('state') || ''
  if (!stateParam || stateParam.length > 512 || !constantTimeEqual(st.state, stateParam)) {
    return fail(redirect, 'state_mismatch')
  }

  // Пользователь отказал / Google вернул ошибку — это не сбой, ведём на страницу входа.
  if (url.searchParams.get('error')) return fail(redirect, 'google_error')

  const code = url.searchParams.get('code') || ''
  if (!code || code.length > MAX_CODE_LEN || /[\s\x00-\x1f]/.test(code)) {
    return fail(redirect, 'code_missing')
  }

  const exchanged = await (deps.exchangeCode ?? exchangeGoogleCode)({ code, config, verifier: st.verifier })
  if (!exchanged.idToken) return fail(redirect, exchanged.error || 'exchange_failed')

  // Не пускаем аккаунты с неподтверждённым email (в норме Google всегда отдаёт true) и чужой
  // audience (id_token выписан не на наш client_id — значит, и не на этот OAuth-клиент).
  const claims = decodeJwtPayload(exchanged.idToken)
  if (emailUnverified(claims)) return fail(redirect, 'email_unverified')
  if (claims && typeof claims.aud === 'string' && claims.aud && claims.aud !== config.clientId) {
    return fail(redirect, 'audience_mismatch')
  }

  const payload = await (deps.signIn ?? signInWithGoogleIdToken)(exchanged.idToken, st.nonce)
  if (!payload) return fail(redirect, 'signin_failed')

  const sessionCookie = cookieHeader(SESSION_COOKIE, await encryptSession(payload), SESSION_MAX_AGE, isSecure(req))
  return redirectResponse(redirect, [sessionCookie, clearOAuthCookie(req)])
}
