// Поп-ап виджета клиента: все настройки из личного кабинета + аналитика + ошибки
// только этого агента. Настройки правятся администратором и сохраняются теми же
// серверными правилами, что и в кабинете (normalizeConfig/normalizeDelivery/normalizeLimits).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { callApi } from '../api'
import { fmtDate } from '../types'
import { Icon } from '../ui/Icon'
import { AUTO_MODEL, CLIENT_MODEL, CUSTOM_PREFIX, MODELS, OPENCODE_PREFIX, PRESETS, parseCustom, type CustomModel, type OcModel } from '../../../st96_leads_bot/Consalt-agent/models'
import { agentStatus, type AdminAgent } from './SaleAgentPage'
import './crm.css'
import './leads.css'

type Credits = { period_left: number; topup_left: number; total_left: number; period_end: string | null }
type Product = {
  site_url: string | null
  public_key: string
  embed_snippet: string
  status: string
  credits: Credits
  config: any
  delivery: any
  limits: { messages_per_min: number; credits_per_message: number; ip_messages_per_min?: number; ip_messages_per_day?: number }
  /** Модель ИИ и наличие ключа клиента (сам ключ наружу не отдаётся — только маска). */
  llm?: { model?: string; has_client_key?: boolean; key_mask?: string | null }
  knowledge_text: string
  leads_total: number
  messages_total: number
  readiness: { knowledge: boolean; delivery: boolean; install: boolean }
}
type Analytics = {
  days: number
  totals: { views: number; opens: number; dialogs: number; messages: number; leads: number; carts: number; sales: number }
  conversions: { open_rate: number; dialog_rate: number; lead_rate: number; cart_rate: number; sale_rate: number }
  series: { date: string; views: number; dialogs: number; leads: number; carts: number; sales: number }[]
  recent: { id: string; started_at: string; page: string | null; messages: number; outcome: string | null }[]
}
type ErrRow = { id: string; created_at: string; level: string; scope: string; code: string | null; message: string | null; meta: Record<string, unknown> | null }

type Tab = 'settings' | 'analytics' | 'errors'

const ERR: Record<string, string> = {
  email_required: 'Добавьте хотя бы один email',
  telegram_chat_required: 'Укажите chat_id',
  webhook_url_required: 'Укажите адрес webhook',
  telegram_token_required: 'Вставьте токен бота, чтобы включить Telegram',
  invalid_telegram_token: 'Токен бота выглядит неправильно',
  invalid_llm_key: 'Ключ выглядит неправильно (20–200 знаков: латиница, цифры, . _ -)',
  llm_key_required: 'Вставьте API-ключ клиента для своей модели',
  llm_client_required: 'Укажите адрес API и модель для своей модели клиента',
  invalid_url: 'Проверьте адрес сайта',
  secrets_not_configured: 'Сохранение ключей временно недоступно',
  save_failed: 'Не удалось сохранить настройки',
  limits_failed: 'Не удалось сохранить лимиты',
}

const TONES: [string, string][] = [['friendly', 'Дружелюбный'], ['expert', 'Экспертный'], ['concise', 'Кратко'], ['sales', 'Продающий']]
const METHODS: [string, string][] = [['consultative', 'Консультативная'], ['spin', 'SPIN'], ['aida', 'AIDA'], ['challenger', 'Challenger'], ['pas', 'PAS'], ['fab', 'FAB'], ['strict_script', 'Строгий скрипт'], ['custom', 'Свой промпт']]
const PERSONAS: [string, string][] = [['friendly', 'Дружелюбный'], ['expert', 'Эксперт'], ['business', 'Деловой'], ['youth', 'Молодёжный'], ['premium', 'Премиальный'], ['humorous', 'С юмором']]
const DEPTHS: [string, string][] = [['quick_lead', 'Быстрый лид'], ['balanced', 'Сбалансированный'], ['deep', 'Глубокая квалификация']]
const PLATFORMS: [string, string][] = [['custom', 'Свой сайт'], ['tilda', 'Tilda'], ['wordpress', 'WordPress'], ['bitrix24', 'Битрикс24']]
const MASCOTS: [string, string][] = [['acid', 'Кислотный'], ['pink', 'Розовый'], ['violet', 'Фиолетовый'], ['paper', 'Бумажный'], ['ink', 'Чёрный']]
const CHATS: [string, string][] = [['acid', 'Кислотная'], ['pink', 'Розовая'], ['violet', 'Фиолетовая'], ['paper', 'Светлая']]
const ACC_COLORS: [string, string][] = [['pink', 'Розовый'], ['acid', 'Кислотный'], ['violet', 'Фиолетовый'], ['paper', 'Белый'], ['ink', 'Чёрный']]
const CATALOG_MODES: [string, string][] = [['off', 'Выключен'], ['site', 'Обход сайта'], ['feed', 'Фид (YML/XML)'], ['database', 'База данных']]
const LEVELS: Record<string, string> = { error: 'Ошибка', warning: 'Предупреждение', info: 'Инфо' }
const LEVEL_CHIP: Record<string, string> = { error: 'red', warning: 'amber', info: 'blue' }

