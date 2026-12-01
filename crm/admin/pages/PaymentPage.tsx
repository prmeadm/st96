import { useCallback, useEffect, useState } from 'react'
import { callApi } from '../api'
import { Icon } from '../ui/Icon'
import './payments.css'

type Cfg = Record<string, string>
type Data = {
  provider: string
  mode: 'test' | 'live'
  test: Cfg
  live: { configured: boolean; updated_at: string | null; updated_by: string | null; healthy: boolean; keys: string[] }
  secretConfigured: boolean
}

const TEST_FIELDS: [string, string][] = [
  ['merchant', 'Мерчант'],
  ['api_login', 'API-логин'],
  ['operator_login', 'Логин оператора'],
  ['password', 'Пароль'],
  ['api_base_url', 'Адрес API'],
  ['portal_url', 'Личный кабинет'],
  ['docs_url', 'Документация'],
]

const LIVE_FIELDS: [string, string, string][] = [
  ['api_base_url', 'Адрес API', 'https://…/payment/rest'],
  ['api_login', 'API-логин мерчанта', 'логин из боевого кабинета'],
  ['operator_login', 'Логин оператора', 'если выдан отдельно'],
  ['password', 'Пароль', 'пароль можно не заполнять при замене других полей'],
  ['merchant', 'Мерчант', 'название мерчанта в банке'],
  ['portal_url', 'Личный кабинет', 'https://…/mportal3/auth/login'],
  ['docs_url', 'Документация', 'https://…'],
]

const isLink = (v: string) => /^https?:\/\//.test(v)

function CopyBtn({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = value
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setDone(true)
    window.setTimeout(() => setDone(false), 1600)
  }
  return (
    <button type="button" className={`pay-copy${done ? ' done' : ''}`} onClick={copy}>
      {done ? 'Скопировано' : 'Копировать'}
    </button>
  )
}

