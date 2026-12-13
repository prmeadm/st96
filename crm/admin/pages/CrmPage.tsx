// CRM: Клиенты, Заявки, Запись и Автоматизация в одном разделе.
// Заявки по умолчанию — канбан (как в Битрикс24), список доступен переключателем.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ClientsPage from './ClientsPage'
import LeadsPage from './LeadsPage'
import BookingPage from './BookingPage'
import Kanban from './Kanban'
import CrmAutomation from './CrmAutomation'
import './crm.css'
import './leads.css'

type Tab = 'clients' | 'leads' | 'booking' | 'automation'

const TABS: [Tab, string][] = [
  ['leads', 'Заявки'],
  ['clients', 'Клиенты'],
  ['booking', 'Запись'],
  ['automation', 'Автоматизация'],
]

export default function CrmPage() {
  const [sp, setSp] = useSearchParams()
  const raw = sp.get('tab') as Tab | null
  const tab: Tab = raw && TABS.some(([k]) => k === raw) ? raw : 'leads'
  const [view, setView] = useState<'kanban' | 'list'>('kanban')

  const go = (t: Tab) => {
    const next = new URLSearchParams(sp)
    next.set('tab', t)
    setSp(next, { replace: true })
  }

  return (
    <div className="wrap">
      <h1 className="h1">CRM</h1>
      <div className="tabs" role="tablist" aria-label="Разделы CRM">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'leads' && (
        <>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <div className="chips" aria-label="Вид заявок">
              <button type="button" className={view === 'kanban' ? 'on' : ''} aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}>Канбан</button>
              <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>Список</button>
            </div>
          </div>
          {view === 'kanban' ? <Kanban onGoBooking={() => go('booking')} /> : <LeadsPage embedded />}
        </>
      )}

      {tab === 'clients' && <ClientsPage embedded />}
      {tab === 'booking' && <BookingPage embedded />}
      {tab === 'automation' && <CrmAutomation />}
    </div>
  )
}
