import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MailCheck,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useSeo } from '../hooks/useSeo'
import { localePath, useLang, type Lang } from '../lib/i18n'
import { getSession, signIn, signUp, resendEmail, resetPassword, resetPasswordConfirm, telegram, google } from '../lib/auth'

const T = {
  ru: {
    seoTitle: 'Вход в личный кабинет — ST96',
    seoDescription: 'Вход и регистрация в личном кабинете ST96: email и пароль, Telegram или Google.',
    kicker: 'Личный кабинет',
    title: 'Один аккаунт для пакетов, задач и документов',
    lead: 'Пакет поддержки, остаток кредитов, задачи, проекты, заявки и закрывающие документы — в одном месте.',
    bullets: [
      'Пакет и кредиты по каждому проекту',
      'История задач и списаний',
      'Счета, акты и чеки всегда под рукой',
    ],
    signInTab: 'Войти',
    signUpTab: 'Регистрация',
    signInLead: 'Войдите, чтобы открыть кабинет.',
    signUpLead: 'Создайте аккаунт — это займёт минуту.',
    email: 'Email',
    emailHint: 'Email — это ваш логин',
    password: 'Пароль',
    passwordConfirm: 'Повторите пароль',
    show: 'Показать пароль',
    hide: 'Скрыть пароль',
    copy: 'Скопировать пароль',
    copied: 'Скопировано',
    strength: { weak: 'Слабый пароль', medium: 'Средний пароль', strong: 'Надёжный пароль' },
    submitSignIn: 'Войти',
    submitSignUp: 'Зарегистрироваться',
    busy: 'Подождите…',
    errorLabel: 'Ошибка',
    errEmail: 'Введите корректный email.',
    errPassword: 'Пароль должен быть не короче 8 символов.',
    errPasswordEmpty: 'Введите пароль.',
    errPasswordMatch: 'Пароли не совпадают.',
    errWrong: 'Неверный email или пароль.',
    errUnconfirmed: 'Email ещё не подтверждён. Проверьте почту — ссылка уже отправлена.',
    errRate: 'Слишком много попыток. Подождите минуту и попробуйте снова.',
    errCommon: 'Не получилось. Попробуйте ещё раз.',
    errGoogle: 'Не удалось войти через Google. Попробуйте ещё раз.',
    sentTitle: 'Проверьте почту',
    sentText: (email: string) =>
      'Мы отправили ссылку для подтверждения на ' + email + '. Перейдите по ней — и кабинет откроется.',
    sentSpam: 'Письма нет? Проверьте папку «Спам» или отправьте ещё раз.',
    resend: 'Отправить ещё раз',
    resendIn: (n: number) => 'Отправить ещё раз через ' + n + ' с',
    resendDone: 'Письмо отправлено ещё раз.',
    changeEmail: 'Изменить email',
    divider: 'или',
    telegram: 'Авторизоваться через Telegram',
    telegramWaiting: 'Подтвердите вход в Telegram',
    telegramWaitingText:
      'Откройте бота ST96 и нажмите «Start». Пароль не нужен — вход выполнится автоматически.',
    telegramOpen: 'Открыть Telegram ещё раз',
    telegramCancel: 'Отмена',
    telegramExpired: 'Ссылка истекла. Нажмите «Авторизоваться через Telegram» ещё раз.',
    telegramTaken:
      'Этот Telegram уже привязан к другому аккаунту. Войдите по email или Google и привяжите Telegram в личном кабинете.',
    google: 'Авторизоваться через Google',
    legalPrefix: 'Продолжая, вы принимаете',
    offer: 'оферту',
    and: 'и',
    privacy: 'политику обработки персональных данных',
    notConfigured: 'Вход временно недоступен: не заданы настройки подключения для этого окружения.',
    existingSession: 'Вы уже вошли — открываем личный кабинет…',
    noAccount: 'Нет аккаунта?',
    hasAccount: 'Уже есть аккаунт?',
    switchSignUp: 'Зарегистрироваться',
    switchSignIn: 'Войти',
    forgotLink: 'Забыли пароль?',
    forgotLead: 'Укажите email, указанный при регистрации, — отправим ссылку для нового пароля.',
    forgotSubmit: 'Отправить ссылку',
    forgotBack: 'Вернуться ко входу',
    forgotSentTitle: 'Проверьте почту',
    forgotSentText: (email: string) =>
      'Мы отправили ссылку для восстановления пароля на ' + email + '. Перейдите по ней и задайте новый пароль.',
    resetLead: 'Задайте новый пароль для входа в кабинет.',
    resetSubmit: 'Сохранить новый пароль',
    errNoUser: 'Пользователь с таким email не найден.',
    errResetExpired: 'Ссылка недействительна или устарела. Запросите восстановление ещё раз.',
  },
  en: {
    seoTitle: 'Sign in to your cabinet — ST96',
    seoDescription: 'Sign in or create an ST96 client cabinet account: email and password, Telegram or Google.',
    kicker: 'Client cabinet',
    title: 'One account for packages, tasks and documents',
    lead: 'Your support package, credits left, tasks, projects, requests and closing documents — all in one place.',
    bullets: [
      'Package and credits for every project',
      'Task and charge history',
      'Invoices, acts and receipts at hand',
    ],
    signInTab: 'Sign in',
    signUpTab: 'Create account',
    signInLead: 'Sign in to open your cabinet.',
    signUpLead: 'Create an account — it takes a minute.',
    email: 'Email',
    emailHint: 'Your email is your login',
    password: 'Password',
    passwordConfirm: 'Repeat password',
    show: 'Show password',
    hide: 'Hide password',
    copy: 'Copy password',
    copied: 'Copied',
    strength: { weak: 'Weak password', medium: 'Medium password', strong: 'Strong password' },
    submitSignIn: 'Sign in',
    submitSignUp: 'Create account',
    busy: 'Please wait…',
    errorLabel: 'Error',
    errEmail: 'Enter a valid email.',
    errPassword: 'Password must be at least 8 characters.',
    errPasswordEmpty: 'Enter your password.',
    errPasswordMatch: 'Passwords do not match.',
    errWrong: 'Wrong email or password.',
    errUnconfirmed: 'Email is not confirmed yet. Check your inbox — the link has been sent.',
    errRate: 'Too many attempts. Wait a minute and try again.',
    errCommon: 'Something went wrong. Try again.',
    errGoogle: 'Could not sign in with Google. Please try again.',
    sentTitle: 'Check your inbox',
    sentText: (email: string) =>
      'We sent a confirmation link to ' + email + '. Follow it and your cabinet will open.',
    sentSpam: 'No email? Check the Spam folder or send it again.',
    resend: 'Send again',
    resendIn: (n: number) => 'Send again in ' + n + ' s',
    resendDone: 'The email has been sent again.',
    changeEmail: 'Change email',
    divider: 'or',
    telegram: 'Continue with Telegram',
    telegramWaiting: 'Confirm sign-in in Telegram',
    telegramWaitingText: 'Open the ST96 bot and tap Start. No password needed — you will be signed in automatically.',
    telegramOpen: 'Open Telegram again',
    telegramCancel: 'Cancel',
    telegramExpired: 'The link has expired. Tap "Continue with Telegram" again.',
    telegramTaken:
      'This Telegram is already linked to another account. Sign in with email or Google and link Telegram in the cabinet.',
    google: 'Continue with Google',
    legalPrefix: 'By continuing you accept the',
    offer: 'offer',
    and: 'and',
    privacy: 'personal data policy',
    notConfigured: 'Sign-in is temporarily unavailable: connection settings are missing for this environment.',
    existingSession: 'You are already signed in — opening your cabinet…',
    noAccount: 'No account?',
    hasAccount: 'Already have an account?',
    switchSignUp: 'Create account',
    switchSignIn: 'Sign in',
    forgotLink: 'Forgot password?',
    forgotLead: 'Enter the email you registered with — we will send a link to set a new password.',
    forgotSubmit: 'Send reset link',
    forgotBack: 'Back to sign in',
    forgotSentTitle: 'Check your inbox',
    forgotSentText: (email: string) =>
      'We sent a password reset link to ' + email + '. Follow it to set a new password.',
    resetLead: 'Set a new password to sign in to your cabinet.',
    resetSubmit: 'Save new password',
    errNoUser: 'No user with this email was found.',
    errResetExpired: 'The link is invalid or expired. Request a new reset link.',
  },
} as const

