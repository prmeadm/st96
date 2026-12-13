// Канбан CRM: одна доска для заявок и записей (запись — такой же лид).
// Колонки = стадии, перетаскивание меняет стадию через сервер (чтобы срабатывали роботы CRM).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { callApi } from '../api'
import { SERVICES, SOURCES, fmtDate, type Lead } from '../types'
import { Icon } from '../ui/Icon'
import { LeadEditor } from './LeadEditor'
import { CRM_STAGE_LABEL, type CrmStage } from '../../server/crmAutomation'

type LeadRow = Lead & {
  client_id: string | null
  title: string | null
  topic: string | null
  comment: string | null
  amount: number | null
  clients: { name: string | null; company: string | null; tg_username: string | null } | null
}

type BookingRow = {
  id: string
  client_id: string | null
  name: string
  company: string | null
  service: string
  status: 'pending' | 'confirmed' | 'rejected' | 'canceled'
  starts_at: string
  phone: string | null
  telegram: string | null
  goal: string | null
}

type Card =
  | { kind: 'lead'; id: string; stage: CrmStage; title: string; who: string; amount: number; meta: string[]; lead: LeadRow }
  | { kind: 'booking'; id: string; stage: CrmStage; title: string; who: string; amount: number; meta: string[]; booking: BookingRow }

const STAGES: CrmStage[] = ['new', 'in_progress', 'won', 'lost', 'spam']

const stageOfBooking = (s: BookingRow['status']): CrmStage => (s === 'confirmed' ? 'in_progress' : s === 'rejected' || s === 'canceled' ? 'lost' : 'new')

const svc = (key: string | null) => (key && SERVICES[key]) || 'Заявка'

const money = (n: number) => (n > 0 ? n.toLocaleString('ru-RU') + ' BYN' : '—')

