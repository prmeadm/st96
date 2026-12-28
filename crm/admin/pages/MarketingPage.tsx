import { useState } from 'react'
import { supabase } from '../supabase'
import { Icon } from '../ui/Icon'
import { useAuth } from '../auth'
import { useTable } from './support/shared'

type Tab = 'discounts'
const TABS: { id: Tab; label: string }[] = [{ id: 'discounts', label: 'Скидки' }]

type DiscountKind = 'percent' | 'amount'
type DiscountScope = 'all' | 'packages' | 'catalog'

type DiscountRecord = {
  id: string
  title: string
  kind: DiscountKind
  value: number
  scope: DiscountScope
  package_ids: string[] | null
  catalog_item_ids: string[] | null
  starts_at: string
  ends_at: string | null
  is_active: boolean
  created_at?: string
}

type PackageOption = { id: string; title: string; code: string; price: number | null; kind: string | null }
type CatalogOption = { id: string; title: string; kind: string; price: number | null; active: boolean }

type DiscountForm = {
  title: string
  kind: DiscountKind
  value: string
  scope: DiscountScope
  package_ids: string[]
  catalog_item_ids: string[]
  starts_at: string
  ends_at: string
  is_active: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')
/** ISO → значение для <input type="datetime-local"> в локальном времени админа. */
const toInput = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}
const fromInput = (v: string): string | null => {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const fmtDateTime = (iso: string | null) => (!iso ? 'бессрочно' : new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))

const blankForm = (): DiscountForm => ({
  title: '',
  kind: 'percent',
  value: '',
  scope: 'packages',
  package_ids: [],
  catalog_item_ids: [],
  starts_at: toInput(new Date().toISOString()),
  ends_at: '',
  is_active: true,
})

