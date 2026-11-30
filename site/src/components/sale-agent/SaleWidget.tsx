import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from '../../lib/i18n'
import { trackLead } from '../../lib/analytics'
import { isInternal } from '../../lib/internal'
import { readAdIdentifiers, readAttribution } from '../../lib/attribution'
import { POLICY_PATH, POLICY_VERSION } from '../../../../crm/shared/data/privacy'
import Mascot from './Mascot'

type Msg = { role: 'user' | 'assistant'; content: string }

type Strings = {
  name: string
  open: string
  close: string
  greeting: string
  chips: string[]
  placeholder: string
  send: string
  typing: string
  error: string
  hint: string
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
    typing: 'печатает…',
    error: 'Не удалось получить ответ. Попробуйте ещё раз.',
    hint: 'AI может ошибаться — уточняйте у команды',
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
  },
  en: {
    name: 'ST96 AI agent',
    open: 'Chat',
    close: 'Close',
    greeting: "Hi! I'm the ST96 AI agent. I'll help you pick a service or product — ask me anything.",
    chips: ['What do you do?', 'Pricing', 'Timelines', 'Contact'],
    placeholder: 'Type a message…',
    send: 'Send',
    typing: 'typing…',
    error: 'Could not get a reply. Please try again.',
    hint: 'AI can make mistakes — verify with the team',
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
  },
}

const HIDDEN = /^\/(en\/)?(cabinet|auth|succes)/

export default function SaleWidget() {
  const lang = (useLang() === 'en' ? 'en' : 'ru') as 'ru' | 'en'
  const t = STR[lang]
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [chips, setChips] = useState<string[]>(t.chips)
  const [err, setErr] = useState<string | null>(null)
  const [view, setView] = useState<'chat' | 'lead'>('chat')
  const [fName, setFName] = useState('')
  const [fContact, setFContact] = useState('')
  const [fConsent, setFConsent] = useState(false)
  const [fBusy, setFBusy] = useState(false)
  const [fSent, setFSent] = useState(false)
  const [fErr, setFErr] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [msgs, busy, open])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    setChips(t.chips)
  }, [lang])

  if (HIDDEN.test(pathname)) return null

  async function send(raw: string) {
    const text = raw.trim()
    if (!text || busy) return
    setErr(null)
    setInput('')
    const next: Msg[] = [...msgs, { role: 'user', content: text }]
    setMsgs(next)
    setBusy(true)
    try {
      const res = await fetch('/api/sale-agent?action=chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next, page: pathname, lang }),
      })
      const data = (await res.json().catch(() => ({}))) as { reply?: string; chips?: string[]; error?: { code?: string; message?: string } }
      if (!res.ok || !data.reply) {
        setErr(data.error?.message || t.error)
      } else {
        setMsgs((m) => [...m, { role: 'assistant', content: data.reply as string }])
        if (Array.isArray(data.chips) && data.chips.length) setChips(data.chips.slice(0, 4))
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

  const field =
    'w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t.close : t.open}
        className="fixed right-4 bottom-4 z-[80] flex items-center gap-2 rounded-full border border-ink-line bg-ink-soft/95 py-2 pr-4 pl-2 shadow-xl backdrop-blur transition hover:border-acid/60 sm:right-6 sm:bottom-6"
      >
        <Mascot size={40} mood={busy ? 'typing' : 'idle'} />
        <span className="text-sm font-semibold text-paper">{open ? t.close : t.open}</span>
      </button>

      {open && (
        <div className="fixed right-4 bottom-24 z-[80] flex h-[min(560px,72vh)] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-ink-line bg-ink-soft shadow-2xl sm:right-6 sm:bottom-28">
          <div className="flex items-center gap-3 border-b border-ink-line bg-ink px-4 py-3">
            <Mascot size={52} mood={busy ? 'typing' : 'idle'} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-sm font-semibold text-paper">{t.name}</div>
              <div className="text-[11px] text-paper-dim">{busy ? t.typing : t.hint}</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="rounded-full p-1.5 text-paper-dim transition hover:bg-ink-line hover:text-paper">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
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
                <div className="mr-auto max-w-[88%] rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm text-paper">{t.greeting}</div>
                {msgs.map((m, i) =>
                  m.role === 'user' ? (
                    <div key={i} className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-acid px-3 py-2 text-sm text-ink">{m.content}</div>
                  ) : (
                    <div key={i} className="mr-auto max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm text-paper">{m.content}</div>
                  ),
                )}
                {busy && (
                  <div className="mr-auto flex items-center gap-2 rounded-2xl rounded-bl-md border border-ink-line bg-ink px-3 py-2 text-sm text-paper-dim">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-acid" />
                    {t.typing}
                  </div>
                )}
                {err && <div className="mr-auto max-w-[88%] rounded-2xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{err}</div>}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
                {chips.map((c) => (
                  <button key={c} type="button" onClick={() => void send(c)} disabled={busy} className="rounded-full border border-ink-line px-2.5 py-1 text-[11px] text-paper-dim transition hover:border-acid/60 hover:text-paper disabled:opacity-40">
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
                  placeholder={t.placeholder}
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
