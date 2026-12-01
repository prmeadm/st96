// Авторизация через серверный прокси /api/auth (HTTP-only cookie).
// В браузере нет ни supabase.co, ни anon-ключа, ни sb- токена, ни @supabase/supabase-js.

export type AuthUser = { id: string; email: string | null }

type Api = {
  user?: AuthUser | null
  needs_confirmation?: boolean
  ok?: boolean
  error?: { code?: string; message?: string }
}

async function call(action: string, init?: RequestInit): Promise<Api> {
  const res = await fetch('/api/auth?action=' + action, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  return (await res.json().catch(() => ({}))) as Api
}

const msg = (a: Api) => a.error?.message || a.error?.code || 'auth_failed'

// --- локальный кэш пользователя и подписчики (аналог onAuthStateChange) ---
let current: AuthUser | null = null
const listeners = new Set<(u: AuthUser | null) => void>()

function setCurrent(u: AuthUser | null) {
  current = u
  listeners.forEach((cb) => cb(u))
}

export function onAuthChange(cb: (u: AuthUser | null) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function notifyTabs() {
  try {
    localStorage.setItem('st96-auth-changed', String(Date.now()))
  } catch {
    /* приватный режим */
  }
}

// Синхронизация сессии между вкладками и проактивное продление токена.
if (typeof window !== 'undefined') {
  // Каждые 15 минут сервер обновляет токен и перезаписывает cookie (access-токен живёт ~1 ч).
  window.setInterval(() => {
    void getSession()
  }, 15 * 60 * 1000)
  window.addEventListener('storage', (e) => {
    if (e.key === 'st96-auth-changed') void getSession()
  })
  const onVis = () => {
    if (document.visibilityState === 'visible') void getSession()
  }
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('focus', () => {
    void getSession()
  })
}

export async function getSession(): Promise<AuthUser | null> {
  const a = await call('session')
  setCurrent(a.user ?? null)
  return current
}

// Явное продление сессии: сервер обновляет токен и перезаписывает cookie. null — сессии нет.
export async function refreshSession(): Promise<AuthUser | null> {
  const a = await call('refresh', { method: 'POST' })
  setCurrent(a.user ?? null)
  if (!a.user) notifyTabs()
  return current
}

export async function signIn(email: string, password: string): Promise<{ error?: string }> {
  const a = await call('signin', { method: 'POST', body: JSON.stringify({ email, password }) })
  if (a.error) return { error: msg(a) }
  setCurrent(a.user ?? null)
  notifyTabs()
  return {}
}

export async function signUp(email: string, password: string, redirectTo?: string): Promise<{ needsConfirmation: boolean; error?: string }> {
  const a = await call('signup', { method: 'POST', body: JSON.stringify({ email, password, redirectTo }) })
  if (a.error) return { needsConfirmation: false, error: msg(a) }
  if (a.user) {
    setCurrent(a.user)
    notifyTabs()
    return { needsConfirmation: false }
  }
  return { needsConfirmation: true }
}

export async function resendEmail(email: string, redirectTo?: string): Promise<{ error?: string }> {
  const a = await call('resend', { method: 'POST', body: JSON.stringify({ email, redirectTo }) })
  return a.error ? { error: msg(a) } : {}
}

export async function resetPassword(email: string, redirectTo: string): Promise<{ error?: string }> {
  const a = await call('reset', { method: 'POST', body: JSON.stringify({ email, redirectTo }) })
  return a.error ? { error: msg(a) } : {}
}

export async function resetPasswordConfirm(access_token: string, refresh_token: string, password: string): Promise<{ error?: string }> {
  const a = await call('resetPassword', { method: 'POST', body: JSON.stringify({ access_token, refresh_token, password }) })
  if (a.error) return { error: msg(a) }
  setCurrent(a.user ?? null)
  notifyTabs()
  return {}
}

export async function telegram(token_hash: string): Promise<{ error?: string }> {
  const a = await call('telegram', { method: 'POST', body: JSON.stringify({ token_hash }) })
  if (a.error) return { error: msg(a) }
  setCurrent(a.user ?? null)
  notifyTabs()
  return {}
}

export function google(redirect?: string): void {
  const q = redirect ? '&redirect=' + encodeURIComponent(redirect) : ''
  window.location.assign('/api/auth?action=google' + q)
}

export async function setSessionFromUrl(access_token: string, refresh_token?: string): Promise<{ error?: string }> {
  const a = await call('setSession', { method: 'POST', body: JSON.stringify({ access_token, refresh_token }) })
  if (a.error) return { error: msg(a) }
  setCurrent(a.user ?? null)
  notifyTabs()
  return {}
}

export async function signOut(): Promise<void> {
  await call('logout', { method: 'POST' })
  setCurrent(null)
  notifyTabs()
}
