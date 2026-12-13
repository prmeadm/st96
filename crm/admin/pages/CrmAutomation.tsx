// Автоматизация CRM: роботы на события канбана. Настроил один раз — дальше работает сервер:
// новая заявка/запись двигается по стадиям, администратор получает уведомление в Telegram,
// в таймлайн добавляется заметка, клиенту ставится тег.
// Доступны только уже существующие механизмы платформы (Telegram-уведомления, стадии, заметки, теги).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { SERVICES, SOURCES, STATUSES, fmtDate } from '../types'
import { Icon } from '../ui/Icon'
import './crm.css'
import './leads.css'

type Trigger = 'lead_created' | 'booking_created' | 'stage_changed'
type Cond = { source?: string[]; service?: string[]; status_from?: string[]; status_to?: string[]; min_amount?: number }
type Action = { type: 'set_status'; status: string } | { type: 'tg_notify'; text?: string } | { type: 'add_note'; text?: string } | { type: 'assign_tag'; tag?: string }
type Rule = {
  id: string
  name: string
  enabled: boolean
  trigger: Trigger
  conditions: Cond
  actions: Action[]
  sort: number
  runs: number
  last_run_at: string | null
}
type LogRow = { id: string; rule_id: string | null; trigger: string; status: string; error: string | null; created_at: string }

const TRIGGERS: [Trigger, string][] = [
  ['lead_created', 'Новая заявка'],
  ['booking_created', 'Новая запись'],
  ['stage_changed', 'Смена стадии'],
]
const TRIGGER_LABEL = Object.fromEntries(TRIGGERS) as Record<string, string>
const ACTION_LABEL: Record<string, string> = {
  set_status: 'Сменить стадию',
  tg_notify: 'Уведомить в Telegram',
  add_note: 'Добавить заметку',
  assign_tag: 'Поставить тег клиенту',
}
const ACTION_TYPES = Object.keys(ACTION_LABEL) as Action['type'][]

const blank = (): Rule => ({
  id: '',
  name: '',
  enabled: true,
  trigger: 'lead_created',
  conditions: {},
  actions: [{ type: 'tg_notify', text: '' }],
  sort: 0,
  runs: 0,
  last_run_at: null,
})

const condText = (c: Cond): string[] => {
  const out: string[] = []
  if (c.source?.length) out.push('источник: ' + c.source.map((s) => SOURCES[s] ?? s).join(', '))
  if (c.service?.length) out.push('услуга: ' + c.service.map((s) => SERVICES[s] ?? s).join(', '))
  if (c.status_from?.length) out.push('было: ' + c.status_from.map((s) => STATUSES[s as keyof typeof STATUSES] ?? s).join(', '))
  if (c.status_to?.length) out.push('стало: ' + c.status_to.map((s) => STATUSES[s as keyof typeof STATUSES] ?? s).join(', '))
  if (c.min_amount) out.push('сумма от ' + c.min_amount.toLocaleString('ru-RU') + ' BYN')
  return out
}

