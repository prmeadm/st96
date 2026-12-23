// Sale AI-агент: установленные виджеты клиентов (бывший раздел «Модули»).
// Строка = клиент/виджет: имя клиента, сайт установки (активная ссылка), остаток кредитов,
// кнопки «Запустить» / «Остановить» / «Редактировать». Остановка скрывает виджет на сайте.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { callApi } from '../api'
import { fmtDate } from '../types'
import { Icon } from '../ui/Icon'
import SaleAgentModal from './SaleAgentModal'
import SaleAgentManualModal from './SaleAgentManualModal'
import './crm.css'

export type AgentCredits = { period_left: number; topup_left: number; total_left: number; period_end: string | null }

export type AdminAgent = {
  id: string
  client_id: string
  project_id: string | null
  name: string | null
  site_url: string | null
  status: string
  public_key: string
  last_seen_at: string | null
  created_at: string
  config: { name?: string | null; greeting?: string | null; tone?: string | null; lang?: string | null; platform?: string | null } | null
  credits: AgentCredits | null
  clients: { name: string | null; company: string | null; email: string | null; tg_username: string | null; phone: string | null; client_kind: string | null } | null
  client_projects: { title: string | null; domain: string | null } | null
}

const STATUS: Record<string, { label: string; chip: string }> = {
  active: { label: 'Работает', chip: 'green' },
  paused: { label: 'Остановлен', chip: 'red' },
  draft: { label: 'Не настроен', chip: 'amber' },
  expired: { label: 'Истёк', chip: 'amber' },
  error: { label: 'Ошибка', chip: 'red' },
}

export const agentStatus = (s: string) => STATUS[s] ?? { label: s, chip: '' }

const withScheme = (v: string | null | undefined): string => {
  if (!v) return ''
  return /^https?:\/\//i.test(v) ? v : 'https://' + v
}

const hostOf = (v: string | null | undefined): string => {
  if (!v) return ''
  try {
    return new URL(withScheme(v)).hostname.replace(/^www\./i, '')
  } catch {
    return v
  }
}

const clientName = (a: AdminAgent): string => a.clients?.name || a.clients?.company || a.clients?.tg_username || a.clients?.email || 'Без имени'

