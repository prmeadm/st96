import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from '../../lib/i18n'
import Mascot from './Mascot'

type Msg = { role: 'user' | 'assistant'; content: string }

const STR: Record<'ru' | 'en', { name: string; open: string; close: string; greeting: string; chips: string[]; placeholder: string; send: string; typing: string; error: string; hint: string }> = {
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

          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-3 pb-2">
              {chips.map((c) => (
                <button key={c} type="button" onClick={() => void send(c)} disabled={busy} className="rounded-full border border-ink-line px-2.5 py-1 text-[11px] text-paper-dim transition hover:border-acid/60 hover:text-paper disabled:opacity-40">
                  {c}
                </button>
              ))}
            </div>
          )}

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
        </div>
      )}
    </>
  )
}
