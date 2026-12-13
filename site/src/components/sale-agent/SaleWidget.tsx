import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLang } from '../../lib/i18n'
import { trackLead } from '../../lib/analytics'
import { isInternal } from '../../lib/internal'
import { readAdIdentifiers, readAttribution } from '../../lib/attribution'
import { POLICY_PATH, POLICY_VERSION } from '../../../../crm/shared/data/privacy'
import { documentsBlock, type DocFacts } from '../../../../crm/shared/cabinet/docText'
import Mascot from './Mascot'

type Msg = { role: 'user' | 'assistant' | 'system'; content: string }
type Act = { type: 'navigate' | 'scroll' | 'highlight' | 'lead'; path?: string; target?: string; name?: string; contact?: string }
type SpeechRec = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechCtor = new () => SpeechRec

const SPEECH = (): SpeechCtor | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

type Strings = {
  name: string
  open: string
  close: string
  greeting: string
  chips: string[]
  placeholder: string
  send: string
  error: string
  hint: string
  online: string
  thinking: string
  speaking: string
  listening: string
  settings: string
  restart: string
  voice: string
  leadOpen: string
  leadTitle: string
  leadHint: string
  leadName: string
  leadContact: string
  leadConsent: string
  leadSend: string
  leadDone: string
  leadErr: string
  leadRequired: string
  back: string
  toneTitle: string
  tones: { key: string; label: string }[]
  voiceOn: string
  voiceOff: string
  actOpen: string
}

const STR: Record<'ru' | 'en', Strings> = {
  ru: {
    name: 'AI-агент ST96',
    open: 'Написать',
    close: 'Закрыть',
    greeting: 'Привет! Я AI-агент студии ST96. Помогу подобрать услугу или продукт — спросите что угодно.',
    chips: ['Что вы делаете?', 'Сколько стоит?', 'Сроки', 'Связаться'],
    placeholder: 'Напишите сообщение…',
    send: 'Отправить',
    error: 'Не удалось получить ответ. Попробуйте ещё раз.',
    hint: 'AI может ошибаться — уточняйте у команды',
    online: 'онлайн',
    thinking: 'думаю',
    speaking: 'печатаю',
    listening: 'слушаю',
    settings: 'Настройки',
    restart: 'Начать заново',
    voice: 'Сказать голосом',
    leadOpen: 'Оставить заявку',
    leadTitle: 'Оставить заявку',
    leadHint: 'Оставьте контакт — менеджер ST96 свяжется с вами.',
    leadName: 'Имя',
    leadContact: 'Телефон или Telegram/email',
    leadConsent: 'Согласен на обработку персональных данных',
    leadSend: 'Отправить заявку',
    leadDone: 'Заявка отправлена — мы свяжемся с вами.',
    leadErr: 'Не удалось отправить. Попробуйте ещё раз.',
    leadRequired: 'Заполните имя и контакт.',
    back: '← Назад к чату',
    toneTitle: 'Тон общения',
    tones: [
      { key: 'friendly', label: 'Дружелюбный' },
      { key: 'expert', label: 'Эксперт' },
      { key: 'concise', label: 'Кратко' },
      { key: 'sales', label: 'Продающий' },
    ],
    voiceOn: 'Озвучивать ответы',
    voiceOff: 'Озвучивание: выкл',
    actOpen: 'Открываю',
  },
  en: {
    name: 'ST96 AI agent',
    open: 'Chat',
    close: 'Close',
    greeting: "Hi! I'm the ST96 AI agent. I'll help you pick a service or product — ask me anything.",
    chips: ['What do you do?', 'Pricing', 'Timelines', 'Contact'],
    placeholder: 'Type a message…',
    send: 'Send',
    error: 'Could not get a reply. Please try again.',
    hint: 'AI can make mistakes — verify with the team',
    online: 'online',
    thinking: 'thinking',
    speaking: 'typing',
    listening: 'listening',
    settings: 'Settings',
    restart: 'Start over',
    voice: 'Speak',
    leadOpen: 'Leave a request',
    leadTitle: 'Leave a request',
    leadHint: 'Leave your contact — an ST96 manager will get back to you.',
    leadName: 'Name',
    leadContact: 'Phone or Telegram/email',
    leadConsent: 'I agree to the processing of personal data',
    leadSend: 'Send request',
    leadDone: 'Request sent — we will contact you.',
    leadErr: 'Could not send. Please try again.',
    leadRequired: 'Please fill in your name and contact.',
    back: '← Back to chat',
    toneTitle: 'Tone',
    tones: [
      { key: 'friendly', label: 'Friendly' },
      { key: 'expert', label: 'Expert' },
      { key: 'concise', label: 'Concise' },
      { key: 'sales', label: 'Sales' },
    ],
    voiceOn: 'Speak replies',
    voiceOff: 'Speaking: off',
    actOpen: 'Opening',
  },
}

