import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLang } from '../../lib/i18n'
import { trackLead } from '../../lib/analytics'
import { isInternal } from '../../lib/internal'
import { readAdIdentifiers, readAttribution } from '../../lib/attribution'
import { POLICY_PATH, POLICY_VERSION } from '../../../../crm/shared/data/privacy'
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
@media (prefers-reduced-motion:reduce){.st96-sa-in,.st96-sa-pop,.st96-sa-glow,.st96-sa-dot,.st96-sa-caret,.st96-sa-hl{animation:none!important}}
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
  const [chips, setChips] = useState<string[]>(t.chips)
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
      } else if ((a.type === 'scroll' || a.type === 'highlight') && typeof a.target === 'string') {
        const target = a.target
        const mode = a.type
        note(t.actOpen + ' ' + target)
        // ждём, пока блок появится: после перехода страница может дорисовываться
        whenAnchor(target, navDelay, (el) => {
          el.scrollIntoView({ behavior: 'smooth', block: mode === 'highlight' ? 'center' : 'start' })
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

  async function send(raw: string) {
    const text = raw.trim()
    if (!text || busy) return
    setErr(null)
    setInput('')
    setSettings(false)
    const next: Msg[] = [...msgs.filter((m) => m.role !== 'system'), { role: 'user', content: text }]
    setMsgs(next)
    setBusy(true)
    try {
      const res = await fetch('/api/sale-agent?action=chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next, page: pathname, lang, tone }),
      })
      const data = (await res.json().catch(() => ({}))) as { reply?: string; chips?: string[]; actions?: Act[]; error?: { code?: string; message?: string } }
      if (!res.ok || !data.reply) {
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
    'w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60'
  const iconBtn =
    'grid h-8 w-8 place-items-center rounded-full border border-ink-line bg-ink/70 text-paper-dim transition hover:border-acid/60 hover:text-paper'

  return (
    <>
      <style>{CSS}</style>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t.close : t.open}
        aria-expanded={open}
        data-sa-launcher="1"
        className="fixed right-1 bottom-2 z-[80] cursor-pointer border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-acid/70 focus-visible:ring-offset-4 focus-visible:ring-offset-ink sm:right-3 sm:bottom-2"
      >
        <span className="relative block">
          <span className="pointer-events-none absolute inset-x-4 bottom-4 h-10 rounded-full bg-acid/25 blur-2xl st96-sa-glow" />
          <Mascot
            size={220}
            mood={mood}
            interactive
            sparkles
            className="relative block h-[122px] w-[122px] drop-shadow-[0_26px_50px_rgba(0,0,0,0.7)] sm:h-[200px] sm:w-[200px]"
          />
        </span>
      </button>

      {open && (
        <div className="st96-sa-in fixed right-3 bottom-[140px] z-[80] flex h-[min(600px,calc(100vh-210px))] w-[min(408px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[26px] border border-ink-line bg-ink-soft shadow-2xl sm:right-5 sm:bottom-[222px] sm:h-[min(660px,calc(100vh-300px))]">
          <div className="relative overflow-hidden border-b border-ink-line bg-ink px-4 pt-4 pb-3">
            <div className="st96-sa-glow pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-acid/25 blur-3xl" />
            <div className="relative flex items-start gap-3">
              <Mascot size={84} mood={mood} />
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="st96-sa-dot h-1.5 w-1.5 rounded-full bg-acid" />
                  <span className="truncate font-display text-sm font-semibold text-paper">{t.name}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-paper-dim">
                  <span>{status}</span>
                  {(busy || speaking) && (
                    <span className="flex items-center gap-0.5">
                      <span className="st96-sa-dot h-0.5 w-0.5 rounded-full bg-acid" />
                      <span className="st96-sa-dot st96-sa-dot2 h-0.5 w-0.5 rounded-full bg-acid" />
                      <span className="st96-sa-dot st96-sa-dot3 h-0.5 w-0.5 rounded-full bg-acid" />
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <button type="button" onClick={() => setSettings((v) => !v)} className="rounded-full border border-ink-line px-2 py-0.5 text-[10px] text-paper-dim transition hover:border-acid/60 hover:text-paper">
                    {t.settings}
                  </button>
                  {SPEECH() && (
                    <button type="button" onClick={toggleMic} className={'rounded-full border px-2 py-0.5 text-[10px] transition ' + (listening ? 'border-acid bg-acid text-ink' : 'border-ink-line text-paper-dim hover:border-acid/60 hover:text-paper')}>
                      {t.voice}
                    </button>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className={iconBtn}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 4l8 8M12 4l-8 8" /></svg>
              </button>
            </div>

            {settings && (
              <div className="st96-sa-pop absolute top-full right-3 z-10 mt-1 w-64 overflow-hidden rounded-2xl border border-ink-line bg-ink p-2 shadow-2xl">
                <div className="px-1 pb-1 text-[10px] tracking-wide text-paper-dim uppercase">{t.toneTitle}</div>
                <div className="flex flex-wrap gap-1 pb-2">
                  {t.tones.map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      onClick={() => setTone(o.key)}
                      className={'rounded-full border px-2 py-0.5 text-[10px] transition ' + (tone === o.key ? 'border-acid bg-acid text-ink' : 'border-ink-line text-paper-dim hover:border-acid/60 hover:text-paper')}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setVoiceOn((v) => !v)} className="block w-full border-t border-ink-line px-1 py-2 text-left text-xs text-paper transition hover:bg-ink-line/60">
                  {voiceOn ? t.voiceOn : t.voiceOff}
                </button>
                <button type="button" onClick={restart} className="block w-full border-t border-ink-line px-1 py-2 text-left text-xs text-paper transition hover:bg-ink-line/60">{t.restart}</button>
                <button type="button" onClick={() => { setSettings(false); setView('lead') }} className="block w-full border-t border-ink-line px-1 py-2 text-left text-xs text-acid transition hover:bg-ink-line/60">{t.leadOpen}</button>
                <a href={POLICY_PATH} target="_blank" rel="noreferrer" className="block w-full border-t border-ink-line px-1 py-2 text-left text-xs text-paper-dim transition hover:bg-ink-line/60">{POLICY_PATH}</a>
              </div>
            )}
          </div>

          {view === 'lead' ? (
            <div className="flex-1 overflow-y-auto p-4">
              <div className="font-display text-sm font-semibold text-paper">{t.leadTitle}</div>
              <div className="mt-1 text-xs text-paper-dim">{t.leadHint}</div>
              {fSent ? (
                <div className="mt-4 rounded-xl border border-acid/40 bg-acid/10 px-3 py-2 text-sm text-acid">{t.leadDone}</div>
              ) : (
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    void submitLead()
                  }}
                  className="mt-3 space-y-2"
                >
                  <input value={fName} onChange={(e) => setFName(e.target.value)} placeholder={t.leadName} aria-label={t.leadName} maxLength={120} required className={field} />
                  <input value={fContact} onChange={(e) => setFContact(e.target.value)} placeholder={t.leadContact} aria-label={t.leadContact} maxLength={200} required className={field} />
                  <label className="flex items-start gap-2 text-[11px] leading-tight text-paper-dim">
                    <input type="checkbox" checked={fConsent} onChange={(e) => setFConsent(e.target.checked)} required className="mt-0.5 accent-[#D8FF3F]" />
                    <span>
                      {t.leadConsent}{' '}
                      <a href={POLICY_PATH} target="_blank" rel="noreferrer" className="underline hover:text-paper">
                        {POLICY_PATH}
                      </a>
                    </span>
                  </label>
                  {fErr && <div className="text-xs text-red-300">{fErr}</div>}
                  <button type="submit" disabled={fBusy} className="w-full rounded-full bg-acid px-3 py-2 text-sm font-semibold text-ink transition disabled:opacity-40">
                    {t.leadSend}
                  </button>
                </form>
              )}
              <button type="button" onClick={() => { setView('chat'); setFErr(null) }} className="mt-3 text-xs text-paper-dim underline hover:text-paper">
                {t.back}
              </button>
            </div>
          ) : (
            <>
              <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3">
                <div className="st96-sa-in mr-auto max-w-[90%] rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm text-paper">{t.greeting}</div>
                {msgs.map((m, i) => {
                  const live = !!stream && i === msgs.length - 1 && m.role === 'assistant'
                  const body = live && stream ? m.content.slice(0, stream.shown) : m.content
                  if (m.role === 'system') {
                    return (
                      <div key={i} className="st96-sa-in mr-auto text-[11px] text-acid">
                        → {m.content}
                      </div>
                    )
                  }
                  return m.role === 'user' ? (
                    <div key={i} className="st96-sa-in ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-acid px-3 py-2 text-sm text-ink">
                      {m.content}
                    </div>
                  ) : (
                    <div key={i} className="st96-sa-in mr-auto max-w-[90%] rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm whitespace-pre-wrap text-paper">
                      {body}
                      {live && <span className="st96-sa-caret ml-0.5 inline-block h-3.5 w-[6px] translate-y-0.5 bg-acid" />}
                    </div>
                  )
                })}
                {busy && !stream && (
                  <div className="st96-sa-in mr-auto flex items-center gap-2 rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm text-paper-dim">
                    <span className="st96-sa-dot h-1.5 w-1.5 rounded-full bg-acid" />
                    <span className="st96-sa-dot st96-sa-dot2 h-1.5 w-1.5 rounded-full bg-acid" />
                    <span className="st96-sa-dot st96-sa-dot3 h-1.5 w-1.5 rounded-full bg-acid" />
                    <span className="ml-1 text-xs">{t.thinking}…</span>
                  </div>
                )}
                {err && <div className="st96-sa-in mr-auto max-w-[90%] rounded-2xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{err}</div>}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
                {chips.map((c) => (
                  <button key={c} type="button" onClick={() => void send(c)} disabled={busy} className="st96-sa-pop rounded-full border border-ink-line px-2.5 py-1 text-[11px] text-paper-dim transition hover:border-acid/60 hover:text-paper disabled:opacity-40">
                    {c}
                  </button>
                ))}
                <button type="button" onClick={() => setView('lead')} className="ml-auto rounded-full border border-acid/50 px-2.5 py-1 text-[11px] font-semibold text-acid transition hover:bg-acid hover:text-ink">
                  {t.leadOpen}
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void send(input)
                }}
                className="flex items-center gap-2 border-t border-ink-line p-3"
              >
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={listening ? t.listening + '…' : t.placeholder}
                  maxLength={1000}
                  className="min-w-0 flex-1 rounded-full border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60"
                />
                <button type="submit" disabled={busy || !input.trim()} aria-label={t.send} className="rounded-full bg-acid px-3 py-2 text-sm font-semibold text-ink transition disabled:opacity-40">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 8l12-6-4 6 4 6-12-6z" /></svg>
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  )
}