/** Оплата: интернет-эквайринг. Тестовые доступы видны, боевые — только факт настройки. */
export default function PaymentPage() {
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [flash, setFlash] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [live, setLive] = useState<Cfg>({})
  const [liveForm, setLiveForm] = useState(false)
  // Список доступов и форма редактирования — не одновременно: карточка не должна дублировать данные
  const [testForm, setTestForm] = useState(false)

  const load = useCallback(async () => {
    const r = await callApi<Data>('/api/admin-payments', {})
    if (r.ok) {
      setData(r.data)
      setErr('')
    } else setErr(r.error)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (action: string, body: Record<string, unknown> = {}, done = 'Сохранено') => {
    setBusy(action)
    setFlash('')
    const r = await callApi<Record<string, unknown>>('/api/admin-payments?action=' + action, body)
    setBusy('')
    if (!r.ok) {
      setErr(r.error)
      return false
    }
    setErr('')
    setFlash(done)
    window.setTimeout(() => setFlash(''), 2500)
    await load()
    return true
  }

  const setMode = async (mode: 'test' | 'live') => {
    if (!data || data.mode === mode) return
    await run('set_mode', { mode }, mode === 'live' ? 'Включён боевой режим' : 'Включён тестовый режим')
  }

  const saveTest = async () => {
    if (!data) return
    await run('save_test', { config: data.test })
  }

  const saveLive = async () => {
    const cfg: Cfg = {}
    for (const [k] of LIVE_FIELDS) {
      const v = (live[k] || '').trim()
      if (v) cfg[k] = v
    }
    if (!Object.keys(cfg).length) {
      setErr('Заполните хотя бы одно поле боевых доступов')
      return
    }
    if (await run('save_live', { config: cfg }, 'Боевые доступы сохранены и зашифрованы')) {
      setLive({})
      setLiveForm(false)
    }
  }

  const clearLive = async () => {
    if (!window.confirm('Удалить боевые доступы? Режим вернётся в тестовый.')) return
    await run('clear_live', {}, 'Боевые доступы удалены')
    setLiveForm(true)
  }

  const editTest = (k: string, v: string) => setData((d) => (d ? { ...d, test: { ...d.test, [k]: v } } : d))

  if (err && !data) return <div className="wrap pay"><h1 className="h1">Оплата</h1><div className="err" role="alert">{err}</div></div>
  if (!data) return <div className="wrap pay"><h1 className="h1">Оплата</h1><div className="hint">Загружаю…</div></div>

  const liveReady = data.live.configured && data.live.healthy && data.secretConfigured
  // Без сохранённых боевых доступов сразу показываем форму — «заменять» пока нечего.
  const showLiveForm = liveForm || !data.live.configured

  return (
    <div className="wrap pay">
      <h1 className="h1">Оплата</h1>
      <div className="hint">Интернет-эквайринг: приём оплат от физических лиц. Здесь тестовые доступы банка и переключатель на боевой режим.</div>

      {err && <div className="err" role="alert">{err}</div>}
      {flash && <div className="pay-note ok" role="status"><Icon name="check" size={16} /><span>{flash}</span></div>}

      <section className="card">
        <h3>Режим работы</h3>
        <div className="pay-mode">
          <div className="pay-seg" role="group" aria-label="Режим оплаты">
            <button type="button" className={data.mode === 'test' ? 'on test' : ''} onClick={() => void setMode('test')} disabled={busy === 'set_mode'}>Тестовый</button>
            <button type="button" className={data.mode === 'live' ? 'on live' : ''} onClick={() => void setMode('live')} disabled={busy === 'set_mode' || !liveReady}>Боевой</button>
          </div>
          <span className={`pay-badge ${data.mode === 'live' ? 'ok' : 'warn'}`}>
            <Icon name={data.mode === 'live' ? 'check' : 'clock'} size={13} />
            {data.mode === 'live' ? 'Боевой: реальные платежи' : 'Тестовый: платежи не списываются'}
          </span>
        </div>
        {data.live.configured && !data.live.healthy && (
          <div className="pay-note bad" role="alert">
            <Icon name="close" size={16} />
            <span>Доступы сохранены, но не читаются текущим ключом шифрования (менялся PAYMENTS_SECRET). Введите их заново — иначе боевой режим не сработает.</span>
          </div>
        )}
        {!liveReady && !data.live.configured && (
          <div className="pay-note warn">
            <Icon name="bolt" size={16} />
            <span>
              Боевой режим включится после сохранения боевых доступов{data.secretConfigured ? '' : ' и переменной PAYMENTS_SECRET в Vercel'}.
            </span>
          </div>
        )}
      </section>

      <section className="card">
        <h3>Тестовая среда</h3>
        <div className="hint">Доступы банка для проверки сценариев. Платежи тестовые, деньги не списываются.</div>
        <ul className="pay-list">
          {TEST_FIELDS.filter(([k]) => data.test[k] !== undefined).map(([k, label]) => {
            const value = data.test[k] || ''
            const secret = k === 'password'
            const shown = secret && !showPwd ? '••••••' : value
            return (
              <li className="pay-row" key={k}>
                <span className="k">{label}</span>
                {isLink(value) ? (
                  <a className="v" href={value} target="_blank" rel="noreferrer">{value}</a>
                ) : (
                  <span className="v">{shown}</span>
                )}
                <span className="acts">
                  {secret && <button type="button" className="pay-copy" onClick={() => setShowPwd((s) => !s)}>{showPwd ? 'Скрыть' : 'Показать'}</button>}
                  {isLink(value) ? (
                    <a className="pay-copy" href={value} target="_blank" rel="noreferrer">Открыть</a>
                  ) : (
                    <CopyBtn value={value} />
                  )}
                </span>
              </li>
            )
          })}
        </ul>
        {testForm && (
          <div className="pay-form">
            {TEST_FIELDS.map(([k, label]) => (
              <label key={k}>
                {label}
                <input value={data.test[k] || ''} onChange={(e) => editTest(k, e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
            ))}
          </div>
        )}
        <div className="pay-actions">
          {testForm ? (
            <>
              <button type="button" className="btn primary" onClick={() => void saveTest()} disabled={busy === 'save_test'}>{busy === 'save_test' ? 'Сохраняю…' : 'Сохранить тестовые доступы'}</button>
              <button type="button" className="btn" onClick={() => { setTestForm(false); void load() }}>Отмена</button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => setTestForm(true)}>Изменить тестовые доступы</button>
          )}
        </div>
        <div className="pay-hint">Тестовые доступы не являются секретом: это демонстрационный контур банка.</div>
      </section>

      <section className="card">
        <h3>Боевые доступы</h3>
        <div className="hint">Выдаются банком после подключения интернет-эквайринга. Хранятся зашифрованными и в браузер не возвращаются.</div>

        {data.live.configured && data.live.keys.length > 0 && (
          <div className="pay-note ok">
            <Icon name="check" size={16} />
            <span>
              Настроено{data.live.updated_at ? ` ${new Date(data.live.updated_at).toLocaleString('ru-RU')}` : ''}
              {data.live.updated_by ? `, ${data.live.updated_by}` : ''}. Заполнены поля: {data.live.keys.join(', ')}.
            </span>
          </div>
        )}

        {showLiveForm ? (
          <>
            <div className="pay-form">
              {LIVE_FIELDS.map(([k, label, ph]) => (
                <label key={k}>
                  {label}
                  <input
                    type={k === 'password' ? 'password' : 'text'}
                    placeholder={ph}
                    value={live[k] || ''}
                    onChange={(e) => setLive((s) => ({ ...s, [k]: e.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              ))}
            </div>
            <div className="pay-actions">
              <button type="button" className="btn primary" onClick={() => void saveLive()} disabled={busy === 'save_live'}>{busy === 'save_live' ? 'Шифрую и сохраняю…' : 'Сохранить боевые доступы'}</button>
              {data.live.configured && <button type="button" className="btn" onClick={() => setLiveForm(false)}>Отмена</button>}
              {!data.live.configured && <span className="pay-hint">Пароль и логин выдаёт банк после подключения эквайринга.</span>}
            </div>
          </>
        ) : (
          <div className="pay-actions">
            <button type="button" className="btn" onClick={() => setLiveForm(true)}>Заменить боевые доступы</button>
            <button type="button" className="btn" onClick={() => void clearLive()}>Удалить</button>
          </div>
        )}

        <div className="pay-note info">
          <Icon name="settings" size={16} />
          <span>
            Пароли шифруются на сервере (AES-GCM, ключ PAYMENTS_SECRET) и никогда не возвращаются в браузер — после сохранения можно только заменить их целиком.
          </span>
        </div>
      </section>
    </div>
  )
}