const HIDDEN = /^\/(en\/)?(cabinet|auth|succes)/

const CSS = `
.st96-sa-in{animation:st96sa-in .3s cubic-bezier(.2,.8,.2,1) both}
@keyframes st96sa-in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
.st96-sa-pop{animation:st96sa-pop .22s cubic-bezier(.2,.8,.2,1) both}
@keyframes st96sa-pop{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:none}}
.st96-sa-glow{animation:st96sa-glow 3.6s ease-in-out infinite}
@keyframes st96sa-glow{0%,100%{opacity:.30;transform:scale(.94)}50%{opacity:.62;transform:scale(1.02)}}
.st96-sa-dot{animation:st96sa-dot 1.25s ease-in-out infinite}
@keyframes st96sa-dot{0%,100%{opacity:.22;transform:scale(.8)}50%{opacity:1;transform:scale(1)}}
.st96-sa-dot2{animation-delay:.16s}.st96-sa-dot3{animation-delay:.32s}
.st96-sa-caret{animation:st96sa-caret .9s steps(2) infinite}
@keyframes st96sa-caret{0%,100%{opacity:1}50%{opacity:0}}
.st96-sa-hl{animation:st96sa-hl 2.6s ease-out;border-radius:18px}
@keyframes st96sa-hl{0%{box-shadow:0 0 0 0 rgba(216,255,63,0)}18%{box-shadow:0 0 0 6px rgba(216,255,63,.42)}65%{box-shadow:0 0 0 12px rgba(216,255,63,0)}100%{box-shadow:0 0 0 0 rgba(216,255,63,0)}}
.st96-sa-sheet{transition:height .34s cubic-bezier(.2,.8,.2,1)}
.st96-sa-wave{animation:st96sa-wave .9s ease-in-out infinite;transform-origin:bottom}
@keyframes st96sa-wave{0%,100%{transform:scaleY(.4)}50%{transform:scaleY(1.25)}}
/* Чат намеренно светлый в обеих темах сайта: тёмная панель сливалась с тёмным фоном.
   Палитра — тёплый бежевый; acid в этом скоупе тёмно-оливковый, иначе лайм нечитаем на беже. */
.st96-sa-beige{--color-ink:#fdfaf3;--color-ink-soft:#f2e8d5;--color-ink-line:#ddceb2;--color-paper:#2b251c;--color-paper-dim:#6f6350;--color-acid:#5c6b14;color-scheme:light}
/* реплика пользователя — тёплый беж, а не заливка акцентом: тёмно-оливковый блок выбивался из светлой панели */
.st96-sa-ub{background:#e8dcc2;color:var(--color-paper);border:1px solid #dccdab}
.st96-sa-no-sb{scrollbar-width:none;-ms-overflow-style:none}
.st96-sa-gutter{scrollbar-gutter:stable both-edges}
.st96-sa-tap{touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.st96-sa-no-sb::-webkit-scrollbar{display:none}
@media (prefers-reduced-motion:reduce){.st96-sa-in,.st96-sa-pop,.st96-sa-glow,.st96-sa-dot,.st96-sa-caret,.st96-sa-hl,.st96-sa-wave{animation:none!important}.st96-sa-sheet{transition:none}}
`