export default function CrmAutomation() {
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [log, setLog] = useState<LogRow[]>([])
  const [draft, setDraft] = useState<Rule | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    const [r, l] = await Promise.all([
      supabase.from('crm_automation_rules').select('*').order('sort', { ascending: true }),
      supabase.from('crm_automation_log').select('id, rule_id, trigger, status, error, created_at').order('created_at', { ascending: false }).limit(15),
    ])
    if (r.error) setError('Не удалось загрузить правила: возможно, миграция 0067 ещё не применена.')
    else setRules((r.data ?? []) as Rule[])
    if (!l.error) setLog((l.data ?? []) as LogRow[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const names = useMemo(() => new Map((rules ?? []).map((r) => [r.id, r.name])), [rules])

  const save = async () => {
    if (!draft) return
    if (!draft.name.trim()) return setError('Назовите правило')
    if (!draft.actions.length) return setError('Добавьте хотя бы одно действие')
    setBusy(true)
    setError('')
    setNotice('')
    const row = {
      name: draft.name.trim(),
      enabled: draft.enabled,
      trigger: draft.trigger,
      conditions: draft.conditions,
      actions: draft.actions,
      sort: draft.sort || 0,
    }
    const q = draft.id
      ? supabase.from('crm_automation_rules').update(row).eq('id', draft.id)
      : supabase.from('crm_automation_rules').insert(row)
    const { error: e } = await q
    setBusy(false)
    if (e) return setError('Не удалось сохранить правило')
    setDraft(null)
    setNotice('Правило сохранено')
    await load()
  }

  const toggle = async (r: Rule) => {
    const { error: e } = await supabase.from('crm_automation_rules').update({ enabled: !r.enabled }).eq('id', r.id)
    if (e) return setError('Не удалось переключить правило')
    setRules((rows) => (rows ? rows.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)) : rows))
  }

  const remove = async (r: Rule) => {
    if (!window.confirm(`Удалить правило «${r.name}»?`)) return
    const { error: e } = await supabase.from('crm_automation_rules').delete().eq('id', r.id)
    if (e) return setError('Не удалось удалить правило')
    setRules((rows) => (rows ? rows.filter((x) => x.id !== r.id) : rows))
  }

  const up = (patch: Partial<Rule>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const upCond = (patch: Partial<Cond>) => setDraft((d) => (d ? { ...d, conditions: { ...d.conditions, ...patch } } : d))
  const toggleIn = (key: 'source' | 'service' | 'status_from' | 'status_to', v: string) =>
    setDraft((d) => {
      if (!d) return d
      const cur = d.conditions[key] ?? []
      const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]
      return { ...d, conditions: { ...d.conditions, [key]: next } }
    })

  const setAction = (i: number, a: Action) =>
    setDraft((d) => (d ? { ...d, actions: d.actions.map((x, j) => (j === i ? a : x)) } : d))
  const removeAction = (i: number) => setDraft((d) => (d ? { ...d, actions: d.actions.filter((_, j) => j !== i) } : d))
  const addAction = () => setDraft((d) => (d ? { ...d, actions: [...d.actions, { type: 'set_status', status: 'in_progress' }] } : d))

  const changeType = (i: number, type: Action['type']) => {
    const next: Action = type === 'set_status' ? { type, status: 'in_progress' } : type === 'assign_tag' ? { type, tag: '' } : { type, text: '' }
    setAction(i, next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card">
        <div className="row">
          <div>
            <h3 style={{ margin: 0 }}>Роботы CRM</h3>
            <div className="hint">Правило = событие + условия + действия. Например: «новая заявка с сайта → уведомить в Telegram и поставить стадию В работе».</div>
          </div>
          <span className="sp" />
          <button type="button" className="btn primary" onClick={() => setDraft(blank())}><Icon name="plus" size={18} />Новое правило</button>
        </div>
      </div>

      {error && <div className="err" role="alert">{error}</div>}
      {notice && <div className="hint" role="status">{notice}</div>}
      {rules === null && !error && <div className="empty">Загрузка…</div>}
      {rules && rules.length === 0 && (
        <div className="empty">Правил нет. Заявки и записи попадают в «Новую заявку» и ждут администратора.</div>
      )}

      {rules && rules.length > 0 && (
        <div className="card">
          {rules.map((r) => (
            <div className="rule" key={r.id}>
              <div>
                <div className="row">
                  <b>{r.name}</b>
                  <span className="chip blue">{TRIGGER_LABEL[r.trigger] ?? r.trigger}</span>
                  <span className={`chip ${r.enabled ? 'green' : ''}`}>{r.enabled ? 'включено' : 'выключено'}</span>
                  {r.runs > 0 && <span className="chip">{r.runs} срабатываний</span>}
                  {r.last_run_at && <span className="hint">последний раз {fmtDate(r.last_run_at)}</span>}
                </div>
                <div className="rule-cond">{condText(r.conditions).join(' · ') || 'без условий'}</div>
                <div className="rule-acts">
                  {r.actions.map((a, i) => (
                    <span key={i} className="chip">
                      {ACTION_LABEL[a.type] ?? a.type}
                      {a.type === 'set_status' ? ': ' + (STATUSES[a.status as keyof typeof STATUSES] ?? a.status) : ''}
                      {a.type === 'assign_tag' && a.tag ? ': ' + a.tag : ''}
                    </span>
                  ))}
                </div>
              </div>
              <div className="row" style={{ alignSelf: 'start' }}>
                <button type="button" className="btn" onClick={() => void toggle(r)}>{r.enabled ? 'Выключить' : 'Включить'}</button>
                <button type="button" className="btn" onClick={() => setDraft(JSON.parse(JSON.stringify(r)) as Rule)}>Изменить</button>
                <button type="button" className="btn danger" onClick={() => void remove(r)}>Удалить</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {log.length > 0 && (
        <div className="card">
          <h3>Последние срабатывания</h3>
          <div className="recent-list">
            <div className="recent-row hint"><span>Правило</span><span>Событие</span><span>Статус</span><span>Когда</span></div>
            {log.map((l) => (
              <div className="recent-row" key={l.id}>
                <span>{l.rule_id ? names.get(l.rule_id) ?? '—' : '—'}</span>
                <span>{TRIGGER_LABEL[l.trigger] ?? l.trigger}</span>
                <span className={`chip ${l.status === 'ok' ? 'green' : 'red'}`}>{l.status === 'ok' ? 'сработало' : 'ошибка'}</span>
                <span>{fmtDate(l.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {draft && (
        <div className="lx-ov" onClick={() => setDraft(null)}>
          <div className="lx-modal" role="dialog" aria-modal="true" aria-label="Правило автоматизации" onClick={(e) => e.stopPropagation()} style={{ width: 'min(760px, 100%)' }}>
            <div className="lx-h">
              <b>{draft.id ? 'Изменить правило' : 'Новое правило'}</b>
              <span className="sp" />
              <button type="button" className="x" onClick={() => setDraft(null)} aria-label="Закрыть"><Icon name="close" size={18} /></button>
            </div>
            <div className="lx-b">
              <div className="sam-grid">
                <div className="fld"><label>Название</label><input value={draft.name} onChange={(e) => up({ name: e.target.value })} placeholder="Например: новая заявка с сайта" /></div>
                <div className="fld"><label>Когда</label>
                  <select value={draft.trigger} onChange={(e) => up({ trigger: e.target.value as Trigger, conditions: {} })}>
                    {TRIGGERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </div>
                <label className="fld" style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end', paddingBottom: 9 }}>
                  <input type="checkbox" style={{ width: 'auto' }} checked={draft.enabled} onChange={(e) => up({ enabled: e.target.checked })} />Включено
                </label>
              </div>

              <section className="sam-section">
                <h4>Условия (пусто = без ограничения)</h4>
                <div className="fld"><label>Источник заявки</label>
                  <div className="chips">{Object.entries(SOURCES).map(([k, l]) => (
                    <button type="button" key={k} className={draft.conditions.source?.includes(k) ? 'on' : ''} onClick={() => toggleIn('source', k)}>{l}</button>
                  ))}</div>
                </div>
                <div className="fld" style={{ marginTop: 8 }}><label>Услуга</label>
                  <div className="chips">{Object.entries(SERVICES).map(([k, l]) => (
                    <button type="button" key={k} className={draft.conditions.service?.includes(k) ? 'on' : ''} onClick={() => toggleIn('service', k)}>{l}</button>
                  ))}</div>
                </div>
                {draft.trigger === 'stage_changed' && (
                  <div className="sam-grid" style={{ marginTop: 8 }}>
                    <div className="fld"><label>Было на стадии</label>
                      <div className="chips">{Object.entries(STATUSES).map(([k, l]) => (
                        <button type="button" key={k} className={draft.conditions.status_from?.includes(k) ? 'on' : ''} onClick={() => toggleIn('status_from', k)}>{l}</button>
                      ))}</div>
                    </div>
                    <div className="fld"><label>Стало на стадии</label>
                      <div className="chips">{Object.entries(STATUSES).map(([k, l]) => (
                        <button type="button" key={k} className={draft.conditions.status_to?.includes(k) ? 'on' : ''} onClick={() => toggleIn('status_to', k)}>{l}</button>
                      ))}</div>
                    </div>
                  </div>
                )}
                <div className="fld" style={{ marginTop: 8, maxWidth: 240 }}><label>Сумма заявки от, BYN</label>
                  <input type="number" min={0} value={draft.conditions.min_amount || ''} onChange={(e) => upCond({ min_amount: Math.max(0, Number(e.target.value) || 0) })} />
                </div>
              </section>

              <section className="sam-section">
                <h4>Действия</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {draft.actions.map((a, i) => (
                    <div className="act-row" key={i}>
                      <select value={a.type} onChange={(e) => changeType(i, e.target.value as Action['type'])} aria-label="Тип действия">
                        {ACTION_TYPES.map((t) => <option key={t} value={t}>{ACTION_LABEL[t]}</option>)}
                      </select>
                      {a.type === 'set_status' && (
                        <select value={a.status} onChange={(e) => setAction(i, { type: 'set_status', status: e.target.value })} aria-label="Стадия">
                          {Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      )}
                      {(a.type === 'tg_notify' || a.type === 'add_note') && (
                        <input value={a.text ?? ''} onChange={(e) => setAction(i, { type: a.type, text: e.target.value })} placeholder={a.type === 'tg_notify' ? 'Текст уведомления (можно пусто — пришлём карточку)' : 'Текст заметки'} />
                      )}
                      {a.type === 'assign_tag' && (
                        <input value={a.tag ?? ''} onChange={(e) => setAction(i, { type: 'assign_tag', tag: e.target.value })} placeholder="Название тега" />
                      )}
                      <button type="button" className="btn" onClick={() => removeAction(i)} aria-label="Убрать действие"><Icon name="trash" size={16} /></button>
                    </div>
                  ))}
                </div>
                <button type="button" className="btn" style={{ marginTop: 8 }} onClick={addAction}><Icon name="plus" size={16} />Ещё действие</button>
              </section>

              <div className="row">
                <span className="sp" />
                <button type="button" className="btn" onClick={() => setDraft(null)}>Отмена</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