export default function Kanban({ onGoBooking }: { onGoBooking: () => void }) {
  const [leads, setLeads] = useState<LeadRow[] | null>(null)
  const [bookings, setBookings] = useState<BookingRow[]>([])
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [source, setSource] = useState('')
  const [kind, setKind] = useState<'all' | 'lead' | 'booking'>('all')
  const [drag, setDrag] = useState<Card | null>(null)
  const [over, setOver] = useState<CrmStage | ''>('')
  const [edit, setEdit] = useState<Lead | 'new' | null>(null)

  const load = useCallback(async () => {
    const [l, b] = await Promise.all([
      supabase
        .from('leads')
        .select('*, clients(name, company, tg_username)')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('bookings')
        .select('id, client_id, name, company, service, status, starts_at, phone, telegram, goal')
        .order('starts_at', { ascending: false })
        .limit(300),
    ])
    if (l.error) setError('Не удалось загрузить заявки')
    else setLeads((l.data ?? []) as unknown as LeadRow[])
    if (!b.error) setBookings((b.data ?? []) as BookingRow[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const cards = useMemo<Card[]>(() => {
    const out: Card[] = []
    for (const l of leads ?? []) {
      out.push({
        kind: 'lead',
        id: l.id,
        stage: l.status as CrmStage,
        title: l.title || svc(l.service_key) + (l.topic ? ': ' + l.topic : ''),
        who: l.clients?.name || l.clients?.company || l.name || (l.clients?.tg_username ? '@' + l.clients.tg_username : '') || 'Без имени',
        amount: Number(l.amount ?? 0),
        meta: [SOURCES[l.source] ?? l.source, l.phone || l.telegram || '', fmtDate(l.created_at)].filter(Boolean) as string[],
        lead: l,
      })
    }
    for (const b of bookings) {
      out.push({
        kind: 'booking',
        id: b.id,
        stage: stageOfBooking(b.status),
        title: 'Запись · ' + svc(b.service),
        who: b.name + (b.company ? ', ' + b.company : ''),
        amount: 0,
        meta: [fmtDate(b.starts_at), b.phone || b.telegram || ''].filter(Boolean) as string[],
        booking: b,
      })
    }
    const text = q.trim().toLowerCase()
    return out.filter((c) => {
      if (kind !== 'all' && c.kind !== kind) return false
      if (source && (c.kind !== 'lead' || c.lead.source !== source)) return false
      if (!text) return true
      return (c.title + ' ' + c.who + ' ' + c.meta.join(' ')).toLowerCase().includes(text)
    })
  }, [leads, bookings, q, source, kind])

  const byStage = useMemo(() => {
    const m = new Map<CrmStage, Card[]>()
    for (const s of STAGES) m.set(s, [])
    for (const c of cards) (m.get(c.stage) ?? m.get('new')!).push(c)
    for (const s of STAGES) {
      m.get(s)!.sort((a, b) => {
        const at = a.kind === 'lead' ? a.lead.created_at : a.booking.starts_at
        const bt = b.kind === 'lead' ? b.lead.created_at : b.booking.starts_at
        return String(bt).localeCompare(String(at))
      })
    }
    return m
  }, [cards])

  const move = async (card: Card, stage: CrmStage) => {
    if (card.stage === stage) return
    setError('')
    const prevLeads = leads
    const prevBookings = bookings
    // Оптимистично перерисовываем, при ошибке возвращаем как было.
    if (card.kind === 'lead') {
      setLeads((rows) => (rows ? rows.map((l) => (l.id === card.id ? { ...l, status: stage as Lead['status'] } : l)) : rows))
      const r = await callApi<{ ok: boolean }>('/api/crm-automation', { action: 'stage', lead_id: card.id, status: stage })
      if (!r.ok) {
        setLeads(prevLeads)
        setError('Не удалось сменить стадию: ' + r.error)
      }
    } else {
      const next = stage === 'in_progress' || stage === 'won' ? 'confirmed' : stage === 'lost' || stage === 'spam' ? 'rejected' : 'pending'
      setBookings((rows) => rows.map((b) => (b.id === card.id ? { ...b, status: next } : b)))
      const r = await callApi('/api/crm-automation', { action: 'stage_booking', booking_id: card.id, status: stage })
      if (!r.ok) {
        setBookings(prevBookings)
        setError('Не удалось сменить стадию записи: ' + r.error)
      }
    }
  }

  const removeLead = async (l: LeadRow) => {
    if (!window.confirm('Удалить заявку? Клиент останется в базе.')) return
    const { error: e } = await supabase.from('leads').delete().eq('id', l.id)
    if (e) setError('Не удалось удалить заявку')
    else {
      setError('')
      setLeads((rows) => (rows ? rows.filter((x) => x.id !== l.id) : rows))
    }
  }

  const sources = useMemo(() => Array.from(new Set((leads ?? []).map((l) => l.source).filter(Boolean))), [leads])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="row">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск: клиент, услуга, телефон, комментарий" aria-label="Поиск по канбану" style={{ flex: '1 1 240px' }} />
          <div className="chips" aria-label="Тип карточек">
            {([['all', 'Все'], ['lead', 'Заявки'], ['booking', 'Записи']] as const).map(([k, l]) => (
              <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
          <select value={source} onChange={(e) => setSource(e.target.value)} style={{ width: 'auto' }} aria-label="Источник">
            <option value="">Все источники</option>
            {sources.map((s) => <option key={s} value={s}>{SOURCES[s] ?? s}</option>)}
          </select>
        </div>
        <div className="hint">
          Заявки и записи попадают в «Новую заявку». Перетаскивайте карточку между колонками — стадия меняется,
          и срабатывают роботы из вкладки «Автоматизация».
        </div>
      </div>

      {error && <div className="err" role="alert">{error}</div>}
      {leads === null && !error && <div className="empty">Загрузка…</div>}

      {leads !== null && (
        <div className="kboard">
          {STAGES.map((stage) => {
            const list = byStage.get(stage) ?? []
            const sum = list.reduce((s, c) => s + c.amount, 0)
            return (
              <section
                key={stage}
                className={`kcol${over === stage ? ' over' : ''}`}
                aria-label={`Стадия ${CRM_STAGE_LABEL[stage]}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setOver(stage)
                }}
                onDragLeave={() => setOver((cur) => (cur === stage ? '' : cur))}
                onDrop={(e) => {
                  e.preventDefault()
                  setOver('')
                  const raw = e.dataTransfer.getData('text/plain')
                  if (!raw) return
                  try {
                    const data = JSON.parse(raw) as { kind: 'lead' | 'booking'; id: string }
                    const card = cards.find((c) => c.kind === data.kind && c.id === data.id)
                    if (card) void move(card, stage)
                  } catch {
                    /* чужой drop — игнорируем */
                  }
                  setDrag(null)
                }}
              >
                <div className="kcol-head">
                  <b>{CRM_STAGE_LABEL[stage]}</b>
                  <span className="chip">{list.length}</span>
                  <span className="ksum">{sum > 0 ? sum.toLocaleString('ru-RU') + ' BYN' : ''}</span>
                  {stage === 'new' && (
                    <button type="button" className="kcol-add" onClick={() => setEdit('new')} title="Новая заявка" aria-label="Новая заявка">
                      <Icon name="plus" size={16} />
                    </button>
                  )}
                </div>
                <div className="kcol-body">
                  {list.map((c) => (
                    <article
                      key={c.kind + c.id}
                      className={`kcard ${c.kind === 'booking' ? 'booking' : c.stage}${drag?.id === c.id && drag.kind === c.kind ? ' dragging' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        setDrag(c)
                        e.dataTransfer.setData('text/plain', JSON.stringify({ kind: c.kind, id: c.id }))
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragEnd={() => setDrag(null)}
                    >
                      <div className="kcard-top">
                        <b>{c.title}</b>
                        {c.amount > 0 && <span className="ksum">{money(c.amount)}</span>}
                      </div>
                      <div className="kcard-meta">
                        <span>{c.who}</span>
                        {c.kind === 'booking' && <span className="kcard-type">запись</span>}
                      </div>
                      <div className="kcard-meta">{c.meta.map((m, i) => <span key={i}>{m}</span>)}</div>
                      <div className="kcard-tools">
                        {c.kind === 'lead' ? (
                          <>
                            <button type="button" className="ktool" onClick={() => setEdit(c.lead)}><Icon name="edit" size={13} /> Открыть</button>
                            <button type="button" className="ktool danger" onClick={() => void removeLead(c.lead)}>Удалить</button>
                          </>
                        ) : (
                          <button type="button" className="ktool" onClick={onGoBooking}>Управление записью</button>
                        )}
                      </div>
                    </article>
                  ))}
                  {list.length === 0 && <div className="hint" style={{ padding: '6px 4px' }}>Пусто</div>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {edit && (
        <LeadEditor
          lead={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            void load()
          }}
        />
      )}
    </div>
  )
}