type Strength = 0 | 1 | 2 | 3 | 4

function passwordScore(value: string): Strength {
  let score = 0
  if (value.length >= 8) score++
  if (value.length >= 12) score++
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score++
  return Math.min(4, score) as Strength
}

function mapAuthError(message: string, lang: Lang): string {
  const t = T[lang]
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return t.errWrong
  if (m.includes('email not confirmed')) return t.errUnconfirmed
  if (m.includes('rate limit') || m.includes('too many')) return t.errRate
  if (m.includes('password') && (m.includes('least') || m.includes('short'))) return t.errPassword
  if (m.includes('invalid email') || m.includes('email address') && m.includes('invalid')) return t.errEmail
  if (m.includes('no such user') || m.includes('no_such_user')) return t.errNoUser
  if (m.includes('reset link expired') || m.includes('reset_expired')) return t.errResetExpired
  return t.errCommon
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.07.72-2.45 1.14-4.07 1.14-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54V6.64H1.29a11.99 11.99 0 0 0 0 10.72l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A11.99 11.99 0 0 0 1.29 6.64l3.98 3.09C6.22 6.88 8.87 4.75 12 4.75Z" />
    </svg>
  )
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="block h-5 w-5 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#229ED9" />
      <path
        fill="#fff"
        d="M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.023c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.478-1.634z"
      />
    </svg>
  )
}