const persistDraft = (p: Product) => ({
  site_url: p.site_url ?? '',
  knowledge_text: p.knowledge_text ?? '',
  config: JSON.parse(JSON.stringify(p.config ?? {})),
  delivery: JSON.parse(JSON.stringify(p.delivery ?? {})),
  limits: {
    messages_per_min: p.limits?.messages_per_min ?? 20,
    credits_per_message: p.limits?.credits_per_message ?? 1,
    ip_messages_per_min: p.limits?.ip_messages_per_min ?? 15,
    ip_messages_per_day: p.limits?.ip_messages_per_day ?? 200,
  },
})
type Draft = ReturnType<typeof persistDraft>

export default function SaleAgentModal({ agentId, onClose, onChanged }: { agentId: string; onClose: () => void; onChanged: () => void }) {
  const [tab, setTab] = useState<Tab>('settings')
  const [agent, setAgent] = useState<AdminAgent | null>(null)
  const [product, setProduct] = useState<Product | null>(null)
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [errors, setErrors] = useState<ErrRow[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [secrets, setSecrets] = useState({ telegram_bot_token: '', webhook_secret: '', llm_api_key: '' })
  const [clearLlmKey, setClearLlmKey] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [level, setLevel] = useState('')
  const [customModels, setCustomModels] = useState<CustomModel[]>([])
  const [opencodeModels, setOpencodeModels] = useState<OcModel[]>([])
  const [globalModel, setGlobalModel] = useState<string>(AUTO_MODEL)
  const [modelCheck, setModelCheck] = useState<{ busy?: boolean; ok?: boolean; text?: string }>({})

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/cabinet-admin?action=sale_agent&id=' + encodeURIComponent(agentId))
      const data = (await res.json().catch(() => ({}))) as { agent?: AdminAgent; product?: Product; analytics?: Analytics; errors?: ErrRow[]; error?: string }
      if (!res.ok || !data.product) throw new Error(data.error || 'load_failed')
      setAgent(data.agent ?? null)
      setProduct(data.product)
      setAnalytics(data.analytics ?? null)
      setErrors(data.errors ?? [])
      setDraft(persistDraft(data.product))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось открыть виджет')
    }
  }, [agentId])

  // Каталог моделей: Google-модели статичны (MODELS), свои — из app_settings (Настройки → Модель).
  const loadModels = useCallback(async () => {
    const { data, error: e } = await supabase.from('app_settings').select('key, value').in('key', ['llm_model', 'llm_custom_models'])
    if (e) return
    const map = Object.fromEntries((data ?? []).map((r: any) => [r.key as string, r.value as unknown]))
    setGlobalModel(typeof map.llm_model === 'string' ? map.llm_model : AUTO_MODEL)
    setCustomModels(parseCustom(typeof map.llm_custom_models === 'string' ? map.llm_custom_models : null))
  }, [])
  useEffect(() => { void loadModels() }, [loadModels])

  // Модели подписки OpenCode Go (список из API, при сбое — снапшот). Пусто — группа скрыта.
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const r = await callApi<{ ok?: boolean; models?: OcModel[] }>('/api/agent-model', { action: 'opencode_models' })
        if (alive && r.ok && Array.isArray(r.data.models)) setOpencodeModels(r.data.models)
      } catch {
        /* список подписки необязателен: без него группа просто не показывается */
      }
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const up = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const cfg = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, config: { ...d.config, ...patch } } : d))
  const app = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, config: { ...d.config, appearance: { ...d.config.appearance, ...patch } } } : d))
  const inter = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, config: { ...d.config, interactivity: { ...d.config.interactivity, ...patch } } } : d))
  const cat = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, config: { ...d.config, catalog: { ...d.config.catalog, ...patch } } } : d))
  const del = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, delivery: { ...d.delivery, ...patch } } : d))

  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError('')
    setNotice('')
    const body: Record<string, unknown> = {
      id: agentId,
      site_url: draft.site_url,
      knowledge_text: draft.knowledge_text,
      config: draft.config,
      delivery: draft.delivery,
      limits: draft.limits,
    }
    const sec: Record<string, string> = {}
    if (secrets.telegram_bot_token.trim()) sec.telegram_bot_token = secrets.telegram_bot_token.trim()
    if (secrets.webhook_secret.trim()) sec.webhook_secret = secrets.webhook_secret.trim()
    if (secrets.llm_api_key.trim()) sec.llm_api_key = secrets.llm_api_key.trim()
    if (Object.keys(sec).length) body.secrets = sec
    if (clearLlmKey) body.clear_secrets = ['llm_api_key']
    const r = await callApi<{ product: Product }>('/api/cabinet-admin?action=sale_agent_save', body)
    setBusy(false)
    if (!r.ok) {
      setError(ERR[r.error] || r.error)
      return
    }
    setSecrets({ telegram_bot_token: '', webhook_secret: '', llm_api_key: '' })
    setClearLlmKey(false)
    setProduct(r.data.product)
    setDraft(persistDraft(r.data.product))
    setNotice('Настройки сохранены. Виджет применит их при следующем открытии на сайте.')
    onChanged()
  }

  const copySnippet = async () => {
    if (!product?.embed_snippet) return
    try {
      await navigator.clipboard.writeText(product.embed_snippet)
      setNotice('Код вставки скопирован')
    } catch {
      setNotice('Скопируйте код вставки вручную')
    }
  }

  const checkModel = async (id: string) => {
    setModelCheck({ busy: true })
    const r = await callApi<{ ok: boolean; ms?: number; error?: string }>('/api/agent-model', { action: 'test', id, agentId })
    setModelCheck(r.ok && r.data.ok
      ? { ok: true, text: `Работает, ответ за ${((r.data.ms ?? 0) / 1000).toFixed(1)} с` }
      : { ok: false, text: r.ok ? r.data.error : r.error })
  }

  const name = agent?.clients?.name || agent?.clients?.company || agent?.clients?.email || 'Виджет'
  const st = agentStatus(product?.status ?? agent?.status ?? 'draft')
  const errorsFiltered = useMemo(() => (level ? errors.filter((e) => e.level === level) : errors), [errors, level])
  const chartMax = useMemo(() => Math.max(1, ...(analytics?.series ?? []).map((d) => d.views)), [analytics])

  return (
    <div className="lx-ov" onClick={onClose}>
      <div className="lx-modal sam" role="dialog" aria-modal="true" aria-label={`Виджет «${name}»`} onClick={(e) => e.stopPropagation()}>
        <div className="lx-h">
          <b style={{ overflowWrap: 'anywhere' }}>{name}</b>
          <span className={`chip ${st.chip}`}>{st.label}</span>
          <span className="sp" />
          <button type="button" className="x" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>
        </div>

        <div style={{ padding: '0 16px' }}>
          <div className="tabs" role="tablist" aria-label="Разделы виджета">
            {([['settings', 'Настройки'], ['analytics', 'Аналитика'], ['errors', 'Ошибки']] as [Tab, string][]).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {l}{k === 'errors' && errors.length > 0 ? <span className="chip red">{errors.length}</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="lx-b" style={{ padding: '12px 16px' }}>
          {error && <div className="err" role="alert">{error}</div>}
          {notice && <div className="hint" role="status">{notice}</div>}
          {!draft && !error && <div className="empty">Загрузка настроек…</div>}

          {tab === 'settings' && draft && product && (
            <>
              <section className="sam-section">
                <h4>Сайт и установка</h4>
                <div className="sam-grid">
                  <div className="fld">
                    <label htmlFor="sam-site">Сайт клиента</label>
                    <input id="sam-site" value={draft.site_url} onChange={(e) => up({ site_url: e.target.value })} placeholder="https://example.by" />
                  </div>
                  <div className="fld">
                    <label>Публичный ключ</label>
                    <input value={product.public_key} readOnly onFocus={(e) => e.currentTarget.select()} />
                  </div>
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label>Код вставки на сайт клиента</label>
                  <textarea className="sam-snippet" rows={3} readOnly value={product.embed_snippet} onFocus={(e) => e.currentTarget.select()} />
                  <div className="row" style={{ marginTop: 6 }}>
                    <button type="button" className="btn" onClick={() => void copySnippet()}>Скопировать код</button>
                    <span className="sp" />
                    <a className="btn" href={`/clients/${agent?.client_id}`}>Карточка клиента</a>
                  </div>
                </div>
              </section>

              <section className="sam-section">
                <h4>Виджет на сайте</h4>
                <div className="sam-grid">
                  <div className="fld"><label>Имя агента</label><input value={draft.config.name ?? ''} onChange={(e) => cfg({ name: e.target.value })} /></div>
                  <div className="fld"><label>Язык</label>
                    <select value={draft.config.lang} onChange={(e) => cfg({ lang: e.target.value })}><option value="ru">Русский</option><option value="en">English</option></select>
                  </div>
                  <div className="fld"><label>Платформа сайта</label>
                    <select value={draft.config.platform} onChange={(e) => cfg({ platform: e.target.value })}>{PLATFORMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Тон ответов</label>
                    <select value={draft.config.tone} onChange={(e) => cfg({ tone: e.target.value })}>{TONES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label>Приветствие</label>
                  <textarea rows={2} value={draft.config.greeting ?? ''} onChange={(e) => cfg({ greeting: e.target.value })} />
                </div>
                <div className="sam-grid" style={{ marginTop: 10 }}>
                  <div className="fld"><label>Позиция на сайте</label>
                    <select value={draft.config.position} onChange={(e) => app({ position: e.target.value })}><option value="right">Справа</option><option value="left">Слева</option></select>
                  </div>
                  <div className="fld"><label>Тема чата</label>
                    <select value={draft.config.appearance?.chat} onChange={(e) => app({ chat: e.target.value })}>{CHATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Маскот</label>
                    <select value={draft.config.appearance?.mascot} onChange={(e) => app({ mascot: e.target.value })}>{MASCOTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Цвет аксессуаров</label>
                    <select value={draft.config.appearance?.accessory_color} onChange={(e) => app({ accessory_color: e.target.value })}>{ACC_COLORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                </div>
                <div className="sam-checks" style={{ marginTop: 10 }} aria-label="Аксессуары маскота">
                  {([['scarf', 'Шарф'], ['glasses', 'Очки'], ['earrings', 'Серьги']] as [string, string][]).map(([k, l]) => {
                    const on = Array.isArray(draft.config.appearance?.accessories) && draft.config.appearance.accessories.includes(k)
                    return (
                      <label key={k}>
                        <input type="checkbox" checked={on} onChange={() => {
                          const cur: string[] = Array.isArray(draft.config.appearance?.accessories) ? draft.config.appearance.accessories : []
                          app({ accessories: on ? cur.filter((x) => x !== k) : [...cur, k] })
                        }} />
                        {l}
                      </label>
                    )
                  })}
                </div>
              </section>

              <section className="sam-section">
                <h4>Методика продаж</h4>
                <div className="sam-grid">
                  <div className="fld"><label>Методика</label>
                    <select value={draft.config.methodology} onChange={(e) => cfg({ methodology: e.target.value })}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Характер</label>
                    <select value={draft.config.persona} onChange={(e) => cfg({ persona: e.target.value })}>{PERSONAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Глубина диалога</label>
                    <select value={draft.config.depth} onChange={(e) => cfg({ depth: e.target.value })}>{DEPTHS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Настойчивость: {draft.config.persistence}</label>
                    <input type="range" min={0} max={10} value={Number(draft.config.persistence ?? 5)} onChange={(e) => cfg({ persistence: Number(e.target.value) })} />
                  </div>
                  <div className="fld"><label>Ссылка на политику ПД</label>
                    <input value={draft.config.privacy_url ?? ''} onChange={(e) => cfg({ privacy_url: e.target.value })} placeholder="https://site.by/privacy" />
                  </div>
                </div>
              </section>

              <section className="sam-section">
                <h4>Модель ответов</h4>
                <div className="sam-grid">
                  <div className="fld">
                    <label htmlFor="sam-llm-model">Модель ИИ этого виджета</label>
                    <select id="sam-llm-model" value={draft.config.llm_model ?? 'auto'} onChange={(e) => cfg({ llm_model: e.target.value })}>
                      <option value="auto">Авто — глобальная настройка ({globalModel === AUTO_MODEL ? 'DeepSeek V4.1 Flash 1017 (OpenCode Go, low)' : MODELS.find((m) => m.id === globalModel)?.name ?? globalModel})</option>
                      {MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      {opencodeModels.length > 0 && (
                        <optgroup label="OpenCode Go (подписка)">
                          {opencodeModels.map((m) => {
                            const ctx = m.context ? ' · ' + Math.round(m.context / 1000) + 'k' : ''
                            const noJson = m.structured === false ? ' (без JSON)' : ''
                            const quota = Object.entries(m.monthly ?? {}).map(([plan, n]) => plan + ': ' + n).join(', ')
                            return (
                              <option key={m.id} value={OPENCODE_PREFIX + m.id} title={quota ? 'Запросов в месяц — ' + quota : undefined}>
                                {m.name + ctx + noJson}
                              </option>
                            )
                          })}
                        </optgroup>
                      )}
                      {customModels.map((m) => <option key={m.id} value={m.id}>{m.name} (своя)</option>)}
                      <option value="client">Своя модель на ключе клиента</option>
                    </select>
                    {draft.config.llm_model === CLIENT_MODEL && (
                      <div style={{ marginTop: 8 }}>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {PRESETS.map((p) => (
                            <button
                              key={p.key}
                              type="button"
                              className="btn"
                              title={p.modelHint}
                              onClick={() => cfg({ llm_client: { ...(draft.config.llm_client ?? { model: '' }), baseUrl: p.baseUrl } })}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <div className="sam-grid" style={{ marginTop: 8 }}>
                          <div className="fld">
                            <label htmlFor="sam-llm-client-base">Адрес API</label>
                            <input
                              id="sam-llm-client-base"
                              value={draft.config.llm_client?.baseUrl ?? ''}
                              onChange={(e) => cfg({ llm_client: { ...(draft.config.llm_client ?? { model: '' }), baseUrl: e.target.value } })}
                              placeholder="https://api.example.com/v1"
                            />
                          </div>
                          <div className="fld">
                            <label htmlFor="sam-llm-client-model">Модель</label>
                            <input
                              id="sam-llm-client-model"
                              value={draft.config.llm_client?.model ?? ''}
                              onChange={(e) => cfg({ llm_client: { ...(draft.config.llm_client ?? { baseUrl: '' }), model: e.target.value } })}
                              placeholder="идентификатор модели"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="fld">
                    <label>Проверка</label>
                    <div className="row">
                      <button
                        type="button"
                        className="btn"
                        disabled={modelCheck.busy || !draft.config.llm_model || draft.config.llm_model === 'auto'}
                        onClick={() => draft.config.llm_model && void checkModel(draft.config.llm_model)}
                      >
                        <Icon name="bolt" size={16} />Проверить
                      </button>
                      {modelCheck.busy && <span className="chip">Проверяю…</span>}
                      {modelCheck.ok !== undefined && (
                        <span className={`chip ${modelCheck.ok ? 'green' : 'red'}`} title={modelCheck.text}>
                          <Icon name={modelCheck.ok ? 'check' : 'close'} size={12} />{modelCheck.text}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {(draft.config.llm_model === CLIENT_MODEL
                  || String(draft.config.llm_model ?? '').startsWith(OPENCODE_PREFIX)
                  || String(draft.config.llm_model ?? '').startsWith(CUSTOM_PREFIX)) && (
                  <div className="fld" style={{ marginTop: 10 }}>
                    <label htmlFor="sam-llm-key">API-ключ клиента</label>
                    <div className="row">
                      <input
                        id="sam-llm-key"
                        type="password"
                        autoComplete="off"
                        value={secrets.llm_api_key}
                        onChange={(e) => setSecrets({ ...secrets, llm_api_key: e.target.value })}
                        placeholder={product.llm?.has_client_key
                          ? 'ключ сохранён (' + product.llm.key_mask + ') — вставьте новый, чтобы заменить'
                          : 'API-ключ клиента (необязательно — иначе ключ владельца)'}
                      />
                      <button
                        type="button"
                        className="btn"
                        onClick={() => { setClearLlmKey(true); setSecrets({ ...secrets, llm_api_key: '' }) }}
                      >
                        Убрать ключ клиента
                      </button>
                    </div>
                    {clearLlmKey && <div className="hint">Ключ клиента будет удалён при сохранении.</div>}
                  </div>
                )}
                <div className="hint" style={{ marginTop: 6 }}>
                  «Авто» — модель из раздела Настройки → Модель; если там не выбрано — DeepSeek V4.1 Flash 1017 (OpenCode Go, reasoning_effort=low). Конкретная модель работает всегда первой,
                  при её недоступности пробуются остальные из каталога Google. Своя модель — строго сама по себе.
                  OpenCode Go — модели вашей подписки; если задан ключ клиента, виджет работает на его аккаунте.
                  Ключ клиента хранится зашифрованным и не показывается полностью.
                </div>
              </section>

              <section className="sam-section">
                <h4>Действия на сайте клиента</h4>
                <div className="sam-checks">
                  {([['navigate', 'Переходить на страницы'], ['scroll', 'Прокручивать к блоку'], ['highlight', 'Подсвечивать блок'], ['lead', 'Открывать форму заявки'], ['product', 'Показывать карточку товара'], ['cart', 'Добавлять в корзину']] as [string, string][]).map(([k, l]) => (
                    <label key={k}>
                      <input type="checkbox" checked={Boolean(draft.config.interactivity?.[k])} onChange={(e) => inter({ [k]: e.target.checked })} />
                      {l}
                    </label>
                  ))}
                </div>
              </section>

              <section className="sam-section">
                <h4>Каталог</h4>
                <div className="sam-grid">
                  <div className="fld"><label>Источник каталога</label>
                    <select value={draft.config.catalog?.mode ?? 'off'} onChange={(e) => cat({ mode: e.target.value })}>{CATALOG_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  </div>
                  <div className="fld"><label>Страниц обходить</label>
                    <input type="number" min={1} max={500} value={Number(draft.config.catalog?.site?.max_pages ?? 30)} onChange={(e) => cat({ site: { ...draft.config.catalog?.site, max_pages: Number(e.target.value) } })} />
                  </div>
                </div>
                {draft.config.catalog?.mode === 'feed' && (
                  <div className="fld" style={{ marginTop: 10 }}>
                    <label>Ссылка на фид</label>
                    <input value={draft.config.catalog?.feed?.url ?? ''} onChange={(e) => cat({ feed: { ...draft.config.catalog?.feed, url: e.target.value } })} placeholder="https://site.by/feed.yml" />
                  </div>
                )}
              </section>

              <section className="sam-section">
                <h4>Куда приходят заявки</h4>
                <div className="fld">
                  <label><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={Boolean(draft.delivery?.email?.enabled)} onChange={(e) => del({ email: { ...draft.delivery?.email, enabled: e.target.checked } })} />Email</label>
                  <input style={{ marginTop: 6 }} value={(draft.delivery?.email?.addresses ?? []).join(', ')} onChange={(e) => del({ email: { ...draft.delivery?.email, addresses: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) } })} placeholder="director@example.by, sales@example.by" />
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={Boolean(draft.delivery?.telegram?.enabled)} onChange={(e) => del({ telegram: { ...draft.delivery?.telegram, enabled: e.target.checked } })} />Telegram клиента</label>
                  <div className="sam-grid">
                    <input value={draft.delivery?.telegram?.chat_id ?? ''} onChange={(e) => del({ telegram: { ...draft.delivery?.telegram, chat_id: e.target.value } })} placeholder="chat_id (например -1001234567890)" />
                    <input value={draft.delivery?.telegram?.thread_id ?? ''} onChange={(e) => del({ telegram: { ...draft.delivery?.telegram, thread_id: e.target.value } })} placeholder="thread_id (необязательно)" />
                  </div>
                  <input type="password" style={{ marginTop: 6 }} value={secrets.telegram_bot_token} onChange={(e) => setSecrets({ ...secrets, telegram_bot_token: e.target.value })} placeholder={product.delivery?.telegram?.has_token ? 'токен бота сохранён — вставьте новый, чтобы заменить' : 'токен бота клиента'} autoComplete="off" />
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={Boolean(draft.delivery?.webhook?.enabled)} onChange={(e) => del({ webhook: { ...draft.delivery?.webhook, enabled: e.target.checked } })} />Webhook</label>
                  <input value={draft.delivery?.webhook?.url ?? ''} onChange={(e) => del({ webhook: { ...draft.delivery?.webhook, url: e.target.value } })} placeholder="https://example.by/api/lead" />
                  <input type="password" style={{ marginTop: 6 }} value={secrets.webhook_secret} onChange={(e) => setSecrets({ ...secrets, webhook_secret: e.target.value })} placeholder={product.delivery?.webhook?.has_secret ? 'секрет сохранён — вставьте новый, чтобы заменить' : 'секрет webhook (необязательно)'} autoComplete="off" />
                </div>
                <div className="sam-checks" style={{ marginTop: 10 }}>
                  <label>
                    <input type="checkbox" checked={Boolean(draft.delivery?.summary?.enabled)} onChange={(e) => del({ summary: { ...draft.delivery?.summary, enabled: e.target.checked } })} />
                    Сводка работы агента клиенту
                  </label>
                  <select style={{ width: 'auto' }} value={draft.delivery?.summary?.interval ?? 'weekly'} onChange={(e) => del({ summary: { ...draft.delivery?.summary, interval: e.target.value } })} aria-label="Периодичность сводки">
                    <option value="daily">каждый день</option>
                    <option value="weekly">раз в неделю</option>
                  </select>
                </div>
              </section>

              <section className="sam-section">
                <h4>Лимиты</h4>
                <div className="sam-grid">
                  <div className="fld"><label>Сообщений в минуту</label>
                    <input type="number" min={1} max={1000} value={draft.limits.messages_per_min} onChange={(e) => up({ limits: { ...draft.limits, messages_per_min: Number(e.target.value) } })} />
                  </div>
                  <div className="fld"><label>Кредитов за сообщение</label>
                    <input type="number" min={0} max={100} value={draft.limits.credits_per_message} onChange={(e) => up({ limits: { ...draft.limits, credits_per_message: Number(e.target.value) } })} />
                  </div>
                  <div className="fld"><label>Сообщений в минуту с одного IP</label>
                    <input type="number" min={1} max={120} value={draft.limits.ip_messages_per_min} onChange={(e) => up({ limits: { ...draft.limits, ip_messages_per_min: Number(e.target.value) } })} />
                  </div>
                  <div className="fld"><label>Сообщений в сутки с одного IP</label>
                    <input type="number" min={1} max={10000} value={draft.limits.ip_messages_per_day} onChange={(e) => up({ limits: { ...draft.limits, ip_messages_per_day: Number(e.target.value) } })} />
                  </div>
                </div>
              </section>

              <section className="sam-section">
                <h4>Знания и ограничения</h4>
                <div className="fld">
                  <label>База знаний (текст, факты о товарах и услугах клиента)</label>
                  <textarea rows={5} value={draft.knowledge_text} onChange={(e) => up({ knowledge_text: e.target.value })} />
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label>Запреты (по одному в строке)</label>
                  <textarea rows={3} value={(draft.config.forbidden ?? []).join('\n')} onChange={(e) => cfg({ forbidden: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} />
                </div>
                <div className="fld" style={{ marginTop: 10 }}>
                  <label>Свой промпт (для методики «Свой промпт»)</label>
                  <textarea rows={3} value={draft.config.custom_prompt ?? ''} onChange={(e) => cfg({ custom_prompt: e.target.value })} />
                </div>
              </section>

              <div className="row" style={{ position: 'sticky', bottom: 0, background: 'var(--card)', paddingTop: 10 }}>
                <span className="sam-note">Изменения применяются к виджету на сайте клиента.</span>
                <span className="sp" />
                <button type="button" className="btn" onClick={onClose}>Закрыть</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
              </div>
            </>
          )}

          {tab === 'analytics' && (
            <>
              {!analytics ? (
                <div className="empty">Нет данных аналитики</div>
              ) : (
                <>
                  <div className="hint">История взаимодействия с виджетом на сайте клиента за последние {analytics.days} дней.</div>
                  <div className="kpis">
                    <div className="kpi"><span>Показы виджета</span><b>{analytics.totals.views.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Открыли чат</span><b>{analytics.totals.opens.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Диалогов</span><b>{analytics.totals.dialogs.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Сообщений</span><b>{analytics.totals.messages.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Заявок</span><b>{analytics.totals.leads.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Корзин</span><b>{analytics.totals.carts.toLocaleString('ru-RU')}</b></div>
                    <div className="kpi"><span>Оплат</span><b>{analytics.totals.sales.toLocaleString('ru-RU')}</b></div>
                  </div>

                  <div className="card">
                    <h3>Показы и заявки по дням</h3>
                    <div className="chart" role="img" aria-label="Показы виджета по дням">
                      {analytics.series.map((d) => (
                        <i key={d.date} title={`${d.date}: показов ${d.views}, заявок ${d.leads}`} style={{ height: Math.max(2, Math.round((d.views / chartMax) * 90)) + 'px' }} />
                      ))}
                    </div>
                    <div className="hint">Высота столбца — показы виджета; наведите, чтобы увидеть заявки за день.</div>
                  </div>

                  <div className="card">
                    <h3>Конверсия</h3>
                    <div className="funnel">
                      {[
                        ['Показ → открытие чата', analytics.conversions.open_rate],
                        ['Открытие → диалог', analytics.conversions.dialog_rate],
                        ['Диалог → заявка', analytics.conversions.lead_rate],
                        ['Заявка → корзина', analytics.conversions.cart_rate],
                        ['Корзина → оплата', analytics.conversions.sale_rate],
                      ].map(([label, v]) => (
                        <div className="frow" key={String(label)}>
                          <span>{label}</span>
                          <span className="fbar"><i style={{ width: Math.min(100, Number(v)) + '%' }} /></span>
                          <b>{v}%</b>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card">
                    <h3>Последние диалоги</h3>
                    {analytics.recent.length === 0 ? (
                      <div className="hint">Диалогов пока нет.</div>
                    ) : (
                      <div className="recent-list">
                        <div className="recent-row hint"><span>Начало</span><span>Страница входа</span><span>Сообщений</span><span>Итог</span></div>
                        {analytics.recent.map((r) => (
                          <div className="recent-row" key={r.id}>
                            <span>{fmtDate(r.started_at)}</span>
                            <span style={{ overflowWrap: 'anywhere' }}>{r.page || '—'}</span>
                            <span>{r.messages}</span>
                            <span>{r.outcome || '—'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'errors' && (
            <>
              <div className="row">
                <span className="hint">Технические ошибки только этого виджета. Клиенту они не показываются.</span>
                <span className="sp" />
                <div className="chips">
                  <button type="button" className={level === '' ? 'on' : ''} onClick={() => setLevel('')}>Все</button>
                  {Object.entries(LEVELS).map(([k, l]) => (
                    <button type="button" key={k} className={level === k ? 'on' : ''} onClick={() => setLevel(k)}>{l}</button>
                  ))}
                </div>
              </div>
              {errorsFiltered.length === 0 ? (
                <div className="empty">Ошибок нет — виджет работает штатно.</div>
              ) : (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {errorsFiltered.map((e) => (
                    <div key={e.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                      <div className="row">
                        <span className={`chip ${LEVEL_CHIP[e.level] ?? ''}`}>{LEVELS[e.level] ?? e.level}</span>
                        <b style={{ fontSize: 'var(--fs-sm)' }}>{e.scope}{e.code ? ' · ' + e.code : ''}</b>
                        <span className="sp" />
                        <span className="hint">{fmtDate(e.created_at)}</span>
                      </div>
                      {e.message && <div className="hint" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{e.message}</div>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
