// Рассылки и письма — один раздел с двумя вкладками.
// Рассылки: сегмент клиентов (как в SendPulse) и отправка в Telegram.
// Письма: шаблоны писем платформы.
import { useSearchParams } from 'react-router-dom'
import BroadcastsPage from './BroadcastsPage'
import EmailsPage from './EmailsPage'
import './crm.css'

type Tab = 'broadcasts' | 'emails'

const TABS: [Tab, string][] = [
  ['broadcasts', 'Рассылки'],
  ['emails', 'Письма'],
]

export default function MessagingPage() {
  const [sp, setSp] = useSearchParams()
  const raw = sp.get('tab') as Tab | null
  const tab: Tab = raw && TABS.some(([k]) => k === raw) ? raw : 'broadcasts'
  const go = (t: Tab) => {
    const next = new URLSearchParams(sp)
    next.set('tab', t)
    setSp(next, { replace: true })
  }

  return (
    <div className="wrap">
      <h1 className="h1">Рассылки и письма</h1>
      <div className="tabs" role="tablist" aria-label="Разделы">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'broadcasts' ? <BroadcastsPage embedded /> : <EmailsPage embedded />}
    </div>
  )
}