export default function Auth({ lang }: { lang?: Lang }) {
  const detected = useLang()
  const l: Lang = lang ?? detected
  const t = T[l]
  const navigate = useNavigate()
  const [search] = useSearchParams()
  useSeo({ title: t.seoTitle, description: t.seoDescription, path: '/auth' })

  const rawNext = search.get('next') || ''
  const next = useMemo(() => {
    if (rawNext.startsWith('/') && !rawNext.startsWith('//')) return rawNext
    return localePath(l, '/cabinet')
  }, [rawNext, l])
  const errorFromQuery = search.get('error') === 'google' ? t.errGoogle : null

  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<{ email?: string; password?: string; password2?: string }>({})
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const [resendNote, setResendNote] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [tg, setTg] = useState<{ token: string; link: string } | null>(null)
  const [tgBusy, setTgBusy] = useState(false)
  const [tgError, setTgError] = useState<string | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [hasSession, setHasSession] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [forgotSent, setForgotSent] = useState<string | null>(null)
  const resetMode = search.get('mode') === 'reset'
  const [resetTokens, setResetTokens] = useState<{ access_token: string; refresh_token: string } | null>(null)
  const copyTimer = useRef<number | null>(null)

  const score = passwordScore(password)
  const strengthLabel = score <= 1 ? t.strength.weak : score === 2 ? t.strength.medium : t.strength.strong
  const strengthColor = score <= 1 ? 'bg-pink' : score === 2 ? 'bg-orange' : 'bg-acid'

  // Ссылка восстановления пароля приходит как /auth?mode=reset#access_token=…&refresh_token=….
  useEffect(() => {
    if (!resetMode) return
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const access_token = params.get('access_token') || ''
    const refresh_token = params.get('refresh_token') || ''
    if (access_token) setResetTokens({ access_token, refresh_token })
  }, [resetMode])

  // Возврат после неудачного входа через Google: /auth?error=google.
  useEffect(() => {
    if (search.get('error') !== 'google') return
    const params = new URLSearchParams(search.toString())
    params.delete('error')
    const q = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (q ? '?' + q : ''))
  }, [search])

  // Возврат в кабинет после внешнего входа: ?add=… из /support сохраняем, чтобы не потерять корзину.
  useEffect(() => {
    if (!rawNext) return
    const q = rawNext.indexOf('?')
    if (q >= 0) {
      try {
        sessionStorage.setItem('st96-auth-query', rawNext.slice(q))
      } catch {
        /* приватный режим */
      }
    }
  }, [rawNext])

  useEffect(() => {
    let alive = true
    getSession().then((u) => {
      if (!alive) return
      setSessionReady(true)
      if (u) {
        setHasSession(true)
        navigate(next, { replace: true })
      }
    })
    return () => {
      alive = false
    }
  }, [navigate, next])

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = window.setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [resendIn])

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    }
  }, [])

  // Опрос статуса Telegram-входа: бот подтвердил токен → получаем magic-link hashed token → сессия.
  useEffect(() => {
    if (!tg) return
    let cancelled = false
    let inFlight = false
    let attempts = 0
    const tick = async () => {
      // Первый тик и интервал не должны идти параллельно: иначе два запроса гонятся за один токен.
      if (cancelled || inFlight) return
      inFlight = true
      try {
        attempts++
        if (attempts > 300) {
          setTg(null)
          setTgError(t.telegramExpired)
          return
        }
        const res = await fetch('/api/cabinet?action=telegram_login_status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: tg.token }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          status?: string
          token_hash?: string
          error?: { code?: string }
        }
        if (cancelled) return
        if (data.status === 'confirmed' && data.token_hash) {
          const { error: tgErr } = await telegram(data.token_hash)
          if (cancelled) return
          if (tgErr) {
            setTg(null)
            setTgError(mapAuthError(tgErr, l))
            return
          }
          navigate(next, { replace: true })
          return
        }
        if (data.status === 'expired' || data.status === 'not_found' || data.error) {
          const code = data.error?.code
          setTg(null)
          setTgError(
            code === 'telegram_mismatch' || code === 'telegram_taken'
              ? t.telegramTaken
              : data.status === 'not_found'
                ? t.errCommon
                : t.telegramExpired,
          )
        }
      } catch {
        /* сеть моргнула — попробуем на следующем тике */
      } finally {
        inFlight = false
      }
    }
    const timer = window.setInterval(() => void tick(), 2000)
    void tick()
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [tg, l, next, navigate, t])

  const resetMessages = () => {
    setError(null)
    setFieldError({})
    setResendNote(null)
  }

  const validate = (): boolean => {
    const nextErrors: typeof fieldError = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) nextErrors.email = t.errEmail
    if (tab === 'signup') {
      if (password.length < 8) nextErrors.password = t.errPassword
      if (password2 !== password) nextErrors.password2 = t.errPasswordMatch
    } else if (!password) {
      nextErrors.password = t.errPasswordEmpty
    }
    setFieldError(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    resetMessages()
    if (!validate()) return
    setBusy(true)
    try {
      if (tab === 'signin') {
        const r = await signIn(email.trim(), password)
        if (r.error) {
          setError(mapAuthError(r.error, l))
          if (/email not confirmed/i.test(r.error)) setSentTo(email.trim())
          return
        }
        navigate(next, { replace: true })
        return
      }
      const r = await signUp(email.trim(), password, localePath(l, '/succes'))
      if (r.error) {
        setError(mapAuthError(r.error, l))
        return
      }
      if (!r.needsConfirmation) {
        navigate(next, { replace: true })
        return
      }
      setSentTo(email.trim())
      setResendIn(45)
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (!sentTo || resendIn > 0) return
    resetMessages()
    setResendIn(45)
    const r = await resendEmail(sentTo, localePath(l, '/succes'))
    if (r.error) {
      setError(mapAuthError(r.error, l))
      setResendIn(0)
      return
    }
    setResendNote(t.resendDone)
  }

  const copyPassword = async () => {
    if (!password) return
    try {
      await navigator.clipboard.writeText(password)
      setCopied(true)
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setShowPassword(true)
    }
  }

  const startTelegram = async () => {
    if (tgBusy) return
    resetMessages()
    setTgError(null)
    setTgBusy(true)
    // Открываем вкладку синхронно в обработчике клика, иначе браузер заблокирует popup после await.
    let popup: Window | null = null
    try {
      popup = window.open('about:blank', '_blank')
      if (popup) popup.opener = null
    } catch {
      popup = null
    }
    try {
      const res = await fetch('/api/cabinet?action=telegram_login_start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: l }),
      })
      const data = (await res.json().catch(() => ({}))) as { login_token?: string; deep_link?: string }
      if (!res.ok || !data.login_token || !data.deep_link) {
        popup?.close()
        setTgError(t.errCommon)
        return
      }
      setTg({ token: data.login_token, link: data.deep_link })
      if (popup) popup.location.href = data.deep_link
      else window.open(data.deep_link, '_blank', 'noopener,noreferrer')
    } catch {
      popup?.close()
      setTgError(t.errCommon)
    } finally {
      setTgBusy(false)
    }
  }

  const signInGoogle = () => {
    if (busy) return
    resetMessages()
    google(localePath(l, '/succes'))
  }

  const switchTab = (value: 'signin' | 'signup') => {
    resetMessages()
    setTab(value)
    setPassword('')
    setPassword2('')
    setShowPassword(false)
    setCopied(false)
    setSentTo(null)
    setTg(null)
  }

  const backToSignin = () => {
    resetMessages()
    setForgot(false)
    setForgotSent(null)
    setPassword('')
    setPassword2('')
    setShowPassword(false)
  }

  const submitForgot = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    resetMessages()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setFieldError({ email: t.errEmail })
      return
    }
    setBusy(true)
    try {
      const r = await resetPassword(email.trim(), localePath(l, '/auth') + '?mode=reset')
      if (r.error) {
        setError(mapAuthError(r.error, l))
        return
      }
      setForgotSent(email.trim())
    } finally {
      setBusy(false)
    }
  }

  const submitReset = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !resetTokens) return
    resetMessages()
    const errs: typeof fieldError = {}
    if (password.length < 8) errs.password = t.errPassword
    if (password2 !== password) errs.password2 = t.errPasswordMatch
    setFieldError(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const r = await resetPasswordConfirm(resetTokens.access_token, resetTokens.refresh_token, password)
      if (r.error) {
        setError(mapAuthError(r.error, l))
        return
      }
      navigate(next, { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const strengthBars = [0, 1, 2, 3].map((i) => (
    <span
      key={i}
      className={'h-1 flex-1 rounded-full ' + (i < score ? strengthColor : 'bg-ink-line')}
      aria-hidden="true"
    />
  ))

  return (
    <main className="relative isolate overflow-hidden pt-28 pb-16 sm:pt-36">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute -top-40 left-1/2 h-[560px] w-[560px] -translate-x-1/2 rounded-full bg-acid/10 blur-[130px]" />
        <div className="absolute top-1/3 -right-24 h-[420px] w-[420px] rounded-full bg-violet/10 blur-[120px]" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(to right, var(--color-paper) 1px, transparent 1px), linear-gradient(to bottom, var(--color-paper) 1px, transparent 1px)',
            backgroundSize: '72px 72px',
          }}
        />
      </div>

      <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:gap-16">
        <section className="max-w-xl lg:pt-6">
          <span className="mb-4 inline-flex items-center gap-2 font-display text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-acid" />
            {t.kicker}
          </span>
          <h1 className="text-balance font-display text-3xl leading-[1.1] font-semibold sm:text-4xl md:text-5xl">
            {t.title}
          </h1>
          <p className="mt-5 max-w-lg text-paper-dim">{t.lead}</p>
          <ul className="mt-8 space-y-3">
            {t.bullets.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-paper-dim sm:text-base">
                <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-acid/40 text-acid">
                  <Check className="h-3 w-3" aria-hidden="true" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-8 flex items-start gap-2 text-xs text-paper-dim">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-acid" aria-hidden="true" />
            <span>
              {t.legalPrefix}{' '}
              <Link className="text-paper underline decoration-ink-line underline-offset-4 hover:text-acid" to={localePath(l, '/offer')}>
                {t.offer}
              </Link>{' '}
              {t.and}{' '}
              <Link className="text-paper underline decoration-ink-line underline-offset-4 hover:text-acid" to={localePath(l, '/privacy')}>
                {t.privacy}
              </Link>
              .
            </span>
          </p>
        </section>

        <section
          aria-label={t.kicker}
          className="rounded-2xl border border-ink-line bg-ink-soft/90 p-5 shadow-2xl backdrop-blur-sm sm:p-7"
        >
          {!sessionReady ? (
            <p className="py-16 text-center text-sm text-paper-dim">{t.busy}</p>
          ) : hasSession ? (
            <p className="py-16 text-center text-sm text-paper-dim">{t.existingSession}</p>
          ) : (
            <>
              {(error || errorFromQuery) && (
                <p role="alert" className="mt-4 rounded-xl border border-pink/30 bg-pink/10 px-3 py-2 text-sm text-paper">
                  <span className="font-semibold text-pink">{t.errorLabel}.</span> {error || errorFromQuery}
                </p>
              )}

              {resetTokens ? (
                <form onSubmit={submitReset} noValidate className="pt-5">
                  <p className="text-sm text-paper-dim">{t.resetLead}</p>
                  <div className="mt-5">
                    <label htmlFor="reset-password" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                      {t.password}
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-paper-dim" aria-hidden="true" />
                      <input
                        id="reset-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={!!fieldError.password}
                        className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-10 pr-12 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? t.hide : t.show}
                        className="absolute top-1/2 right-3 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-paper-dim transition-colors hover:text-paper"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {fieldError.password && <p className="mt-1 text-xs text-pink">{fieldError.password}</p>}
                  </div>
                  <div className="mt-4">
                    <label htmlFor="reset-password2" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                      {t.passwordConfirm}
                    </label>
                    <input
                      id="reset-password2"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password2}
                      onChange={(e) => setPassword2(e.target.value)}
                      aria-invalid={!!fieldError.password2}
                      className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-4 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                      placeholder="••••••••"
                    />
                    {fieldError.password2 && <p className="mt-1 text-xs text-pink">{fieldError.password2}</p>}
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-acid px-6 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    {busy ? t.busy : t.resetSubmit}
                  </button>
                </form>
              ) : forgot ? (
                forgotSent ? (
                  <div className="pt-6">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-acid/30 bg-acid/10 text-acid">
                      <MailCheck className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 font-display text-xl font-semibold">{t.forgotSentTitle}</h2>
                    <p className="mt-2 text-sm text-paper-dim">{t.forgotSentText(forgotSent)}</p>
                    <p className="mt-3 text-xs text-paper-dim">{t.sentSpam}</p>
                    <button
                      type="button"
                      onClick={backToSignin}
                      className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-ink-line px-5 text-sm font-semibold text-paper transition-colors hover:border-acid/60"
                    >
                      {t.forgotBack}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={submitForgot} noValidate className="pt-5">
                    <p className="text-sm text-paper-dim">{t.forgotLead}</p>
                    <div className="mt-5">
                      <label htmlFor="forgot-email" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                        {t.email}
                      </label>
                      <div className="relative">
                        <UserRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-paper-dim" aria-hidden="true" />
                        <input
                          id="forgot-email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          aria-invalid={!!fieldError.email}
                          className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-10 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                          placeholder="you@example.com"
                        />
                      </div>
                      {fieldError.email && <p className="mt-1 text-xs text-pink">{fieldError.email}</p>}
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-acid px-6 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                      {busy ? t.busy : t.forgotSubmit}
                    </button>
                    <button
                      type="button"
                      onClick={backToSignin}
                      className="mt-3 w-full text-center text-xs text-paper-dim underline decoration-ink-line underline-offset-4 hover:text-paper"
                    >
                      {t.forgotBack}
                    </button>
                  </form>
                )
              ) : (
              <>
              <div role="tablist" aria-label={t.kicker} className="grid grid-cols-2 gap-1 rounded-full border border-ink-line p-1">
                {([
                  ['signin', t.signInTab],
                  ['signup', t.signUpTab],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={tab === value}
                    onClick={() => switchTab(value)}
                    className={
                      'min-h-10 rounded-full px-2 font-display text-[11px] font-semibold transition-colors min-[380px]:text-xs sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
                      (tab === value ? 'bg-paper text-ink' : 'text-paper-dim hover:text-paper')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>

              {sentTo ? (
                <div className="pt-6">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl border border-acid/30 bg-acid/10 text-acid">
                    <MailCheck className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h2 className="mt-4 font-display text-xl font-semibold">{t.sentTitle}</h2>
                  <p className="mt-2 text-sm text-paper-dim">{t.sentText(sentTo)}</p>
                  <p className="mt-3 text-xs text-paper-dim">{t.sentSpam}</p>
                  {resendNote && <p className="mt-3 text-xs text-acid">{resendNote}</p>}
                  <button
                    type="button"
                    onClick={() => void resend()}
                    disabled={resendIn > 0}
                    className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-ink-line px-5 text-sm font-semibold text-paper transition-colors hover:border-acid/60 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {resendIn > 0 ? t.resendIn(resendIn) : t.resend}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSentTo(null)
                      setResendNote(null)
                      setPassword('')
                    }}
                    className="mt-3 w-full text-center text-xs text-paper-dim underline decoration-ink-line underline-offset-4 hover:text-paper"
                  >
                    {t.changeEmail}
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} noValidate className="pt-5">
                  <p className="text-sm text-paper-dim">{tab === 'signin' ? t.signInLead : t.signUpLead}</p>

                  <div className="mt-5">
                    <label htmlFor="auth-email" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                      {t.email}
                    </label>
                    <div className="relative">
                      <UserRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-paper-dim" aria-hidden="true" />
                      <input
                        id="auth-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        aria-invalid={!!fieldError.email}
                        aria-describedby="auth-email-hint"
                        className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-10 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                        placeholder="you@example.com"
                      />
                    </div>
                    <p id="auth-email-hint" className="mt-1.5 text-xs text-paper-dim">
                      {t.emailHint}
                    </p>
                    {fieldError.email && <p className="mt-1 text-xs text-pink">{fieldError.email}</p>}
                  </div>

                  <div className="mt-4">
                    <label htmlFor="auth-password" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                      {t.password}
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-paper-dim" aria-hidden="true" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={!!fieldError.password}
                        className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-10 pr-24 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                        placeholder="••••••••"
                      />
                      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? t.hide : t.show}
                          title={showPassword ? t.hide : t.show}
                          className="grid h-8 w-8 place-items-center rounded-lg text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                        {tab === 'signup' && (
                          <button
                            type="button"
                            onClick={() => void copyPassword()}
                            aria-label={copied ? t.copied : t.copy}
                            title={copied ? t.copied : t.copy}
                            disabled={!password}
                            className="grid h-8 w-8 place-items-center rounded-lg text-paper-dim transition-colors hover:text-paper disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                          >
                            {copied ? <Check className="h-4 w-4 text-acid" /> : <Copy className="h-4 w-4" />}
                          </button>
                        )}
                      </div>
                    </div>
                    {fieldError.password && <p className="mt-1 text-xs text-pink">{fieldError.password}</p>}

                    {tab === 'signin' && (
                      <div className="mt-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            resetMessages()
                            setForgot(true)
                            setPassword('')
                            setPassword2('')
                          }}
                          className="text-xs text-paper-dim underline decoration-ink-line underline-offset-4 hover:text-acid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                        >
                          {t.forgotLink}
                        </button>
                      </div>
                    )}

                    {tab === 'signup' && (
                      <>
                        <div className="mt-2 flex items-center gap-3">
                          <div className="flex flex-1 gap-1" aria-hidden="true">
                            {strengthBars}
                          </div>
                          <span className="text-xs text-paper-dim">{password ? strengthLabel : ''}</span>
                        </div>
                      </>
                    )}
                  </div>

                  {tab === 'signup' && (
                    <div className="mt-4">
                      <label htmlFor="auth-password2" className="mb-1.5 block text-xs font-semibold tracking-wide text-paper-dim uppercase">
                        {t.passwordConfirm}
                      </label>
                      <input
                        id="auth-password2"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password2}
                        onChange={(e) => setPassword2(e.target.value)}
                        aria-invalid={!!fieldError.password2}
                        className="min-h-12 w-full rounded-xl border border-ink-line bg-ink px-4 text-sm text-paper outline-none transition-colors placeholder:text-paper-dim/60 focus:border-acid/70 focus-visible:ring-2 focus-visible:ring-acid/30"
                        placeholder="••••••••"
                      />
                      {fieldError.password2 && <p className="mt-1 text-xs text-pink">{fieldError.password2}</p>}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-acid px-6 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    {busy ? t.busy : tab === 'signin' ? t.submitSignIn : t.submitSignUp}
                    {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </form>
              )}

              {!sentTo && (
                <div className="mt-6 border-t border-ink-line pt-5">
                  <div className="flex items-center gap-3 text-xs text-paper-dim">
                    <span className="h-px flex-1 bg-ink-line" aria-hidden="true" />
                    <span>{t.divider}</span>
                    <span className="h-px flex-1 bg-ink-line" aria-hidden="true" />
                  </div>

                  {tg ? (
                    <div className="mt-4 rounded-xl border border-ink-line bg-ink p-4">
                      <p className="flex items-center gap-2 font-display text-sm font-semibold">
                        <Loader2 className="h-4 w-4 animate-spin text-acid" aria-hidden="true" />
                        {t.telegramWaiting}
                      </p>
                      <p className="mt-2 text-xs text-paper-dim">{t.telegramWaitingText}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <a
                          href={tg.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center rounded-full border border-ink-line px-3 text-xs font-semibold text-paper transition-colors hover:border-acid/60"
                        >
                          {t.telegramOpen}
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setTg(null)
                            setTgError(null)
                          }}
                          className="inline-flex min-h-9 items-center rounded-full px-3 text-xs text-paper-dim transition-colors hover:text-paper"
                        >
                          {t.telegramCancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startTelegram()}
                      disabled={tgBusy}
                      className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-ink-line bg-ink px-5 text-sm font-semibold text-paper transition-colors hover:border-[#229ED9]/70 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                    >
                      {tgBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <TelegramIcon />}
                      {t.telegram}
                    </button>
                  )}
                  {tgError && <p className="mt-2 text-xs text-pink">{tgError}</p>}

                  <button
                    type="button"
                    onClick={() => void signInGoogle()}
                    disabled={busy}
                    className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-paper px-5 text-sm font-semibold text-ink transition-colors hover:bg-paper/90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
                  >
                    <GoogleIcon />
                    {t.google}
                  </button>
                </div>
              )}
              </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
