// Конструктор сегмента рассылки в стиле SendPulse: поле → оператор → значение,
// логика «все/любое», и отдельный список исключений. Сегмент сохраняется в broadcasts.segment.
import { Icon } from './Icon'
import { SEGMENT_FIELDS, SEGMENT_OPS, segmentOpLabel, type Segment, type SegmentField, type SegmentOp, type SegmentRule } from '../../server/broadcasts'

type Opt = [string, string][]

type Props = {
  segment: Segment
  onChange: (s: Segment) => void
  services: Opt
  interests: Opt
  tags: string[]
}

const FIELDS = Object.entries(SEGMENT_FIELDS) as [SegmentField, { label: string; kind: keyof typeof SEGMENT_OPS }][]

function valueControl(kind: string, field: SegmentField, value: string, set: (v: string) => void, opts: Props) {
  if (kind === 'date') return <input type="date" value={value} onChange={(e) => set(e.target.value)} aria-label="Значение" />
  if (kind === 'enum') {
    const list: Opt = field === 'language' ? [['ru', 'Русский'], ['en', 'English']] : field === 'client_kind' ? [['individual', 'Частное лицо'], ['legal', 'Юридическое лицо']] : []
    return (
      <select value={value} onChange={(e) => set(e.target.value)} aria-label="Значение">
        <option value="">— выберите —</option>
        {list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    )
  }
  if (kind === 'list') {
    const list: Opt = field === 'service' ? opts.services : field === 'interest' ? opts.interests : opts.tags.map((t) => [t, t])
    return (
      <select value={value} onChange={(e) => set(e.target.value)} aria-label="Значение">
        <option value="">— выберите —</option>
        {list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    )
  }
  return <input value={value} onChange={(e) => set(e.target.value)} placeholder="Значение" aria-label="Значение" />
}

function Rows({ rules, onChange, opts, emptyText }: { rules: SegmentRule[]; onChange: (r: SegmentRule[]) => void; opts: Props; emptyText: string }) {
  const up = (i: number, patch: Partial<SegmentRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const add = () => onChange([...rules, { field: 'service', op: 'equals', value: '' }])
  const del = (i: number) => onChange(rules.filter((_, j) => j !== i))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rules.length === 0 && <div className="hint">{emptyText}</div>}
      {rules.map((r, i) => {
        const kind = SEGMENT_FIELDS[r.field]?.kind ?? 'text'
        const ops = SEGMENT_OPS[kind] ?? SEGMENT_OPS.text
        const noValue = r.op === 'empty' || r.op === 'not_empty'
        return (
          <div key={i} className="row" style={{ gap: 6 }}>
            <select value={r.field} onChange={(e) => up(i, { field: e.target.value as SegmentField, value: '' })} style={{ width: 'auto' }} aria-label="Поле">
              {FIELDS.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select value={ops.includes(r.op) ? r.op : ops[0]} onChange={(e) => up(i, { op: e.target.value as SegmentOp })} style={{ width: 'auto' }} aria-label="Оператор">
              {ops.map((op) => <option key={op} value={op}>{segmentOpLabel(op)}</option>)}
            </select>
            {!noValue && <div style={{ flex: '1 1 180px', minWidth: 140 }}>{valueControl(kind, r.field, r.value ?? '', (v) => up(i, { value: v }), opts)}</div>}
            <span className="sp" />
            <button type="button" className="btn" onClick={() => del(i)} aria-label="Убрать условие"><Icon name="trash" size={16} /></button>
          </div>
        )
      })}
      <div><button type="button" className="btn" onClick={add}><Icon name="plus" size={16} />Добавить условие</button></div>
    </div>
  )
}

export function SegmentBuilder({ segment, onChange, services, interests, tags }: Props) {
  const rules = segment.rules ?? []
  const exclude = segment.exclude ?? []
  const match = segment.match ?? 'all'
  const set = (p: Partial<Segment>) => onChange({ ...segment, ...p })
  const opts: Props = { segment, onChange, services, interests, tags }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <span className="hint">Показывать клиентов, у которых:</span>
        <div className="chips" aria-label="Логика условий">
          <button type="button" className={match === 'all' ? 'on' : ''} aria-pressed={match === 'all'} onClick={() => set({ match: 'all' })}>все условия</button>
          <button type="button" className={match === 'any' ? 'on' : ''} aria-pressed={match === 'any'} onClick={() => set({ match: 'any' })}>любое условие</button>
        </div>
      </div>

      <Rows rules={rules} onChange={(r) => set({ rules: r })} opts={opts} emptyText="Условий нет — берём всех, кто дал согласие и не отписался." />

      <div>
        <div className="hint" style={{ marginBottom: 6 }}>Исключить из рассылки клиентов, у которых:</div>
        <Rows rules={exclude} onChange={(r) => set({ exclude: r })} opts={opts} emptyText="Исключений нет." />
      </div>
    </div>
  )
}

export default SegmentBuilder