export default function SaleWidget() {
  const lang = (useLang() === 'en' ? 'en' : 'ru') as 'ru' | 'en'
  const t = STR[lang]
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [chips, setChips] = useState<string[]>(t.chips)
  const [inCabinet, setInCabinet] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [stream, setStream] = useState<{ text: string; shown: number } | null>(null)
  const [settings, setSettings] = useState(false)
  const [tone, setTone] = useState<string>(() => {
    if (typeof window === 'undefined') return 'friendly'
    const v = window.localStorage.getItem('st96-sa-tone')
    return v === 'expert' || v === 'concise' || v === 'sales' ? v : 'friendly'
  })
  const [voiceOn, setVoiceOn] = useState<boolean>(
    () => typeof window !== 'undefined' && window.localStorage.getItem('st96-sa-voice') === '1',
  )
  const [listening, setListening] = useState(false)
  const [view, setView] = useState<'chat' | 'lead'>('chat')
  const [fName, setFName] = useState('')
  const [fContact, setFContact] = useState('')
  const [fConsent, setFConsent] = useState(false)
  const [fBusy, setFBusy] = useState(false)
  const [fSent, setFSent] = useState(false)
  const [fErr, setFErr] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const recRef = useRef<SpeechRec | null>(null)

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [msgs, busy, open, stream])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    setChips(t.chips)
  }, [lang])

  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('st96-sa-tone', tone)
  }, [tone])

  useEffect(() => {
    if (typeof window !== 'undefined') window.localStorage.setItem('st96-sa-voice', voiceOn ? '1' : '0')
  }, [voiceOn])

  useEffect(() => {
    if (!stream) return
    if (stream.shown >= stream.text.length) {
      setStream(null)
      return
    }
    const id = setTimeout(() => {
      setStream((s) => (s ? { ...s, shown: Math.min(s.text.length, s.shown + 2) } : s))
    }, 16)
    return () => clearTimeout(id)
  }, [stream])

  useEffect(
    () => () => {
      recRef.current?.stop()
    },
    [],
  )

  const [narrow, setNarrow] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  )
  const [flash, setFlash] = useState<string | null>(null)
  const flashRef = useRef<number | null>(null)
  const accountRef = useRef<string>('')
  const docsRef = useRef<DocFacts[]>([])

  // Один раз за сессию подтягиваем кабинет: сводку и документы (только для авторизованных).
  useEffect(() => {
    if (!open || accountRef.current) return
    let alive = true
    const load = async (action: string) => {
      try {
        const res = await fetch('/api/sale-agent?action=' + action)
        return (await res.json().catch(() => ({}))) as Record<string, unknown>
      } catch {
        return {}
      }
    }
    void (async () => {
      const [ctx, docs] = await Promise.all([load('context'), load('documents')])
      if (!alive) return
      if (ctx.authorized && typeof ctx.text === 'string') {
        accountRef.current = ctx.text.slice(0, 700)
        setInCabinet(true)
      }
      if (docs.authorized && Array.isArray(docs.docs)) {
        docsRef.current = (docs.docs as (DocFacts & { text?: string })[])
          .filter((d) => !!d && typeof d.text === 'string')
          .slice(0, 40)
      }
    })()
    return () => {
      alive = false
    }
  }, [open])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 639px)')
    const onChange = () => setNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(
    () => () => {
      if (flashRef.current) window.clearTimeout(flashRef.current)
    },
    [],
  )

  if (HIDDEN.test(pathname)) return null

  const speaking = !!stream
  const status = listening ? t.listening : busy ? t.thinking : speaking ? t.speaking : t.online
  const mood = speaking ? 'speaking' : busy ? 'typing' : listening ? 'agree' : 'idle'

  function note(text: string) {
    setMsgs((m) => (m.length && m[m.length - 1].role === 'system' && m[m.length - 1].content === text ? m : [...m, { role: 'system', content: text }]))
  }

  function runActions(list: Act[]) {
    // если агент сначала ведёт на другую страницу — якорные действия ждём её отрисовки
    const navDelay = list.some((x) => x && x.type === 'navigate') ? 900 : 250
    for (const a of list.slice(0, 3)) {
      if (!a || typeof a !== 'object') continue
      if (a.type === 'navigate' && typeof a.path === 'string' && a.path !== pathname) {
        note(t.actOpen + ' ' + a.path)
        navigate(a.path)
        // агент ведёт пользователя по сайту — сворачиваемся, чтобы было видно страницу
        showFlash(t.actOpen + ' ' + navLabel(a.path))
        setOpen(false)
      } else if ((a.type === 'scroll' || a.type === 'highlight') && typeof a.target === 'string') {
        const target = a.target
        const mode = a.type
        note(t.actOpen + ' ' + target)
        // ждём, пока блок появится: после перехода страница может дорисовываться
        whenAnchor(target, navDelay, (el) => {
          const top = el.getBoundingClientRect().top + window.scrollY - (mode === 'highlight' ? 84 : 96)
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
          if (mode !== 'highlight') return
          el.classList.add('st96-sa-hl')
          window.setTimeout(() => el.classList.remove('st96-sa-hl'), 2600)
        })
      } else if (a.type === 'lead') {
        if (typeof a.name === 'string' && a.name) setFName(a.name.slice(0, 120))
        if (typeof a.contact === 'string' && a.contact) setFContact(a.contact.slice(0, 200))
        setView('lead')
      }
    }
  }

  function whenAnchor(target: string, delay: number, run: (el: Element) => void) {
    const started = Date.now()
    const tick = () => {
      let el: Element | null = null
      try {
        el = document.querySelector(target)
      } catch {
        el = null
      }
      if (el) {
        run(el)
        return
      }
      if (Date.now() - started < 3200) window.setTimeout(tick, 150)
    }
    window.setTimeout(tick, delay)
  }

  function speak(text: string) {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = lang === 'ru' ? 'ru-RU' : 'en-US'
      u.rate = 1.03
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(u)
    } catch {
      /* ignore */
    }
  }

  // Быстрый путь — Rust-ядро напрямую (один хоп вместо двух). Если edge-обёртка
  // не успевает, пробуем следующий эндпоинт: диалог не должен молчать.
  async function askAgent(body: { messages: Msg[]; page: string; lang: string; tone: string; account?: string }) {
    type CoreAnswer = { reply?: string; chips?: string[]; actions?: Act[]; error?: { code?: string; message?: string } }
    const urls = ['/api/agent-core', '/api/sale-agent?action=chat']
    const failed: CoreAnswer[] = []
    for (const url of urls) {
      const ctrl = new AbortController()
      const timer = window.setTimeout(() => ctrl.abort(), 24000)
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        })
        const data = (await res.json().catch(() => ({}))) as CoreAnswer
        if (res.ok && typeof data.reply === 'string' && data.reply) return data
        failed.push(data)
      } catch {
        /* пробуем следующий эндпоинт */
      } finally {
        window.clearTimeout(timer)
      }
    }
    return failed.find((x) => x.error) ?? ({} as CoreAnswer)
  }

  async function send(raw: string) {
    const text = raw.trim()
    if (!text || busy) return
    setErr(null)
    setInput('')
    setSettings(false)
    const next: Msg[] = [...msgs.filter((m) => m.role !== 'system'), { role: 'user', content: text }]
    setMsgs(next)
    setBusy(true)
    setSlow(false)
    const slowTimer = window.setTimeout(() => setSlow(true), 6000)
    try {
      const docsCtx = documentsBlock(text, docsRef.current, { k: 2, maxChars: 1200 })
      const account = [accountRef.current, docsCtx].filter(Boolean).join('\n\n')
      const data = await askAgent({ messages: next, page: pathname, lang, tone, account: account || undefined })
      if (!data.reply) {
        setErr(data.error?.message || t.error)
      } else {
        setMsgs((m) => [...m, { role: 'assistant', content: data.reply as string }])
        setStream({ text: data.reply as string, shown: 0 })
        if (Array.isArray(data.chips) && data.chips.length) setChips(data.chips.filter((c) => c !== t.leadOpen).slice(0, 4))
        runActions(Array.isArray(data.actions) ? data.actions : [])
        speak(data.reply as string)
      }
    } catch {
      setErr(t.error)
    } finally {
      window.clearTimeout(slowTimer)
      setSlow(false)
      setBusy(false)
    }
  }

  async function submitLead() {
    if (!fName.trim() || !fContact.trim()) {
      setFErr(t.leadRequired)
      return
    }
    if (!fConsent) {
      setFErr(t.leadConsent)
      return
    }
    setFBusy(true)
    setFErr(null)
    const eventId = crypto.randomUUID()
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fName.trim().slice(0, 120),
          contact: fContact.trim().slice(0, 200),
          message: 'Заявка из виджета Sale AI-агента',
          interest: 'Sale AI-agent (виджет на сайте)',
          consent: true,
          policyVersion: POLICY_VERSION,
          lang,
          attribution: readAttribution(),
          eventId,
          ads: readAdIdentifiers(),
          pageUrl: location.href,
          internal: isInternal(),
        }),
      })
      if (!res.ok) throw new Error('bad')
      await trackLead(eventId, lang).catch(() => undefined)
      setFSent(true)
    } catch {
      setFErr(t.leadErr)
    } finally {
      setFBusy(false)
    }
  }

  function toggleMic() {
    const Ctor = SPEECH()
    if (!Ctor) return
    if (listening) {
      recRef.current?.stop()
      setListening(false)
      return
    }
    const rec = new Ctor()
    rec.lang = lang === 'ru' ? 'ru-RU' : 'en-US'
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript
      if (text) setInput(text)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    setListening(true)
    rec.start()
  }

  function restart() {
    setMsgs([])
    setStream(null)
    setErr(null)
    setChips(t.chips)
    setSettings(false)
    setView('chat')
  }

  const field =
    "w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-[16px] text-paper outline-none placeholder:text-paper-dim focus:border-acid/60 sm:text-sm"
  const iconBtn =
    "st96-sa-tap relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink-line bg-ink/70 text-paper-dim transition hover:border-acid/60 hover:text-paper after:absolute after:-inset-1.5 after:content-['']"
  const chip = "shrink-0 rounded-full border px-2.5 py-1 text-[11px] transition disabled:opacity-40"
  const chipOn = "border-acid bg-acid text-ink"
  const chipOff = "border-ink-line text-paper-dim hover:border-acid/60 hover:text-paper"
  const expanded = view === "lead"
  const NAV_LABELS: Record<"ru" | "en", Record<string, string>> = {
    ru: {
      "/": "главную",
      "/support": "тарифы и поддержку",
      "/producing": "продюсирование",
      "/promotion": "коммерческий промоушн",
      "/production": "продакшн",
      "/ai": "AI-разработку",
      "/cabinet": "кабинет",
      "/cabinet#cabinet-overview": "обзор кабинета",
      "/cabinet#cabinet-tasks": "раздел «Задачи»",
      "/cabinet#cabinet-projects": "раздел «Проекты»",
      "/cabinet#cabinet-orders": "раздел «Заявки»",
      "/cabinet#cabinet-documents": "раздел «Документы»",
      "/cabinet#cabinet-profile": "профиль",
      "/offer": "оферту",
      "/privacy": "политику",
      "/auth": "вход",
    },
    en: {
      "/": "the home page",
      "/support": "pricing and support",
      "/producing": "production",
      "/promotion": "promotion",
      "/production": "production",
      "/ai": "AI development",
      "/cabinet": "the dashboard",
      "/cabinet#cabinet-overview": "your dashboard overview",
      "/cabinet#cabinet-tasks": "the Tasks section",
      "/cabinet#cabinet-projects": "the Projects section",
      "/cabinet#cabinet-orders": "the Requests section",
      "/cabinet#cabinet-documents": "the Documents section",
      "/cabinet#cabinet-profile": "your profile",
      "/offer": "the offer",
      "/privacy": "the policy",
      "/auth": "sign in",
    },
  }
  // /en/cabinet#cabinet-documents и /cabinet#cabinet-documents должны читаться одинаково
  const navLabel = (p: string) => {
    const key = p.replace(/^\/en(?=\/|$)/, '') || '/'
    return NAV_LABELS[lang][p] || NAV_LABELS[lang][key] || p
  }

  function showFlash(text: string) {
    setFlash(text)
    if (flashRef.current) window.clearTimeout(flashRef.current)
    flashRef.current = window.setTimeout(() => setFlash(null), 7000)
  }

  function header(compact: boolean) {
    return (
      <div
        className={
          "relative flex shrink-0 items-center gap-2 border-b border-ink-line bg-ink " +
          (compact ? "px-2.5 py-1.5" : "px-4 py-3")
        }
      >
        <span className="relative grid shrink-0 place-items-center">
          <span className="pointer-events-none absolute inset-0 rounded-full bg-acid/20 glow-soft" />
          <Mascot
            size={compact ? 64 : 96}
            mood={mood}
            className={compact ? "relative block h-8 w-8" : "relative block h-14 w-14"}
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="st96-sa-dot h-1.5 w-1.5 rounded-full bg-acid" />
            <span className="truncate font-display text-[13px] font-semibold text-paper">{t.name}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-[10px] text-paper-dim">
            <span>{status}</span>
            {(busy || speaking) && (
              <span className="flex items-center gap-0.5">
                <span className="st96-sa-dot h-0.5 w-0.5 rounded-full bg-acid" />
                <span className="st96-sa-dot st96-sa-dot2 h-0.5 w-0.5 rounded-full bg-acid" />
                <span className="st96-sa-dot st96-sa-dot3 h-0.5 w-0.5 rounded-full bg-acid" />
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSettings((v) => !v)}
          aria-label={t.settings}
          aria-pressed={settings}
          className={iconBtn + (settings ? " border-acid bg-acid/10 text-acid" : "")}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="8" cy="8" r="2.1" />
            <path d="M8 2.2v1.5M8 12.3v1.5M2.2 8h1.5M12.3 8h1.5M3.9 3.9l1.1 1.1M11 11l1.1 1.1M12.1 3.9L11 5M5 11l-1.1 1.1" />
          </svg>
        </button>
        <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className={iconBtn}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    )
  }

  function settingsPanel() {
    return (
      <motion.div
        key="settings"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18 }}
        className="st96-sa-no-sb min-h-0 flex-1 overflow-y-auto px-2.5 py-2"
      >
        <div className="text-[10px] tracking-wide text-paper-dim uppercase">{t.toneTitle}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {t.tones.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setTone(o.key)}
              className={chip + " " + (tone === o.key ? chipOn : chipOff)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1">
          <button type="button" onClick={() => setVoiceOn((v) => !v)} className="rounded-xl border border-ink-line px-2 py-1.5 text-left text-[11px] text-paper transition hover:border-acid/60">
            {voiceOn ? t.voiceOn : t.voiceOff}
          </button>
          <button type="button" onClick={restart} className="rounded-xl border border-ink-line px-2 py-1.5 text-left text-[11px] text-paper transition hover:border-acid/60">
            {t.restart}
          </button>
          <button type="button" onClick={() => { setSettings(false); setView("lead") }} className="rounded-xl border border-acid/50 px-2 py-1.5 text-left text-[11px] font-semibold text-acid transition hover:bg-acid hover:text-ink">
            {t.leadOpen}
          </button>
          <a href={POLICY_PATH} target="_blank" rel="noreferrer" className="rounded-xl border border-ink-line px-2 py-1.5 text-left text-[11px] text-paper-dim transition hover:border-acid/60">
            {POLICY_PATH}
          </a>
        </div>
      </motion.div>
    )
  }

  function leadPanel() {
    return (
      <motion.div
        key="lead"
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -20 }}
        transition={{ duration: 0.2 }}
        className="st96-sa-no-sb min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-2"
      >
        <div className="font-display text-sm font-semibold text-paper">{t.leadTitle}</div>
        <div className="mt-0.5 text-[11px] text-paper-dim">{t.leadHint}</div>
        {fSent ? (
          <div className="mt-3 rounded-xl border border-acid/40 bg-acid/10 px-3 py-2 text-sm text-acid">{t.leadDone}</div>
        ) : (
          <form onSubmit={(ev) => { ev.preventDefault(); void submitLead() }} className="mt-2 space-y-1.5">
            <input value={fName} onChange={(e) => setFName(e.target.value)} placeholder={t.leadName} aria-label={t.leadName} maxLength={120} required className={field} />
            <input value={fContact} onChange={(e) => setFContact(e.target.value)} placeholder={t.leadContact} aria-label={t.leadContact} maxLength={200} required className={field} />
            <label className="flex items-start gap-2 text-[11px] leading-tight text-paper-dim">
              <input type="checkbox" checked={fConsent} onChange={(e) => setFConsent(e.target.checked)} required className="mt-0.5 accent-acid" />
              <span>
                {t.leadConsent}{" "}
                <a href={POLICY_PATH} target="_blank" rel="noreferrer" className="underline hover:text-paper">{POLICY_PATH}</a>
              </span>
            </label>
            {fErr && <div className="text-xs text-red-700">{fErr}</div>}
            <button type="submit" disabled={fBusy} className="w-full rounded-full bg-acid px-3 py-2 text-sm font-semibold text-ink transition disabled:opacity-40">
              {t.leadSend}
            </button>
          </form>
        )}
        <button type="button" onClick={() => { setView("chat"); setFErr(null) }} className="mt-2 text-[11px] text-paper-dim underline hover:text-paper">
          {t.back}
        </button>
      </motion.div>
    )
  }

  function messages(compact: boolean) {
    return (
      <div
        ref={listRef}
        className={"st96-sa-no-sb st96-sa-gutter min-h-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto " + (compact ? "px-2.5 py-1.5" : "p-3")}
      >
        <div className="st96-sa-in mr-auto max-w-[92%] rounded-2xl rounded-bl-md border border-ink-line bg-ink px-2.5 py-1.5 text-[13px] leading-snug text-paper [overflow-wrap:anywhere]">
          {t.greeting}
        </div>
        {msgs.map((m, i) => {
          const live = !!stream && i === msgs.length - 1 && m.role === "assistant"
          const body = live && stream ? m.content.slice(0, stream.shown) : m.content
          if (m.role === "system") {
            return (
              <div key={i} className="st96-sa-in mr-auto text-[11px] break-words text-acid [overflow-wrap:anywhere]">
                → {m.content}
              </div>
            )
          }
          return m.role === "user" ? (
            <div key={i} className="st96-sa-in st96-sa-ub ml-auto max-w-[88%] rounded-2xl rounded-br-md px-2.5 py-1.5 text-[13px] leading-snug break-words [overflow-wrap:anywhere]">
              {m.content}
            </div>
          ) : (
            <div key={i} className="st96-sa-in mr-auto max-w-[92%] rounded-2xl rounded-bl-md border border-ink-line bg-ink px-2.5 py-1.5 text-[13px] leading-snug break-words whitespace-pre-wrap text-paper [overflow-wrap:anywhere]">
              {body}
              {live && <span className="st96-sa-caret ml-0.5 inline-block h-3 w-[5px] translate-y-0.5 bg-acid" />}
            </div>
          )
        })}
        {busy && !stream && (
          <div className="st96-sa-in mr-auto flex items-center gap-2 rounded-2xl rounded-bl-md border border-ink-line bg-ink px-2.5 py-1.5 text-[13px] text-paper-dim">
            <span className="st96-sa-dot h-1.5 w-1.5 rounded-full bg-acid" />
            <span className="st96-sa-dot st96-sa-dot2 h-1.5 w-1.5 rounded-full bg-acid" />
            <span className="st96-sa-dot st96-sa-dot3 h-1.5 w-1.5 rounded-full bg-acid" />
            <span className="ml-1 text-[11px]">{slow ? (lang === "ru" ? "собираю ответ, ещё пара секунд" : "still writing, a few more seconds") : t.thinking + "…"}</span>
          </div>
        )}
        {err && <div className="st96-sa-in mr-auto max-w-[92%] rounded-2xl border border-red-600/30 bg-red-600/10 px-2.5 py-1.5 text-[11px] text-red-700">{err}</div>}
      </div>
    )
  }

  // Авторизованному клиенту первыми показываем чипсы про его кабинет.
  const visibleChips = inCabinet
    ? Array.from(
        new Set([
          lang === 'ru' ? 'Что у меня в кабинете?' : 'What is in my account?',
          lang === 'ru' ? 'Мои счета' : 'My invoices',
          lang === 'ru' ? 'Как оплатить счёт' : 'How to pay an invoice',
          ...chips,
        ]),
      ).slice(0, 4)
    : chips

  function chipsRow(compact: boolean) {
    return (
      <div className={"st96-sa-no-sb flex min-w-0 shrink-0 items-center gap-1 overflow-x-auto " + (compact ? "px-2.5 pb-1" : "flex-wrap px-3 pb-2")}>
        {visibleChips.map((c) => (
          <button key={c} type="button" onClick={() => void send(c)} disabled={busy} className={chip + " st96-sa-pop " + chipOff}>
            {c}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setView("lead")}
          className={chip + " border-acid/50 font-semibold text-acid hover:bg-acid hover:text-ink" + (compact ? "" : " ml-auto")}
        >
          {t.leadOpen}
        </button>
      </div>
    )
  }

  function composer(compact: boolean) {
    return (
      <div className={"shrink-0 border-t border-ink-line " + (compact ? "px-2 py-1.5" : "p-3")}>
        <form onSubmit={(e) => { e.preventDefault(); void send(input) }} className="flex items-center gap-1.5">
          {SPEECH() && (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={t.voice}
              aria-pressed={listening}
              className={
                "st96-sa-tap relative grid h-9 w-9 shrink-0 place-items-center rounded-full border transition after:absolute after:-inset-1 after:content-[''] " +
                (listening ? "border-acid bg-acid text-ink" : "border-ink-line bg-ink/70 text-paper-dim hover:border-acid/60 hover:text-paper")
              }
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7">
                <rect x="6" y="2" width="4" height="7.5" rx="2" />
                <path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14" />
              </svg>
            </button>
          )}
          <div className="relative min-w-0 flex-1">
            <div className={"transition-all duration-200 " + (listening ? "pointer-events-none -translate-y-1 opacity-0" : "translate-y-0 opacity-100")}>
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t.placeholder}
                aria-label={t.placeholder}
                maxLength={1000}
                className="h-10 w-full rounded-full border border-ink-line bg-ink px-3 text-[16px] text-paper outline-none placeholder:text-paper-dim focus:border-acid/60 sm:h-9 sm:text-[13px]"
              />
            </div>
            <div
              aria-hidden={!listening}
              className={
                "absolute inset-0 flex items-center gap-2 rounded-full border border-acid/50 bg-acid/10 px-3 transition-all duration-200 " +
                (listening ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0")
              }
            >
              <span className="flex items-end gap-0.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="st96-sa-wave h-3 w-0.5 rounded-full bg-acid" style={{ animationDelay: i * 0.11 + "s" }} />
                ))}
              </span>
              <span className="truncate text-[12px] text-acid">{t.listening}…</span>
            </div>
          </div>
          <button type="submit" disabled={busy || !input.trim()} aria-label={t.send} className="st96-sa-tap relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-acid text-ink transition after:absolute after:-inset-1 after:content-[''] disabled:opacity-40">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M2 8l12-6-4 6 4 6-12-6z" />
            </svg>
          </button>
        </form>
      </div>
    )
  }

  function chatBody(compact: boolean) {
    return (
      <motion.div
        key="chat"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {messages(compact)}
        {chipsRow(compact)}
      </motion.div>
    )
  }

  return (
    <>
      <style>{CSS}</style>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t.close : t.open}
        aria-expanded={open}
        data-sa-launcher="1"
        className="st96-sa-tap fixed right-1 bottom-2 z-[80] cursor-pointer border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-acid/70 focus-visible:ring-offset-4 focus-visible:ring-offset-ink sm:right-3 sm:bottom-2"
      >
        <span className="relative block">
          <span className="pointer-events-none absolute inset-x-4 bottom-4 h-10 rounded-full bg-acid/25 glow-soft st96-sa-glow" />
          <Mascot
            size={220}
            mood={mood}
            interactive
            sparkles
            className="relative block h-[122px] w-[122px] sm:h-[160px] sm:w-[160px]"
          />
        </span>
      </button>

      <AnimatePresence>
        {!open && flash && (
          <motion.button
            key="sa-flash"
            type="button"
            onClick={() => { setFlash(null); setOpen(true) }}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className="st96-sa-beige fixed right-2 bottom-[136px] z-[79] max-w-[min(300px,calc(100vw-1rem))] rounded-2xl border border-acid/40 bg-ink-soft px-3 py-2 text-left text-[12px] leading-snug text-paper shadow-xl sm:right-4 sm:bottom-[178px]"
          >
            <span className="text-acid">→ </span>
            {flash}
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && narrow && (
          <motion.div
            key="sa-sheet"
            data-sa-panel="sheet"
            initial={{ y: 44, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 44, opacity: 0 }}
            transition={{ type: "spring", stiffness: 480, damping: 36 }}
            style={{ backfaceVisibility: 'hidden' }}
            className={"st96-sa-beige st96-sa-sheet fixed inset-x-2 bottom-2 z-[80] flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-[22px] border border-ink-line bg-ink-soft shadow-2xl sm:hidden " + (expanded ? "h-[74dvh]" : "h-[34dvh]")}
          >
            {header(true)}
            {settings ? settingsPanel() : view === "lead" ? leadPanel() : chatBody(true)}
            {!settings && view !== "lead" && composer(true)}
          </motion.div>
        )}

        {open && !narrow && (
          <motion.div
            key="sa-panel"
            data-sa-panel="panel"
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.985 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            style={{ willChange: 'transform', backfaceVisibility: 'hidden' }}
            className="st96-sa-beige fixed right-5 bottom-[182px] z-[80] flex h-[min(660px,calc(100vh-300px))] w-[408px] flex-col overflow-hidden rounded-[26px] border border-ink-line bg-ink-soft shadow-2xl"
          >
            {header(false)}
            {settings ? settingsPanel() : view === "lead" ? leadPanel() : chatBody(false)}
            {!settings && view !== "lead" && composer(false)}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
