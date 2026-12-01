import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { Icon } from './Icon'

type NotifOrder = { id: string; number: string; kind: string; status: string; amount: number; currency: string; payer_type: string; created_at: string }
type NotifPayment = { id: string; status: string; amount_minor: number; currency: string; paid_at: string | null; created_at: string; order_id: string | null }
type Data = { orders: NotifOrder[]; payments: NotifPayment[] }

const SEEN_KEY = 'st96-admin-notif-seen'
const POLL_MS = 30000

const fmtWhen = (s: string) => {
  try { return new Date(s).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}
const fmtAmount = (minor: number, currency: string) => (minor / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ' + (currency || 'BYN')

/** Колокольчик уведомлений (сверху справа): новые заявки и поступление новых оплат. */
export function NotificationsBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Data | null>(null)
  const [seenAt, setSeenAt] = useState<string>(() => {
    try { return localStorage.getItem(SEEN_KEY) || new Date().toISOString() } catch { return new Date().toISOString() }
  })
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const load = async () => {
    const { data: s } = await supabase.auth.getSession()
    const jwt = s.session?.access_token ?? ''
    if (!jwt) return
    try {
      const res = await fetch('/api/cabinet-admin?action=notifications', { headers: { Authorization: 'Bearer ' + jwt } })
      if (res.ok) setData((await res.json().catch(() => ({}))) as Data)
    } catch { /* сеть недоступна: попробуем при следующем опросе */ }
  }

  useEffect(() => {
    void load()
    const t = window.setInterval(load, POLL_MS)
    const onVis = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVis)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [open])

  const seenMs = new Date(seenAt).getTime()
  const unreadOrders = (data?.orders ?? []).filter((o) => new Date(o.created_at).getTime() > seenMs)
  const unreadPayments = (data?.payments ?? []).filter((p) => !!p.paid_at && new Date(p.paid_at).getTime() > seenMs)
  const unread = unreadOrders.length + unreadPayments.length

  const markSeen = () => {
    const now = new Date().toISOString()
    setSeenAt(now)
    try { localStorage.setItem(SEEN_KEY, now) } catch { /* localStorage недоступен */ }
  }

  const toggle = () => {
    if (!open) markSeen()
    setOpen(!open)
  }

  return (
    <div className="qn" ref={box}>
      <button type="button" className="qn-btn" aria-expanded={open} aria-label="Уведомления" title="Уведомления о заявках и оплатах" onClick={toggle}>
        <Icon name="bell" size={22} />
        {unread > 0 && <span className="nbell-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="qn-panel" role="menu" aria-label="Уведомления">
          <div className="qn-title">Уведомления</div>
          {unread === 0 && <div className="hint qn-note">Новых уведомлений нет.</div>}
          {unreadOrders.map((o) => (
            <button key={'o' + o.id} type="button" className="qn-link nbell-item" onClick={() => { setOpen(false); navigate('/support') }}>
              <span className="qn-dot nbell-dot" />
              <span className="nbell-text">Новая заявка {o.number}</span>
              <span className="hint nbell-when">{fmtWhen(o.created_at)}</span>
            </button>
          ))}
          {unreadPayments.map((p) => (
            <button key={'p' + p.id} type="button" className="qn-link nbell-item" onClick={() => { setOpen(false); navigate('/payments') }}>
              <span className="qn-dot nbell-dot nbell-dot-pay" />
              <span className="nbell-text">Оплата {fmtAmount(p.amount_minor, p.currency)}</span>
              <span className="hint nbell-when">{fmtWhen(p.paid_at || p.created_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

