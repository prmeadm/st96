import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import type { CabinetModule } from '../../shared/cabinet'

type ClientRow = { id: string; name: string | null; email: string | null; company: string | null }

const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString('ru-RU') : '—')

export default function ModulesPage() {
  const [params, setParams] = useSearchParams()
  const clientId = params.get('client_id') || ''
  const [clients, setClients] = useState<ClientRow[]>([])
  const [modules, setModules] = useState<CabinetModule[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('clients')
        .select('id, name, email, company')
        .order('created_at', { ascending: false })
        .limit(300)
      setClients((data ?? []) as ClientRow[])
    })()
  }, [])

  const load = useCallback(async () => {
    if (!clientId) {
      setModules([])
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/cabinet-admin?action=modules&client_id=' + encodeURIComponent(clientId))
      const data = (await res.json().catch(() => ({}))) as { modules?: CabinetModule[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'load_failed')
      setModules(data.modules ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'load_failed')
    } finally {
      setBusy(false)
    }
  }, [clientId])

  useEffect(() => {
    void load()
  }, [load])

  const call = async (action: string, body: Record<string, unknown>, okText: string) => {
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/cabinet-admin?action=' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(data.error || 'failed')
      setNotice(okText)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed')
    }
  }

  const periodIdOf = (m: CabinetModule) => (m.module_id.startsWith('pkg:') ? m.module_id.slice(4) : '')

  return (
    <section>
      <h1>Модули клиента</h1>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="fld">
          <label htmlFor="mod-client">Клиент</label>
          <select
            id="mod-client"
            value={clientId}
            onChange={(e) => setParams(e.target.value ? { client_id: e.target.value } : {})}
          >
            <option value="">— выберите клиента —</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || c.company || c.email || c.id}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <p className="err" style={{ marginTop: 12 }}>{error}</p>}
      {notice && <p className="muted" style={{ marginTop: 12 }}>{notice}</p>}

      {!clientId ? (
        <p className="muted" style={{ marginTop: 16 }}>Выберите клиента, чтобы увидеть его модули.</p>
      ) : busy && !modules.length ? (
        <p className="muted" style={{ marginTop: 16 }}>Загрузка…</p>
      ) : modules.length === 0 ? (
        <p className="muted" style={{ marginTop: 16 }}>У клиента нет модулей.</p>
      ) : (
        <div style={{ marginTop: 16, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))' }}>
          {modules.map((m) => (
            <article key={m.module_id} className="card">
              <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <strong>{m.product_title}</strong>
                <span className="muted">{m.status}</span>
              </div>
              <p className="muted" style={{ marginTop: 4 }}>
                {m.project_title || '—'} · {m.product_type}
                {m.period_end ? ' · до ' + fmt(m.period_end) : ''}
                {m.credits.total_left > 0 ? ' · кредитов: ' + m.credits.total_left : ''}
              </p>

              {m.project_id && (
                <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
                  <input
                    defaultValue={m.project_title || ''}
                    aria-label="Название проекта"
                    onBlur={(e) => {
                      const v = e.target.value.trim()
                      if (v && v !== (m.project_title || '')) {
                        void call('project_rename', { project_id: m.project_id, title: v }, 'Проект переименован')
                      }
                    }}
                    style={{ flex: '1 1 160px' }}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      void call(
                        m.status === 'paused' ? 'module_resume' : 'module_pause',
                        { project_id: m.project_id },
                        m.status === 'paused' ? 'Модуль возобновлён' : 'Модуль приостановлен',
                      )
                    }
                  >
                    {m.status === 'paused' ? 'Возобновить' : 'Пауза'}
                  </button>
                  {periodIdOf(m) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        const n = Number(window.prompt('На сколько месяцев продлить период?', '1'))
                        if (Number.isInteger(n) && n > 0) {
                          void call('period_extend', { period_id: periodIdOf(m), months: n }, 'Период продлён')
                        }
                      }}
                    >
                      Продлить
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const n = Number(window.prompt('Сколько кредитов начислить?', '1000'))
                      if (Number.isInteger(n) && n > 0) {
                        void call('credits_grant', { client_id: clientId, project_id: m.project_id, credits: n }, 'Кредиты начислены')
                      }
                    }}
                  >
                    + Кредиты
                  </button>
                </div>
              )}

              {m.documents.length > 0 && (
                <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
                  {m.documents.map((d) => (
                    <span key={d.id} className="row" style={{ gap: 6 }}>
                      <span className="muted">{d.number}</span>
                      <button type="button" className="btn" onClick={() => void call('document_requeue', { document_id: d.id }, 'Документ отправлен в очередь')}>
                        Отправить
                      </button>
                      <button type="button" className="btn" onClick={() => void call('document_void', { document_id: d.id }, 'Документ аннулирован')}>
                        Аннулировать
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