export default function SaleAgentPage() {
  const [rows, setRows] = useState<AdminAgent[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [busyId, setBusyId] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [manualAgent, setManualAgent] = useState<AdminAgent | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/cabinet-admin?action=sale_agents')
      const data = (await res.json().catch(() => ({}))) as { agents?: AdminAgent[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'load_failed')
      setRows(data.agents ?? [])
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить виджеты')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const toggle = async (a: AdminAgent) => {
    const next = a.status === 'paused' ? 'active' : 'paused'
    setBusyId(a.id)
    setNotice('')
    const r = await callApi('/api/cabinet-admin?action=sale_agent_status', { id: a.id, status: next })
    setBusyId('')
    if (!r.ok) {
      setError(r.error)
      return
    }
    setError('')
    setNotice(
      next === 'active'
        ? `Виджет «${clientName(a)}» снова показывается на сайте ${hostOf(a.site_url || a.client_projects?.domain) || ''}`.trim()
        : `Виджет «${clientName(a)}» скрыт на сайте клиента`,
    )
    await load()
  }

  const list = useMemo(
    () =>
      (rows ?? []).filter((a) => {
        if (status && a.status !== status) return false
        if (!q.trim()) return true
        const hay = [a.clients?.name, a.clients?.company, a.clients?.email, a.clients?.tg_username, a.clients?.phone, a.site_url, a.client_projects?.domain, a.client_projects?.title, a.config?.name]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return hay.includes(q.trim().toLowerCase())
      }),
    [rows, q, status],
  )

  const totalCredits = list.reduce((s, a) => s + (a.credits?.total_left ?? 0), 0)
  const activeCount = list.filter((a) => a.status === 'active').length

  return (
    <div className="wrap">
      <h1 className="h1">
        Sale AI-агент <span className="chip">{rows ? list.length : '…'}{rows && list.length !== rows.length ? ` из ${rows.length}` : ''}</span>
        <span className="sp" />
        <a className="btn" href="/clients" title="Все клиенты">
          <Icon name="clients" size={18} />Клиенты
        </a>
      </h1>
      <div className="hint">
        Установленные виджеты клиентов. «Остановить» скрывает виджет на сайте клиента, «Запустить» — возвращает.
        «Продлить вручную» позволяет сменить/продлить пакет, добавить кредиты и возобновить агента.
        «Редактировать» открывает все настройки из личного кабинета клиента, его аналитику и ошибки.
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск: клиент, сайт, почта, Telegram" aria-label="Поиск по клиентам и сайтам" style={{ flex: '1 1 260px' }} />
          <div className="chips" aria-label="Статус виджета">
            <button type="button" className={status === '' ? 'on' : ''} onClick={() => setStatus('')}>Все</button>
            <button type="button" className={status === 'active' ? 'on' : ''} onClick={() => setStatus('active')}>Работают</button>
            <button type="button" className={status === 'paused' ? 'on' : ''} onClick={() => setStatus('paused')}>Остановлены</button>
            <button type="button" className={status === 'draft' ? 'on' : ''} onClick={() => setStatus('draft')}>Не настроены</button>
          </div>
        </div>
        <div className="hint">
          Работают: {activeCount} · остаток кредитов у всех: {totalCredits.toLocaleString('ru-RU')}
        </div>
      </div>

      {error && <div className="err" role="alert">{error}</div>}
      {notice && <div className="hint" role="status">{notice}</div>}
      {rows === null && !error && <div className="empty">Загрузка…</div>}
      {rows && rows.length === 0 && (
        <div className="empty">
          Виджетов пока нет: Sale AI-агент появляется здесь после покупки пакета клиентом.
        </div>
      )}
      {rows && rows.length > 0 && list.length === 0 && <div className="empty">Ничего не найдено</div>}

      {list.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          <div className="sa-head" aria-hidden="true">
            <span>Клиент</span>
            <span>Сайт с виджетом</span>
            <span>Кредиты</span>
          </div>
          {list.map((a) => {
            const st = agentStatus(a.status)
            const site = a.site_url || a.client_projects?.domain || ''
            const host = hostOf(site)
            return (
              <div key={a.id} className="sa-agent">
                <div className="sa-info">
                  <div className="sa-client">
                    <div className="sa-name-row">
                      <a className="sa-name" href={`/clients/${a.client_id}`}>{clientName(a)}</a>
                      <span className={`chip ${st.chip}`}>{st.label}</span>
                    </div>
                    <div className="sa-contacts">
                      {[a.clients?.company && a.clients.company !== a.clients?.name ? a.clients.company : '', a.clients?.email, a.clients?.phone, a.clients?.tg_username ? '@' + a.clients.tg_username : '']
                        .filter(Boolean)
                        .join(' · ') || 'контактов нет'}
                    </div>
                    <div className="chips">
                      {a.config?.name && <span className="chip">{a.config.name}</span>}
                      <span className="chip muted">{a.config?.lang === 'en' ? 'EN' : 'RU'}</span>
                    </div>
                  </div>

                <div className="sa-site">
                  {host ? (
                    <>
                      <a href={withScheme(site)} target="_blank" rel="noopener noreferrer" title={withScheme(site)}>
                        {host}<Icon name="external" size={14} />
                      </a>
                      <div className="hint">{a.client_projects?.title || 'проект без названия'}</div>
                    </>
                  ) : (
                    <div className="hint">Сайт не указан</div>
                  )}
                  <div className="hint">{a.last_seen_at ? 'активность: ' + fmtDate(a.last_seen_at) : 'ещё не подключался'}</div>
                </div>

                <div className="sa-credits">
                  <span className="sa-credits-label">Кредиты</span>
                  <b>{a.credits?.total_left?.toLocaleString('ru-RU') ?? '—'}</b>
                  <div className="hint">
                    {a.credits?.period_end ? 'до ' + new Date(a.credits.period_end).toLocaleDateString('ru-RU') : 'периода нет'}
                  </div>
                </div>
                </div>

                <div className="sa-actions">
                  <button type="button" className="btn" disabled={busyId === a.id || a.status === 'active'} onClick={() => void toggle(a)} title="Показывать виджет на сайте клиента">
                    <Icon name="play" size={16} />Запустить
                  </button>
                  <button type="button" className="btn" disabled={busyId === a.id || a.status === 'paused'} onClick={() => void toggle(a)} title="Скрыть виджет на сайте клиента">
                    <Icon name="stop" size={16} />Остановить
                  </button>
                  <button type="button" className="btn" onClick={() => setManualAgent(a)} title="Сменить пакет, добавить кредиты или возобновить агента">
                    <Icon name="plus" size={16} />Продлить вручную
                  </button>
                  <button type="button" className="btn primary" onClick={() => setEditId(a.id)}>
                    <Icon name="edit" size={16} />Редактировать
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {manualAgent && (
        <SaleAgentManualModal
          agent={manualAgent}
          onClose={() => setManualAgent(null)}
          onDone={(message) => {
            setManualAgent(null)
            setError('')
            setNotice(message)
            void load()
          }}
        />
      )}

      {editId && (
        <SaleAgentModal
          agentId={editId}
          onClose={() => setEditId(null)}
          onChanged={() => {
            void load()
          }}
        />
      )}
    </div>
  )
}
