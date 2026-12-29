import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from './supabase'

type SessionUser = { id: string; email: string | null }
type MfaInfo = { required: boolean; enrolled: boolean }

type Ctx = { email: string; role: string; signOut: () => void }
const AuthCtx = createContext<Ctx | null>(null)
export const useAuth = () => useContext(AuthCtx)!

type State = 'loading' | 'out' | 'mfa' | 'enroll' | 'noaccess' | 'ok'

async function fetchSession(): Promise<{ user: SessionUser | null; mfa?: MfaInfo }> {
  try {
    const r = await fetch('/api/auth?action=session')
    const j = await r.json().catch(() => ({}))
    return { user: j.user ?? null, mfa: j.mfa }
  } catch {
    return { user: null }
  }
}

async function postAuth(action: string, body?: unknown): Promise<Record<string, any>> {
  try {
    const r = await fetch('/api/auth?action=' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body == null ? undefined : JSON.stringify(body),
    })
    return (await r.json().catch(() => ({}))) as Record<string, any>
  } catch {
    return { error: { message: 'network' } }
  }
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('')
  const [mfa, setMfa] = useState<{ factorId: string; qr: string; secret: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const beginEnroll = useCallback(async () => {
    setError('')
    const j = await postAuth('mfa_enroll')
    if (j.factorId) {
      setMfa({ factorId: j.factorId, qr: j.qr_code, secret: j.secret })
      setState('enroll')
      return
    }
    // Фактор уже появился в другой вкладке — перечитаем статус сессии.
    if (j.error?.code === 'mfa_already_enrolled') {
      setState('mfa')
      return
    }
    setError(j.error?.message || 'Не удалось включить двухфакторную защиту')
    setState('mfa')
  }, [])

  const check = useCallback(async () => {
    const j = await fetchSession()
    if (!j.user) {
      setState('out')
      return
    }
    setEmail(j.user.email ?? '')
    if (j.mfa?.required) {
      if (j.mfa.enrolled) setState('mfa')
      else await beginEnroll()
      return
    }
    const { data } = await supabase.from('admins').select('user_id, role').eq('user_id', j.user.id).maybeSingle()
    if (data) {
      setRole(String((data as { role?: unknown }).role || ''))
      setState('ok')
    } else {
      setState('noaccess')
    }
  }, [beginEnroll])

  useEffect(() => {
    const sub = supabase.auth.onAuthStateChange(() => {
      setTimeout(() => void check(), 0)
    })
    void check()
    return () => sub.data.subscription.unsubscribe()
  }, [check])

  const verify = async (code: string) => {
    setBusy(true)
    setError('')
    const j = await postAuth('mfa_verify', mfa ? { code, factorId: mfa.factorId } : { code })
    setBusy(false)
    if (j.error) {
      setError(j.error.code === 'mfa_invalid_code' ? 'Неверный код. Проверьте время на телефоне и попробуйте снова.' : j.error.message || 'Не удалось проверить код')
      return
    }
    setMfa(null)
    await check()
  }

  if (state === 'loading') return <div className="login"><div className="hint">Загрузка…</div></div>
  if (state === 'out') return <Login />
  if (state === 'mfa' || state === 'enroll') {
    return <MfaForm enroll={mfa} busy={busy} error={error} onVerify={verify} onEnroll={() => void beginEnroll()} />
  }
  if (state === 'noaccess')
    return (
      <div className="login">
        <div className="card">
          <h3>Нет доступа</h3>
          <div className="hint">Аккаунт {email} не добавлен в администраторы. Попросите владельца выдать доступ.</div>
          <button className="btn" onClick={() => supabase.auth.signOut()}>Выйти</button>
        </div>
      </div>
    )
  return <AuthCtx.Provider value={{ email, role, signOut: () => supabase.auth.signOut() }}>{children}</AuthCtx.Provider>
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (err) setError(err.message === 'Invalid login credentials' ? 'Неверная почта или пароль' : 'Не удалось войти. Попробуйте ещё раз.')
    setBusy(false)
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <h3 style={{ fontSize: 18 }}>ST96 — вход</h3>
        <div className="fld"><label htmlFor="em">Почта</label><input id="em" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="fld"><label htmlFor="pw">Пароль</label><input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
      </form>
    </div>
  )
}

function MfaForm({ enroll, busy, error, onVerify, onEnroll }: { enroll: { factorId: string; qr: string; secret: string } | null; busy: boolean; error: string; onVerify: (code: string) => void; onEnroll: () => void }) {
  const [code, setCode] = useState('')
  const title = enroll ? 'Подключите приложение-аутентификатор' : 'Двухфакторная защита'
  const hint = enroll
    ? 'Отсканируйте QR-код в Google Authenticator или другом TOTP-приложении и введите 6 цифр. Без этого доступ к админке не откроется.'
    : 'Введите 6-значный код из приложения-аутентификатора.'

  return (
    <div className="login">
      <form className="card" onSubmit={(e) => { e.preventDefault(); onVerify(code.trim()) }}>
        <h3 style={{ fontSize: 18 }}>{title}</h3>
        {enroll && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }}>
              <img src={enroll.qr} alt="QR-код для приложения-аутентификатора" width={200} height={200} />
            </div>
            <div className="hint" style={{ wordBreak: 'break-all', marginBottom: 10 }}>Ключ для ручного ввода: <code>{enroll.secret}</code></div>
          </>
        )}
        <div className="hint" style={{ marginBottom: 10 }}>{hint}</div>
        <div className="fld"><label htmlFor="mfa">Код из приложения</label><input id="mfa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? 'Проверяем…' : 'Подтвердить'}</button>
        {!enroll && (
          <button type="button" className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={onEnroll}>Подключить приложение заново</button>
        )}
      </form>
    </div>
  )
}
