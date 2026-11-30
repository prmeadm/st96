import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CircleAlert, CircleCheck, Loader2 } from 'lucide-react'
import { useSeo } from '../hooks/useSeo'
import { localePath, useLang, type Lang } from '../lib/i18n'
import { getSession, setSessionFromUrl } from '../lib/auth'

const T = {
  ru: {
    seoTitle: 'Email подтверждён — ST96',
    seoDescription: 'Email подтверждён. Личный кабинет ST96 открыт.',
    kicker: 'Личный кабинет',
    title: 'Ваш email подтверждён',
    text: 'Регистрация завершена. Теперь можно войти в личный кабинет: пакет, кредиты, задачи и документы уже ждут.',
    cabinet: 'Перейти в личный кабинет',
    home: 'На главную',
    checking: 'Проверяем подтверждение…',
    errorTitle: 'Ссылка не сработала',
    errorText:
      'Ссылка подтверждения устарела или уже была использована. Запросите новую на странице входа или войдите, если email уже подтверждён.',
    again: 'На страницу входа',
  },
  en: {
    seoTitle: 'Email confirmed — ST96',
    seoDescription: 'Email confirmed. Your ST96 client cabinet is ready.',
    kicker: 'Client cabinet',
    title: 'Your email is confirmed',
    text: 'Registration is complete. Sign in to your cabinet: your package, credits, tasks and documents are already there.',
    cabinet: 'Open the cabinet',
    home: 'Home',
    checking: 'Checking confirmation…',
    errorTitle: 'The link did not work',
    errorText:
      'The confirmation link has expired or was already used. Request a new one on the sign-in page, or sign in if the email is already confirmed.',
    again: 'Go to sign in',
  },
} as const

type State = 'checking' | 'ok' | 'error'

function readError(): string | null {
  const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const fromQuery = new URLSearchParams(window.location.search)
  return (
    fromHash.get('error_description') ||
    fromQuery.get('error_description') ||
    fromHash.get('error') ||
    fromQuery.get('error')
  )
}

export default function Succes({ lang }: { lang?: Lang }) {
  const detected = useLang()
  const l: Lang = lang ?? detected
  const t = T[l]
  useSeo({ title: t.seoTitle, description: t.seoDescription, path: '/succes' })
  const [state, setState] = useState<State>('checking')
  const [email, setEmail] = useState<string | null>(null)

  useEffect(() => {
    const explicitError = readError()
    const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const accessToken = fromHash.get('access_token')
    const refreshToken = fromHash.get('refresh_token') || undefined

    const finish = () => {
      // Прячем токены из адресной строки.
      window.history.replaceState({}, '', window.location.pathname)
      setState(explicitError ? 'error' : 'ok')
    }
    if (explicitError) {
      setState('error')
      return
    }
    let alive = true
    // 1) Токены в URL (подтверждение email или Google OAuth) — обмениваем на cookie на сервере.
    if (accessToken) {
      setSessionFromUrl(accessToken, refreshToken).then((r) => {
        if (!alive) return
        if (r.error) {
          setState('error')
          return
        }
        getSession().then((u) => {
          if (!alive) return
          if (u?.email) setEmail(u.email)
          finish()
        })
      })
      return () => {
        alive = false
      }
    }
    // 2) Сессия уже есть (подтверждение в другом браузере / повторный заход).
    getSession().then((u) => {
      if (!alive) return
      if (u) {
        if (u.email) setEmail(u.email)
        finish()
      } else {
        setState('checking')
      }
    })
    const timer = window.setTimeout(() => {
      if (!alive) return
      // Сессию могли не выдать (подтверждение в другом браузере) — но ошибки нет: показываем успех.
      setState((prev) => (prev === 'checking' ? 'ok' : prev))
    }, 2500)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <main className="relative isolate overflow-hidden pt-32 pb-20 sm:pt-40">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute -top-32 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-acid/10 blur-[130px]" />
      </div>
      <div className="mx-auto max-w-xl px-5 text-center sm:px-8">
        <span className="mb-6 inline-flex items-center gap-2 font-display text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-acid" />
          {t.kicker}
        </span>

        {state === 'checking' ? (
          <p className="inline-flex items-center gap-2 text-paper-dim">
            <Loader2 className="h-4 w-4 animate-spin text-acid" aria-hidden="true" />
            {t.checking}
          </p>
        ) : state === 'error' ? (
          <div className="rounded-2xl border border-ink-line bg-ink-soft p-6 text-left sm:p-8">
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-pink/30 bg-pink/10 text-pink">
              <CircleAlert className="h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-balance font-display text-2xl font-semibold sm:text-3xl">{t.errorTitle}</h1>
            <p className="mt-3 text-sm text-paper-dim">{t.errorText}</p>
            <Link
              to={localePath(l, '/auth')}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
            >
              {t.again}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div>
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-acid/40 bg-acid/10 text-acid">
              <CircleCheck className="h-9 w-9" aria-hidden="true" />
            </span>
            <h1 className="mt-6 text-balance font-display text-3xl font-semibold sm:text-5xl">{t.title}</h1>
            {email && <p className="mt-3 font-display text-sm text-paper-dim">{email}</p>}
            <p className="mx-auto mt-4 max-w-md text-paper-dim">{t.text}</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={localePath(l, '/cabinet')}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-acid px-6 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
              >
                {t.cabinet}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={localePath(l, '/')}
                className="inline-flex min-h-12 items-center rounded-full border border-ink-line px-6 text-sm font-semibold text-paper transition-colors hover:border-acid/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
              >
                {t.home}
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
