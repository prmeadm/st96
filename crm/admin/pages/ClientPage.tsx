import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { Highlight } from '../highlight'
import { GROUP_LINK_ID, supabase } from '../supabase'
import { deleteClient } from '../clientDelete'
import { BackLink } from '../ui/BackLink'
import { ContactLinks } from '../ui/ContactLinks'
import { Icon } from '../ui/Icon'
import { PhoneField } from '../../shared/ui/PhoneField'

import { TPL_KINDS, fillTemplate, type TemplateRow } from '../../server/templates'
import { SERVICES, SOURCES, STATUSES, WARNINGS, clientTitle, fmtDate, type Client, type Lead, type Msg, type Note } from '../types'

// ───────── Продукты Sale AI-агента (миграция 0051) ─────────
// Секреты (secrets_enc) в браузер не выводятся никогда: показываем только «задан/не задан».
type SaDelivery = {
  email?: { enabled?: boolean; addresses?: string[] }
  telegram?: { enabled?: boolean; chat_id?: string | null; thread_id?: string | null }
  webhook?: { enabled?: boolean; url?: string | null }
}
type SaSecrets = { telegram_bot_token?: unknown; webhook_secret?: unknown }
type SaAgentRow = {
  id: string
  name: string | null
  site_url: string | null
  status: string
  public_key: string | null
  delivery: SaDelivery | null
  secrets_enc: SaSecrets | null
  last_seen_at: string | null
  project_id: string | null
  created_at: string
}
type SaLeadRow = { id: string; name: string | null; contact_text: string | null; status: string; created_at: string }
type SaDeliveryRow = { id: string; channel: string; status: string; last_error: string | null; created_at: string }
type SaAgentView = SaAgentRow & {
  project_title: string | null
  period_left: number
  period_end: string | null
  topup_left: number
  total_left: number
  messages: number
  leads_count: number
  leads: SaLeadRow[]
  deliveries: SaDeliveryRow[]
}

type AdminAgentPackage = { id: string; code?: string | null; title: string; kind?: string | null; is_active?: boolean | null }

const SA_LEAD_STATUS: Record<string, string> = { new: 'новая', qualified: 'квалифицирована', sent: 'отправлена', won: 'выиграна', lost: 'проиграна' }
const SA_DELIVERY_LABEL: Record<string, string> = { pending: 'в очереди', sent: 'отправлено', failed: 'ошибка', skipped: 'пропущено' }
const SA_DELIVERY_CHIP: Record<string, string> = { pending: 'amber', sent: 'green', failed: 'red' }

const saNum = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
/** Секрет есть, только если в secrets_enc лежит непустая строка. Значение не показываем. */
const saSecretSet = (v: unknown) => typeof v === 'string' && v.length > 0
const saMaskKey = (key: string | null) => (!key ? '—' : 'sa_…' + key.slice(-4))

/** Настроен ли хоть один канал доставки заявок (как в crm/server/saleAgent/settings.ts). */
const saDeliveryReady = (d: SaDelivery | null) => Boolean(
  (d?.email?.enabled && (d.email.addresses?.length ?? 0) > 0) ||
  (d?.telegram?.enabled && d.telegram.chat_id) ||
  (d?.webhook?.enabled && d.webhook.url),
)

/** paused → приостановлен; есть активность и рабочий канал → работает; иначе → настройка. */
const saStatus = (a: SaAgentRow): { label: string; chip: string } => {
  if (a.status === 'paused') return { label: 'приостановлен', chip: 'red' }
  if (a.last_seen_at && saDeliveryReady(a.delivery)) return { label: 'работает', chip: 'green' }
  return { label: 'настройка', chip: 'amber' }
}

/** Терпимое чтение: нет таблицы/доступа/сети (миграция не применена) — пустые данные, а не падение. */
async function saRows<T>(q: any): Promise<T[]> {
  if (!q) return []
  try {
    const r = await q
    return r && !r.error && Array.isArray(r.data) ? (r.data as T[]) : []
  } catch {
    return []
  }
}

