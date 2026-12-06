import { Fragment, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { clientTitle, fmtDate } from '../types'

// Технические ошибки Sale AI-агента (crm.sale_agent_errors, миграция 0051).
// Клиенту этот раздел не показывается никогда — только админка.
type ErrRow = {
  id: string
  created_at: string
  level: string
  scope: string
  code: string | null
  message: string | null
  client_id: string | null
  agent_id: string | null
  meta: Record<string, unknown> | null
}
type ClientRow = { id: string; name: string | null; tg_username: string | null; phone: string | null; email: string | null }

const LIMIT = 200
const LEVELS: [string, string][] = [['', 'Все уровни'], ['error', 'Ошибка'], ['warning', 'Предупреждение'], ['info', 'Инфо']]
const LEVEL_LABEL: Record<string, string> = { error: 'ошибка', warning: 'предупреждение', info: 'инфо' }
const LEVEL_CHIP: Record<string, string> = { error: 'red', warning: 'amber', info: 'blue' }

export default function TechErrorsPage() {
  const [sp, setSp] = useSearchParams()
  const level = sp.get('level') ?? ''
  const scope = sp.get('scope') ?? ''
  const clientId = sp.get('client') ?? ''
  const agentId = sp.get('agent') ?? ''
  const from = sp.get('from') ?? ''
  const to = sp.get('to') ?? ''

  const [rows, setRows] = useState<ErrRow[] | null>(null)
  const [note, setNote] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [clients, setClients] = useState<Map<string, ClientRow>>(new Map())
  // Поле scope печатается локально и уезжает в адрес с задержкой, чтобы не дёргать сервер на каждую букву.
  const [scopeDraft, setScopeDraft] = useState(scope)

  const patch = (p: Record<string, string>) => {
    const next = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(p)) { if (v) next.set(k, v); else next.delete(k) }
    setSp(next, { replace: true })
  }

  useEffect(() => {
    const t = setTimeout(() => { if (scopeDraft.trim() !== scope) patch({ scope: scopeDraft.trim() }) }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeDraft])

  useEffect(() => {
    let alive = true
    setRows(null)
    setNote('')
    // Лимит 200: журнал технический, старые записи ищутся фильтрами, а не листанием.
    let q = supabase.from('sale_agent_errors')
      .select('id, created_at, level, scope, code, message, client_id, agent_id, meta')
      .order('created_at', { ascending: false })
      .limit(LIMIT)
    if (level) q = q.eq('level', level)
    if (clientId) q = q.eq('client_id', clientId)
    if (agentId) q = q.eq('agent_id', agentId)
    if (scope) q = q.ilike('scope', `%${scope}%`)
    if (from) q = q.gte('created_at', from + 'T00:00:00')
    if (to) q = q.lte('created_at', to + 'T23:59:59.999')
    q.then(({ data, error: e }) => {
      if (!alive) return
      if (e) {
        // Миграция может быть ещё не применена: пустой журнал, а не падение страницы.
        setRows([])
        setNote('Журнал ошибок недоступен: возможно, миграция 0051_sale_agent_module ещё не применена.')
        return
      }
      setRows((data ?? []) as ErrRow[])
    })
    return () => { alive = false }
  }, [level, scope, clientId, agentId, from, to])

  // Имена клиентов для ссылок в таблице — одним запросом на все встреченные client_id.
  useEffect(() => {
    const ids = [...new Set((rows ?? []).map((r) => r.client_id).filter((x): x is string => !!x))]
    if (ids.length === 0) return
    let alive = true
    supabase.from('clients').select('id, name, tg_username, phone, email').in('id', ids)
      .then(({ data, error: e }) => {
        if (!alive || e) return
        const m = new Map<string, ClientRow>()
        for (const c of (data ?? []) as ClientRow[]) m.set(c.id, c)
        setClients(m)
      })
    return () => { alive = false }
  }, [rows])

  const clientLabel = (id: string) => {
    const c = clients.get(id)
    return c ? clientTitle(c) : `${id.slice(0, 8)}…`
  }
  const toggleMeta = (id: string) => setOpen((s) => {
    const next = new Set(s)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const filtersOn = !!(level || scope || clientId || agentId || from || to)
  const reset = () => { setScopeDraft(''); setSp(new URLSearchParams(), { replace: true }) }
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="wrap">
      <h1 className="h1">Ошибки Sale AI-агента {rows && <span className="chip">{rows.length}{rows.length >= LIMIT ? '+' : ''}</span>}</h1>
      <p className="hint">Технический журнал модуля агента. Клиент этих ошибок не видит — раздел только для администраторов.</p>

      <div className="card">
        <div className="grid2">
          <div className="fld"><label>Уровень</label>
            <select value={level} onChange={(e) => patch({ level: e.target.value })}>
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="fld"><label>Scope</label>
            <input value={scopeDraft} onChange={(e) => setScopeDraft(e.target.value)} placeholder="например delivery, charge, widget" />
          </div>
          <div className="fld"><label>С даты</label>
            <input type="date" value={from} max={to || today} onChange={(e) => patch({ from: e.target.value })} />
          </div>
          <div className="fld"><label>По дату</label>
            <input type="date" value={to} min={from} max={today} onChange={(e) => patch({ to: e.target.value })} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={reset} disabled={!filtersOn && !scopeDraft.trim()}>Сбросить фильтры</button>
          {level && <span className="chip">уровень: {LEVEL_LABEL[level] ?? level}</span>}
          {scope && <span className="chip">scope: {scope}</span>}
          {clientId && <span className="chip">клиент: {clientLabel(clientId)}</span>}
          {agentId && <span className="chip">агент: {agentId.slice(0, 8)}…</span>}
          {from && <span className="chip">с {from}</span>}
          {to && <span className="chip">по {to}</span>}
        </div>
        {clientId && (
          <div className="row" style={{ marginTop: 8 }}>
            <Link className="btn" to={`/clients/${clientId}`}>Открыть карточку клиента</Link>
            <button className="btn" onClick={() => patch({ client: '' })}>Только по клиенту — убрать</button>
          </div>
        )}
      </div>

      {note && <div className="hint">{note}</div>}
      {rows === null && <div className="empty">Загрузка…</div>}
      {rows !== null && rows.length === 0 && !note && (
        <div className="empty">{filtersOn ? 'По выбранным фильтрам ошибок нет.' : 'Ошибок нет — журнал пуст.'}</div>
      )}
      {rows !== null && rows.length > 0 && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr><th>Время</th><th>Уровень</th><th>Scope</th><th>Код</th><th>Сообщение</th><th>Клиент</th><th>Агент</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.created_at)}</td>
                    <td><span className={`chip ${LEVEL_CHIP[r.level] ?? ''}`}>{LEVEL_LABEL[r.level] ?? r.level}</span></td>
                    <td><code>{r.scope}</code></td>
                    <td>{r.code ? <code>{r.code}</code> : '—'}</td>
                    <td style={{ maxWidth: 340, wordBreak: 'break-word' }}>{r.message || '—'}</td>
                    <td>{r.client_id ? <Link to={`/clients/${r.client_id}`}>{clientLabel(r.client_id)}</Link> : '—'}</td>
                    <td>{r.agent_id ? <span className="hint" title={r.agent_id}>{r.agent_id.slice(0, 8)}…</span> : '—'}</td>
                    <td>
                      <button className="btn" aria-expanded={open.has(r.id)} onClick={() => toggleMeta(r.id)}>
                        {open.has(r.id) ? 'Скрыть meta' : 'meta'}
                      </button>
                    </td>
                  </tr>
                  {open.has(r.id) && (
                    <tr>
                      <td colSpan={8}>
                        <pre className="note" style={{ margin: 0, overflowX: 'auto', fontSize: 'var(--fs-xs)' }}>{JSON.stringify(r.meta ?? {}, null, 2)}</pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows !== null && rows.length >= LIMIT && (
        <div className="hint">Показаны последние {LIMIT} записей — сузьте фильтры, чтобы увидеть более старые.</div>
      )}
    </div>
  )
}
