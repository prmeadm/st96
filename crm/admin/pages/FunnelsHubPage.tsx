// Воронки и Шаблоны — один раздел с двумя вкладками: шаблоны сообщений и писем
// живут рядом с воронками, которые их используют.
import { useSearchParams } from 'react-router-dom'
import FunnelsPage from './FunnelsPage'
import TemplatesPage from './TemplatesPage'
import './crm.css'

type Tab = 'funnels' | 'templates'

const TABS: [Tab, string][] = [
  ['funnels', 'Воронки'],
  ['templates', 'Шаблоны'],
]

export default function FunnelsHubPage() {
  const [sp, setSp] = useSearchParams()
  const raw = sp.get('tab') as Tab | null
  const tab: Tab = raw && TABS.some(([k]) => k === raw) ? raw : 'funnels'
  const go = (t: Tab) => {
    const next = new URLSearchParams(sp)
    next.set('tab', t)
    setSp(next, { replace: true })
  }

  return (
    <div className="wrap">
      <h1 className="h1">Воронки</h1>
      <div className="tabs" role="tablist" aria-label="Разделы">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'funnels' ? <FunnelsPage embedded /> : <TemplatesPage embedded />}
    </div>
  )
}