function SendTemplate({ client, onSent }: { client: Client; onSent: () => void }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<TemplateRow[] | null>(null)
  const [pick, setPick] = useState<TemplateRow | null>(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const toggle = () => {
    setOpen(!open)
    setPick(null)
    if (!open && !rows) supabase.from('templates').select('*').order('fav', { ascending: false }).order('used', { ascending: false })
      .then(({ data, error: e }) => (e ? setMsg('Не удалось загрузить шаблоны') : setRows((data ?? []) as TemplateRow[])))
  }
  const send = async () => {
    if (!pick) return
    setBusy(true)
    setMsg('')
    const r = await fetch('/api/send-template', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: client.id, templateId: pick.id }),
    }).catch(() => null)
    setBusy(false)
    if (r?.ok) { setMsg(`Отправлено: ${pick.title}`); setPick(null); setOpen(false); onSent() }
    else setMsg(`Не отправлено: ${((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'нет связи с сервером'}`)
  }
  const list = (rows ?? []).filter((t) => !q.trim() || `${t.title} ${t.body}`.toLowerCase().includes(q.trim().toLowerCase()))
  const raw = pick ? (client.language === 'en' && pick.body_en ? pick.body_en : pick.body) : ''

  return (
    <div className="card">
      <div className="row"><h3 style={{ margin: 0 }}>Отправить шаблон</h3><span className="sp" />
        <button className="btn" onClick={toggle} disabled={!client.tg_user_id} title={client.tg_user_id ? '' : 'Клиент ещё не писал боту'}>{open ? 'Закрыть' : 'Выбрать шаблон'}</button></div>
      {!client.tg_user_id && <div className="hint" style={{ marginTop: 6 }}>Клиент ещё не писал боту, отправить некуда.</div>}
      {msg && <div className="hint" role="status" style={{ marginTop: 6 }}>{msg}</div>}
      {open && !pick && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск шаблонов" />
          {rows === null && <div className="hint">Загрузка…</div>}
          {rows && list.length === 0 && <div className="hint">Шаблонов нет. Создайте их в разделе «Шаблоны».</div>}
          <div style={{ maxHeight: 280, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {list.map((t) => (
              <button key={t.id} className="btn" style={{ justifyContent: 'flex-start', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left' }} onClick={() => setPick(t)}>
                <b>{t.fav && <Icon name="star" size={14} fill />} {t.title} <span className="hint">· {TPL_KINDS[t.kind]}</span></b>
                <span className="hint" style={{ whiteSpace: 'normal' }}>{t.body.slice(0, 90)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {open && pick && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="hint">Клиент получит ({TPL_KINDS[pick.kind]}):</div>
          <div className="note">{fillTemplate(raw, client) || '…'}</div>
          <div className="row"><button className="btn primary" disabled={busy} onClick={send}>{busy ? 'Отправляю…' : 'Отправить клиенту'}</button><button className="btn" onClick={() => setPick(null)}>Назад</button></div>
        </div>
      )}
    </div>
  )
}

export default function ClientPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const { email } = useAuth()
  const words = (sp.get('hl') ?? '').split(',').filter(Boolean)

  const [client, setClient] = useState<Client | null>(null)
  const [leads, setLeads] = useState<Lead[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', email: '', company: '', client_kind: '' as '' | 'individual' | 'legal', legal_name: '', unp: '', legal_address: '', bank_details: '' })
  const [saved, setSaved] = useState('')
  const [noteText, setNoteText] = useState('')
  const [agents, setAgents] = useState<SaAgentView[] | null>(null)
  const [agentPackages, setAgentPackages] = useState<AdminAgentPackage[]>([])
  const [newSiteTitle, setNewSiteTitle] = useState('')
  const [newSiteDomain, setNewSiteDomain] = useState('')
  const [newSitePkg, setNewSitePkg] = useState('')
  const [newSiteMonths, setNewSiteMonths] = useState(1)
  const [newSiteBusy, setNewSiteBusy] = useState(false)
  const [newSiteMsg, setNewSiteMsg] = useState('')

  // Экземпляры агента (по одному на проект клиента), кредиты, активность, последние заявки и доставки.
  const loadAgents = useCallback(async () => {
    if (!id) return
    const { data, error: e } = await supabase
      .from('sale_agents')
      .select('id, name, site_url, status, public_key, delivery, secrets_enc, last_seen_at, project_id, created_at')
      .eq('client_id', id)
      .order('created_at', { ascending: false })
    if (e || !data) return setAgents([])
    const rows = data as SaAgentRow[]
    if (rows.length === 0) return setAgents([])

    const projectIds = [...new Set(rows.map((r) => r.project_id).filter((x): x is string => !!x))]
    const agentIds = rows.map((r) => r.id)
    const nowIso = new Date().toISOString()
    const [projects, periods, topups, usage, leadsPerAgent, deliveriesPerAgent] = await Promise.all([
      projectIds.length
        ? saRows<{ id: string; title: string | null }>(supabase.from('client_projects').select('id, title').in('id', projectIds))
        : [],
      projectIds.length
        ? saRows<{ project_id: string; credits_limit: number | null; credits_used: number | null; period_end: string | null }>(
          supabase.from('package_periods').select('project_id, credits_limit, credits_used, period_end')
            .in('project_id', projectIds).eq('status', 'active').gt('period_end', nowIso).order('period_end', { ascending: false }),
        )
        : [],
      saRows<{ project_id: string | null; credits: number; credits_used: number }>(
        supabase.from('client_credit_topups').select('project_id, credits, credits_used').eq('client_id', id),
      ),
      saRows<{ agent_id: string; messages: number; leads: number }>(
        supabase.from('sale_agent_usage').select('agent_id, messages, leads').in('agent_id', agentIds),
      ),
      Promise.all(rows.map((r) => saRows<SaLeadRow>(
        supabase.from('sale_agent_leads').select('id, name, contact_text, status, created_at')
          .eq('agent_id', r.id).order('created_at', { ascending: false }).limit(5),
      ))),
      Promise.all(rows.map((r) => saRows<SaDeliveryRow>(
        supabase.from('sale_agent_deliveries').select('id, channel, status, last_error, created_at')
          .eq('agent_id', r.id).order('created_at', { ascending: false }).limit(5),
      ))),
    ])

    const projectTitles = new Map<string, string | null>()
    for (const p of projects) projectTitles.set(p.id, p.title ?? null)

    // Активный период: деньги за пакет (credits_limit − credits_used), берём самый поздний period_end.
    const periodByProject = new Map<string, { left: number; end: string | null }>()
    for (const p of periods) {
      if (!p.project_id || periodByProject.has(p.project_id)) continue
      periodByProject.set(p.project_id, { left: Math.max(saNum(p.credits_limit) - saNum(p.credits_used), 0), end: p.period_end })
    }

    // Агрегат по агенту: суммируем сообщения и заявки по всем периодам.
    const usageByAgent = new Map<string, { messages: number; leads: number }>()
    for (const u of usage) {
      if (!u.agent_id) continue
      const prev = usageByAgent.get(u.agent_id) ?? { messages: 0, leads: 0 }
      usageByAgent.set(u.agent_id, { messages: prev.messages + saNum(u.messages), leads: prev.leads + saNum(u.leads) })
    }

    // Докупленные кредиты: общие для клиента (project_id = null) или привязанные к проекту агента.
    const topupList = topups.map((t) => ({ projectId: t.project_id ?? null, left: Math.max(saNum(t.credits) - saNum(t.credits_used), 0) }))
    const topupLeft = (projectId: string | null) =>
      topupList.reduce((sum, t) => sum + (t.projectId === null || t.projectId === projectId ? t.left : 0), 0)

    setAgents(rows.map((r, i) => {
      const period = r.project_id ? periodByProject.get(r.project_id) : undefined
      const topup = topupLeft(r.project_id)
      const u = usageByAgent.get(r.id) ?? { messages: 0, leads: 0 }
      return {
        ...r,
        project_title: r.project_id ? projectTitles.get(r.project_id) ?? null : null,
        period_left: period?.left ?? 0,
        period_end: period?.end ?? null,
        topup_left: topup,
        total_left: (period?.left ?? 0) + topup,
        messages: u.messages,
        leads_count: u.leads,
        leads: leadsPerAgent[i] ?? [],
        deliveries: deliveriesPerAgent[i] ?? [],
      }
    }))
  }, [id])

  // Пакеты Sale AI-агента для добавления второго сайта из админки.
  useEffect(() => {
    if (!id) return
    fetch('/api/cabinet-admin?action=client_packages&client_id=' + encodeURIComponent(id))
      .then((r) => r.json())
      .then((d) => {
        const list = ((d?.packages ?? []) as AdminAgentPackage[]).filter((p) => p.kind === 'agent' && p.is_active !== false)
        setAgentPackages(list)
        setNewSitePkg((prev) => prev || list[0]?.id || '')
      })
      .catch(() => {})
  }, [id])

  const load = useCallback(async () => {
    if (!id) return
    const [c, l, n, m] = await Promise.all([
      supabase.from('clients').select('*').eq('id', id).maybeSingle(),
      supabase.from('leads').select('*').eq('client_id', id).order('created_at', { ascending: false }),
      supabase.from('client_notes').select('*').eq('client_id', id).order('created_at', { ascending: false }),
      supabase.from('messages').select('id, direction, kind, text, created_at').eq('client_id', id).order('created_at', { ascending: true }).limit(300),
    ])
    if (c.error || !c.data) return setError('Клиент не найден')
    const cl = c.data as Client
    setClient(cl)
    setForm({ name: cl.name ?? '', phone: cl.phone ?? '', email: cl.email ?? '', company: cl.company ?? '', client_kind: cl.client_kind ?? '', legal_name: cl.legal_name ?? '', unp: cl.unp ?? '', legal_address: cl.legal_address ?? '', bank_details: cl.bank_details ?? '' })
    setLeads((l.data ?? []) as Lead[])
    setNotes((n.data ?? []) as Note[])
    setMsgs((m.data ?? []) as Msg[])
    void loadAgents()
  }, [id, loadAgents])

  useEffect(() => { load() }, [load])

  const toggleAgent = async (a: SaAgentView) => {
    const next = a.status === 'paused' ? 'active' : 'paused'
    const { error: err } = await supabase.from('sale_agents').update({ status: next }).eq('id', a.id)
    if (err) return setError('Не удалось изменить статус агента')
    setError('')
    setAgents((xs) => (xs ?? []).map((x) => (x.id === a.id ? { ...x, status: next } : x)))
  }

  const reissueKey = async (a: SaAgentView) => {
    if (!window.confirm(`Перевыпустить ключ агента «${a.name || 'AI-агент'}»? Скрипт на сайте клиента нужно будет заменить на новый.`)) return
    const key = 'sa_' + crypto.randomUUID().replace(/-/g, '')
    const { error: err } = await supabase.from('sale_agents').update({ public_key: key }).eq('id', a.id)
    if (err) return setError('Не удалось перевыпустить ключ')
    setError('')
    setAgents((xs) => (xs ?? []).map((x) => (x.id === a.id ? { ...x, public_key: key } : x)))
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!client) return
    setSaved('')
    const patch = { name: form.name.trim() || null, phone: form.phone.trim() || null, email: form.email.trim() || null, company: form.company.trim() || null, client_kind: form.client_kind || null, legal_name: form.legal_name.trim() || null, unp: form.unp.trim() || null, legal_address: form.legal_address.trim() || null, bank_details: form.bank_details.trim() || null }
    const { error: err } = await supabase.from('clients').update(patch).eq('id', client.id)
    if (err) setSaved(err.code === '23505' ? 'Такой телефон уже есть у другого клиента' : 'Не удалось сохранить')
    else { setSaved('Сохранено'); setClient({ ...client, ...patch }) }
  }

  const addNote = async (e: FormEvent) => {
    e.preventDefault()
    if (!client || !noteText.trim()) return
    const { error: err } = await supabase.from('lead_notes').insert({ client_id: client.id, text: noteText.trim(), source: 'admin', author_name: email })
    if (err) return setError('Не удалось сохранить заметку')
    setNoteText('')
    setError('')
    load()
  }

  const setLeadStatus = async (lid: string, status: Lead['status']) => {
    await supabase.from('leads').update({ status }).eq('id', lid)
    setLeads((ls) => ls.map((x) => (x.id === lid ? { ...x, status } : x)))
  }

  if (error && !client) return <div className="wrap"><BackLink to="/clients">Клиенты</BackLink><div className="err">{error}</div></div>
  if (!client) return <div className="empty">Загрузка…</div>

  const addAgentSite = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !newSitePkg || !newSiteTitle.trim() || newSiteBusy) return
    setNewSiteBusy(true)
    setNewSiteMsg('')
    try {
      const r = await fetch('/api/cabinet-admin?action=client_add_agent_site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: id, package_id: newSitePkg, title: newSiteTitle.trim(), domain: newSiteDomain.trim(), months: newSiteMonths }),
      })
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; order?: { number?: string; amount?: number } }
      if (!r.ok || !d.ok) { setNewSiteMsg('Не удалось: ' + (d.error || String(r.status))); return }
      setNewSiteMsg('Заказ ' + (d.order?.number ?? '') + ' на ' + (d.order?.amount ?? '') + ' BYN создан — подтвердите оплату в разделе «Оплата»')
      setNewSiteTitle('')
      setNewSiteDomain('')
      await loadAgents()
    } catch {
      setNewSiteMsg('Нет связи с сервером')
    } finally {
      setNewSiteBusy(false)
    }
  }

  const topicUrl = client.admin_topic_id && GROUP_LINK_ID ? `https://t.me/c/${GROUP_LINK_ID}/${client.admin_topic_id}` : ''

  return (
    <div className="wrap">
      <BackLink to="/clients">Клиенты</BackLink>
      <h1 className="h1">{clientTitle(client)}
        {client.consent_at && !client.opted_out_at && <span className="chip green">рассылки: да</span>}
        {client.opted_out_at && <span className="chip red">отписан</span>}
        {client.tg_user_id && <span className="chip">пишет боту</span>}
        {client.client_kind === 'legal' && <span className="chip">Юридическое лицо</span>}
        {client.client_kind === 'individual' && <span className="chip">Частное лицо</span>}
        <span className="sp" />
        <button type="button" className="ibtn danger" title="Удалить клиента" aria-label="Удалить клиента" onClick={async () => {
          const r = await deleteClient(client)
          if (r === 'deleted') nav('/clients'); else if (r === 'error') setError('Не удалось удалить клиента')
        }}><Icon name="trash" size={20} /></button>
      </h1>
      <div className="row hint">
        {(client.tg_username || client.phone || client.email) && <span><ContactLinks telegram={client.tg_username} phone={client.phone} email={client.email} /></span>}
        {topicUrl && <a href={topicUrl} target="_blank" rel="noreferrer">Тема диалога в Telegram</a>}
        <span>Источник: {client.source ?? '—'} · язык {client.language.toUpperCase()} · создан {fmtDate(client.created_at)}</span>
      </div>
      {error && <div className="err" role="alert">{error}</div>}

      <form className="card" onSubmit={save}>
        <h3>Контакты</h3>
        <div className="grid2">
          <div className="fld"><label>Тип клиента</label>
            <select value={form.client_kind} onChange={(e) => setForm({ ...form, client_kind: e.target.value as '' | 'individual' | 'legal' })}>
              <option value="">—</option>
              <option value="individual">Частное лицо</option>
              <option value="legal">Юридическое лицо</option>
            </select></div>
          <div className="fld"><label>Имя</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="fld"><label>Компания</label><input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
          <div className="fld"><label>Телефон</label><PhoneField value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} /></div>
          <div className="fld"><label>Почта</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        </div>
        {form.client_kind === 'legal' && (
          <div className="grid2" style={{ marginTop: 10 }}>
            <div className="fld"><label>Юридическое название</label><input value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} /></div>
            <div className="fld"><label>УНП</label><input value={form.unp} onChange={(e) => setForm({ ...form, unp: e.target.value.replace(/\D/g, '').slice(0, 9) })} inputMode="numeric" placeholder="9 цифр" /></div>
            <div className="fld"><label>Юридический адрес</label><input value={form.legal_address} onChange={(e) => setForm({ ...form, legal_address: e.target.value })} /></div>
            <div className="fld"><label>Банковские реквизиты</label><textarea rows={2} value={form.bank_details} onChange={(e) => setForm({ ...form, bank_details: e.target.value })} /></div>
          </div>
        )}
        <div className="row" style={{ marginTop: 10 }}><button className="btn primary">Сохранить</button>{saved && <span className="hint" role="status">{saved}</span>}</div>
      </form>

      <SendTemplate client={client} onSent={load} />

      <div className="card">
        <div className="row" style={{ alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Продукты Sale AI-агента</h3>
        </div>
        {agents === null && <div className="hint">Загрузка…</div>}
        {agents !== null && agents.length === 0 && (
          <div className="hint">
            Продуктов нет — появляются автоматически после оплаты пакета Sale AI-агента.
          </div>
        )}
        {(agents ?? []).map((a) => {
          const st = saStatus(a)
          const d = a.delivery ?? {}
          const secrets = a.secrets_enc ?? {}
          const addresses = d.email?.addresses ?? []
          const chatId = d.telegram?.chat_id ?? ''
          const webhookUrl = d.webhook?.url ?? ''
          const hasToken = saSecretSet(secrets.telegram_bot_token)
          const hasWebhookSecret = saSecretSet(secrets.webhook_secret)
          return (
            <div key={a.id} className="item" style={{ boxShadow: 'none', marginBottom: 10 }}>
              <div className="row">
                <b>{a.name || 'AI-агент'}</b>
                <span className={`chip ${st.chip}`}>{st.label}</span>
                <span className="sp" />
                <span className="hint">{a.project_title ?? 'Проект не привязан'}</span>
              </div>
              <div className="row hint" style={{ marginTop: 4 }}>
                <span>Сайт: {a.site_url ? <a href={a.site_url} target="_blank" rel="noreferrer">{a.site_url}</a> : '—'}</span>
                <span>ключ: <code>{saMaskKey(a.public_key)}</code></span>
                <span>создан: {fmtDate(a.created_at)}</span>
              </div>
              <div className="chips" style={{ marginTop: 8 }}>
                <span className="chip">кредиты периода: {a.period_left}</span>
                <span className="chip">докуплено: {a.topup_left}</span>
                <span className="chip green">всего: {a.total_left}</span>
                {a.period_end && <span className="chip">период до {fmtDate(a.period_end)}</span>}
                <span className="chip">сообщений: {a.messages}</span>
                <span className="chip">заявок: {a.leads_count}</span>
                <span className="chip">активность: {a.last_seen_at ? fmtDate(a.last_seen_at) : 'не было'}</span>
              </div>
              <div className="note" style={{ marginTop: 8 }}>
                <div className="hint">Доставка заявок</div>
                <div>Email: {addresses.length ? addresses.join(', ') : 'адреса не заданы'} · {d.email?.enabled ? 'включён' : 'выключен'}</div>
                <div>Telegram: chat_id {chatId || '—'} · {d.telegram?.enabled ? 'включён' : 'выключен'}</div>
                <div>Webhook: {webhookUrl || '—'} · {d.webhook?.enabled ? 'включён' : 'выключен'}</div>
                <div className="chips" style={{ marginTop: 6 }}>
                  <span className={`chip${hasToken ? ' green' : ''}`}>токен бота: {hasToken ? 'задан' : 'не задан'}</span>
                  <span className={`chip${hasWebhookSecret ? ' green' : ''}`}>секрет webhook: {hasWebhookSecret ? 'задан' : 'не задан'}</span>
                </div>
              </div>
              <div style={{ marginTop: 10 }}>
                <div className="hint">Последние заявки</div>
                {a.leads.length === 0 && <div className="hint">Заявок пока нет.</div>}
                {a.leads.map((l) => (
                  <div key={l.id} className="row" style={{ marginTop: 4 }}>
                    <b>{l.name || 'Без имени'}</b>
                    <span className="hint">{l.contact_text || '—'}</span>
                    <span className="sp" />
                    <span className="chip">{SA_LEAD_STATUS[l.status] ?? l.status}</span>
                    <span className="hint">{fmtDate(l.created_at)}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 10 }}>
                <div className="hint">Журнал доставки</div>
                {a.deliveries.length === 0 && <div className="hint">Доставок пока нет.</div>}
                {a.deliveries.map((dl) => (
                  <div key={dl.id} className="row" style={{ marginTop: 4 }}>
                    <span className="chip">{dl.channel}</span>
                    <span className={`chip ${SA_DELIVERY_CHIP[dl.status] ?? ''}`}>{SA_DELIVERY_LABEL[dl.status] ?? dl.status}</span>
                    {dl.last_error && <span className="err" style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{dl.last_error}</span>}
                    <span className="sp" />
                    <span className="hint">{fmtDate(dl.created_at)}</span>
                  </div>
                ))}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn" onClick={() => toggleAgent(a)}>{a.status === 'paused' ? 'Возобновить' : 'Приостановить'}</button>
                <button className="btn" onClick={() => reissueKey(a)}>Перевыпустить ключ</button>
                <Link className="btn" to="/sale-agent">Виджет Sale AI-агента</Link>
              </div>
            </div>
          )
        })}
        <div className="note" style={{ marginTop: 12 }}>
          <h4 style={{ margin: '0 0 4px' }}>Добавить второй сайт</h4>
          <div className="hint">Новый проект и заказ на пакет Sale AI-агента. Скидка второго сайта (25% у Профессионального и Бизнеса) применяется автоматически.</div>
          <form onSubmit={(e) => void addAgentSite(e)} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <input value={newSiteTitle} onChange={(e) => setNewSiteTitle(e.target.value)} placeholder="Название сайта" style={{ minWidth: 180 }} />
            <input value={newSiteDomain} onChange={(e) => setNewSiteDomain(e.target.value)} placeholder="Домен (необязательно)" style={{ minWidth: 160 }} />
            <select value={newSitePkg} onChange={(e) => setNewSitePkg(e.target.value)} aria-label="Пакет Sale AI-агента">
              <option value="">Пакет…</option>
              {agentPackages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <select value={newSiteMonths} onChange={(e) => setNewSiteMonths(Number(e.target.value))} aria-label="Период">
              <option value={1}>1 месяц</option>
              <option value={12}>12 месяцев (−20%)</option>
            </select>
            <button className="btn primary" disabled={newSiteBusy || !newSitePkg || !newSiteTitle.trim()}>{newSiteBusy ? 'Создаю…' : 'Добавить сайт'}</button>
          </form>
          {newSiteMsg && <div className="hint" role="status" style={{ marginTop: 6 }}>{newSiteMsg}</div>}
        </div>
      </div>

      <div className="card">
        <h3>Заметки ({notes.length})</h3>
        <form onSubmit={addNote} className="row" style={{ alignItems: 'stretch' }}>
          <textarea style={{ flex: 1, minHeight: 60 }} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Что обсуждали, что пообещали" />
          <button className="btn primary" disabled={!noteText.trim()}>Добавить</button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {notes.length === 0 && <div className="hint">Заметок пока нет.</div>}
          {notes.map((n) => (
            <div key={n.id}>
              <div className="hint">{fmtDate(n.created_at)} · {n.author_name ?? (n.source === 'form_comment' ? 'из формы' : '—')}</div>
              <div className="note"><Highlight text={n.text} words={words} /></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Заявки ({leads.length})</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {leads.length === 0 && <div className="hint">Заявок нет.</div>}
          {leads.map((l) => (
            <div key={l.id} className="item" style={{ boxShadow: 'none' }}>
              <div className="row"><b>{SERVICES[l.service_key ?? ''] ?? 'Заявка'}</b><span className="chip">{SOURCES[l.source] ?? l.source}</span><span className="sp" /><span className="hint">{fmtDate(l.created_at)}</span></div>
              {l.company && <div className="hint">{l.company}</div>}
              {l.comment && <div className="note" style={{ marginTop: 6 }}><Highlight text={l.comment} words={words} /></div>}
              {l.warnings.length > 0 && <div className="chips" style={{ marginTop: 6 }}>{l.warnings.map((w) => <span key={w} className="chip amber">{WARNINGS[w] ?? w}</span>)}</div>}
              <div style={{ marginTop: 8 }}>
                <select value={l.status} onChange={(e) => setLeadStatus(l.id, e.target.value as Lead['status'])} aria-label="Статус заявки">
                  {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Переписка с ботом ({msgs.length})</h3>
        {msgs.length === 0 ? <div className="hint">Клиент ещё не писал боту.</div> : (
          <div className="chat">
            {msgs.map((m) => (
              <div key={m.id} className={`msg ${m.direction === 'in' ? '' : 'admin'}`}>
                <div className="hint">{m.direction === 'in' ? 'Клиент' : 'Студия'} · {fmtDate(m.created_at)}</div>
                {m.text ?? `[${m.kind}]`}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