function DiscountsTab() {
  const { rows, error, reload } = useTable<DiscountRecord>('discounts', 'created_at')
  const { rows: packages } = useTable<PackageOption>('packages', 'sort_order')
  const { rows: catalog } = useTable<CatalogOption>('catalog_items', 'sort')
  const [editing, setEditing] = useState<DiscountRecord | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<DiscountForm>(blankForm)
  const [msg, setMsg] = useState('')

  const openCreate = () => { setEditing(null); setCreating(true); setForm(blankForm()); setMsg('') }
  const openEdit = (d: DiscountRecord) => {
    setEditing(d); setCreating(false)
    setForm({
      title: d.title,
      kind: d.kind,
      value: String(d.value),
      scope: d.scope,
      package_ids: Array.isArray(d.package_ids) ? d.package_ids : [],
      catalog_item_ids: Array.isArray(d.catalog_item_ids) ? d.catalog_item_ids : [],
      starts_at: toInput(d.starts_at),
      ends_at: toInput(d.ends_at),
      is_active: d.is_active,
    })
    setMsg('')
  }
  const close = () => { setEditing(null); setCreating(false) }
  const toggleItem = (field: 'package_ids' | 'catalog_item_ids', id: string) => {
    setForm((f) => ({ ...f, [field]: f[field].includes(id) ? f[field].filter((x) => x !== id) : [...f[field], id] }))
  }

  const save = async () => {
    const title = form.title.trim()
    const val = Number(form.value.replace(',', '.'))
    if (!title) return setMsg('Укажите название акции')
    if (!Number.isFinite(val) || val <= 0) return setMsg('Укажите размер скидки больше нуля')
    if (form.kind === 'percent' && val > 100) return setMsg('Скидка в процентах не может быть больше 100')
    if (form.scope === 'packages' && !form.package_ids.length) return setMsg('Выберите хотя бы один пакет')
    if (form.scope === 'catalog' && !form.catalog_item_ids.length) return setMsg('Выберите хотя бы один товар или услугу')
    const startsAt = fromInput(form.starts_at) ?? new Date().toISOString()
    const endsAt = fromInput(form.ends_at)
    if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return setMsg('Дата окончания должна быть позже даты начала')
    const row = {
      title,
      kind: form.kind,
      value: val,
      scope: form.scope,
      package_ids: form.scope === 'packages' ? form.package_ids : [],
      catalog_item_ids: form.scope === 'catalog' ? form.catalog_item_ids : [],
      starts_at: startsAt,
      ends_at: endsAt,
      is_active: form.is_active,
    }
    const { error: e } = editing ? await supabase.from('discounts').update(row).eq('id', editing.id) : await supabase.from('discounts').insert(row)
    if (e) return setMsg('Не удалось сохранить')
    close()
    setMsg('Сохранено')
    reload()
  }
  const toggle = async (d: DiscountRecord) => {
    await supabase.from('discounts').update({ is_active: !d.is_active }).eq('id', d.id)
    reload()
  }
  const remove = async (d: DiscountRecord) => {
    if (!window.confirm('Удалить скидку «' + d.title + '»?')) return
    await supabase.from('discounts').delete().eq('id', d.id)
    reload()
  }

  const statusOf = (d: DiscountRecord, now: number) => {
    if (!d.is_active) return { label: 'выключена', cls: 'chip red' }
    if (d.starts_at && Date.parse(d.starts_at) > now) return { label: 'запланирована', cls: 'chip' }
    if (d.ends_at && Date.parse(d.ends_at) <= now) return { label: 'истекла', cls: 'chip red' }
    return { label: 'активна', cls: 'chip' }
  }
  const scopeLabel = (d: DiscountRecord) => {
    if (d.scope === 'all') return 'Все товары и услуги'
    const ids = d.scope === 'packages' ? d.package_ids ?? [] : d.catalog_item_ids ?? []
    const source = d.scope === 'packages' ? packages ?? [] : catalog ?? []
    const names = ids.map((id) => source.find((x) => x.id === id)?.title).filter((x): x is string => !!x)
    const kind = d.scope === 'packages' ? 'Пакеты' : 'Товары и услуги'
    if (!names.length) return kind + ': —'
    return kind + ': ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '')
  }
  const valueLabel = (d: DiscountRecord) => (d.kind === 'percent' ? '−' + Number(d.value) + '%' : '−' + Number(d.value) + ' BYN')
  const sorted = rows ? [...rows].sort((a, b) => (b.starts_at || '').localeCompare(a.starts_at || '')) : null
  const nowMs = Date.now()

  return (
    <div className="card">
      <div className="row">
        <h3 style={{ margin: 0 }}>Скидки и акции</h3>
        <span className="sp" />
        <button className="btn primary" onClick={openCreate}><Icon name="plus" size={18} />Новая скидка</button>
      </div>
      <div className="hint" style={{ marginTop: 6 }}>Скидка действует в указанные даты на выбранные пакеты, товары и услуги — на сайте и в биллинге. После окончания цены возвращаются к базовым.</div>
      {msg && <div className="hint" role="status" style={{ marginTop: 6 }}>{msg}</div>}
      {error && <div className="hint" role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {sorted === null ? <div className="hint">Загрузка…</div> : sorted.length === 0 ? (
        <div className="hint" style={{ marginTop: 10 }}>Скидок пока нет.</div>
      ) : (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {sorted.map((d) => {
            const st = statusOf(d, nowMs)
            return (
              <div key={d.id} className="item" style={{ boxShadow: 'none' }}>
                <div className="row">
                  <b>{d.title}</b>
                  <span className="chip">{valueLabel(d)}</span>
                  <span className={st.cls}>{st.label}</span>
                  <span className="sp" />
                  <span className="hint">{scopeLabel(d)}</span>
                  <span className="hint">· {fmtDateTime(d.starts_at)} — {fmtDateTime(d.ends_at)}</span>
                  <button className="ibtn" title={d.is_active ? 'Выключить' : 'Включить'} aria-label={d.is_active ? 'Выключить' : 'Включить'} onClick={() => void toggle(d)}><Icon name={d.is_active ? 'stop' : 'play'} size={18} /></button>
                  <button className="ibtn" title="Редактировать" aria-label="Редактировать" onClick={() => openEdit(d)}><Icon name="edit" size={18} /></button>
                  <button className="ibtn" title="Удалить" aria-label="Удалить" onClick={() => void remove(d)}><Icon name="trash" size={18} /></button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {(editing || creating) && (
        <div className="lx-ov" onClick={close}>
          <div className="lx-modal" role="dialog" aria-modal="true" aria-label="Скидка" onClick={(e) => e.stopPropagation()}>
            <div className="lx-h"><b>{creating ? 'Новая скидка' : 'Скидка'}</b><span className="sp" /><button type="button" className="x" onClick={close} aria-label="Закрыть"><Icon name="close" size={18} /></button></div>
            <div className="lx-b">
              {msg && <div className="hint" role="alert" style={{ marginBottom: 8 }}>{msg}</div>}
              <div className="lx-grid">
                <div className="fld lx-wide"><label>Название акции</label><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Новогодние скидки" /></div>
                <div className="fld"><label>Размер скидки</label><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as DiscountKind })}><option value="percent">Процент (%)</option><option value="amount">Сумма (BYN)</option></select></div>
                <div className="fld"><label>{form.kind === 'percent' ? 'Скидка, %' : 'Скидка, BYN'}</label><input value={form.value} inputMode="decimal" onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder={form.kind === 'percent' ? '27' : '50'} /></div>
                <div className="fld lx-wide"><label>На что распространяется</label>
                  <select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as DiscountScope })}>
                    <option value="packages">Выбранные пакеты</option>
                    <option value="catalog">Выбранные товары и услуги каталога</option>
                    <option value="all">Все товары и услуги</option>
                  </select>
                </div>
                {form.scope === 'packages' && (
                  <div className="fld lx-wide">
                    <label>Пакеты</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto', border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, padding: 8 }}>
                      {(packages ?? []).map((p) => (
                        <label key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexDirection: 'row' }}>
                          <input type="checkbox" checked={form.package_ids.includes(p.id)} onChange={() => toggleItem('package_ids', p.id)} />
                          <span>{p.title} <span className="hint">· {p.code}{p.price != null ? ' · ' + p.price + ' BYN' : ''}</span></span>
                        </label>
                      ))}
                      {packages !== null && packages.length === 0 && <span className="hint">Пакетов нет</span>}
                    </div>
                  </div>
                )}
                {form.scope === 'catalog' && (
                  <div className="fld lx-wide">
                    <label>Товары и услуги каталога</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto', border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, padding: 8 }}>
                      {(catalog ?? []).map((c) => (
                        <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexDirection: 'row' }}>
                          <input type="checkbox" checked={form.catalog_item_ids.includes(c.id)} onChange={() => toggleItem('catalog_item_ids', c.id)} />
                          <span>{c.title} <span className="hint">· {c.kind === 'product' ? 'товар' : 'услуга'}{c.price != null ? ' · ' + c.price + ' BYN' : ''}{!c.active ? ' · выключен' : ''}</span></span>
                        </label>
                      ))}
                      {catalog !== null && catalog.length === 0 && <span className="hint">Каталог пуст</span>}
                    </div>
                  </div>
                )}
                <div className="fld"><label>Действует с</label><input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></div>
                <div className="fld"><label>Действует до (пусто — бессрочно)</label><input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></div>
                <label className="fld lx-wide" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /><span>Скидка активна</span></label>
              </div>
            </div>
            <div className="lx-f"><button className="btn" onClick={close}>Отмена</button><span className="sp" /><button className="btn primary" onClick={() => void save()}>Сохранить</button></div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function MarketingPage() {
  const { email } = useAuth()
  const [tab, setTab] = useState<Tab>('discounts')
  return (
    <div className="wrap">
      <h1 className="h1">Маркетинг <span className="hint" style={{ fontWeight: 400, fontSize: 14 }}>{email}</span></h1>
      <div className="row" style={{ gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'btn primary' : 'btn'} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'discounts' && <DiscountsTab />}
    </div>
  )
}
