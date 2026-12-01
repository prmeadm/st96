import { useEffect, useState } from 'react'
import { callApi } from '../api'

type Admin = { user_id: string; email: string | null; name: string | null; surname: string | null; phone: string | null; role: string; invited_at: string | null; created_at: string }

const ROLES: [string, string][] = [
  ['owner', 'Владелец'],
  ['manager', 'Менеджер'],
  ['support', 'Поддержка'],
  ['analyst', 'Аналитик'],
  ['billing', 'Бухгалтер'],
]

const emptyForm = { name: '', surname: '', email: '', phone: '', role: 'manager' }

export default function StaffPage() {
  const [rows, setRows] = useState<Admin[] | null>(null)
  const [denied, setDenied] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(emptyForm)

  const load = async () => {
    const r = await callApi<{ items: Admin[] }>('/api/admin-staff?action=list', {})
    if (r.ok) { setRows(r.data.items); setDenied(false); setMsg('') }
    else if (r.error === 'Forbidden') { setDenied(true) }
    else setMsg(r.error)
  }
  useEffect(() => { void load() }, [])

  const run = async (action: string, body: Record<string, unknown>) => {
    setBusy(true); setMsg('')
    const r = await callApi('/api/admin-staff?action=' + action, body)
    setBusy(false)
    if (r.ok) { setMsg('Сохранено') ; await load() } else setMsg(r.error)
  }

  const invite = () => {
    if (!form.email.includes('@')) { setMsg('Введите корректный email') ; return }
    if (!form.name.trim()) { setMsg('Укажите имя') ; return }
    void run('invite', { ...form, name: form.name.trim(), surname: form.surname.trim(), phone: form.phone.trim() })
    setForm(emptyForm)
  }

  const set = (k: keyof typeof emptyForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  if (denied) {
    return (
      <div className="wrap">
        <h1 className="h1">Права и сотрудники</h1>
        <div className="card"><p className="hint">Управлять сотрудниками и ролями может только владелец.</p></div>
      </div>
    )
  }

  return (
    <div className="wrap">
      <h1 className="h1">Права и сотрудники</h1>
      <p className="hint">Назначайте роли сотрудникам и выдавайте доступ в админ-панель. Новый сотрудник получит письмо с логином, паролем и ссылкой для входа.</p>

      <div className="card">
        <h3>Новый сотрудник</h3>
        <div className="row">
          <input placeholder="Имя" value={form.name} onChange={set('name')} style={{ maxWidth: 200 }} />
          <input placeholder="Фамилия" value={form.surname} onChange={set('surname')} style={{ maxWidth: 200 }} />
          <input placeholder="Email" type="email" value={form.email} onChange={set('email')} style={{ maxWidth: 260 }} />
          <input placeholder="Телефон" value={form.phone} onChange={set('phone')} style={{ maxWidth: 200 }} />
          <select value={form.role} onChange={set('role')} style={{ maxWidth: 160 }}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn primary" disabled={busy} onClick={invite}>Добавить и отправить приглашение</button>
        </div>
      </div>

      {msg && <p className="hint">{msg}</p>}

      <div className="card">
        <h3>Сотрудники</h3>
        {rows === null ? <p className="hint">Загрузка…</p> : rows.length === 0 ? <p className="hint">Сотрудников пока нет.</p> : (
          <table className="tbl">
            <thead><tr><th>Сотрудник</th><th>Email</th><th>Телефон</th><th>Роль</th><th>Приглашён</th><th></th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.user_id}>
                  <td>{[a.name, a.surname].filter(Boolean).join(' ') || '—'}</td>
                  <td>{a.email || '—'}</td>
                  <td>{a.phone || '—'}</td>
                  <td>
                    <select value={a.role} style={{ maxWidth: 160 }} onChange={(e) => void run('update', { user_id: a.user_id, role: e.target.value })}>
                      {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td>{a.invited_at ? new Date(a.invited_at).toLocaleDateString('ru-RU') : '—'}</td>
                  <td>
                    <button className="btn danger" disabled={busy} onClick={() => { if (window.confirm('Убрать доступ для ' + ((a.name || a.email) || 'сотрудника') + '?')) void run('remove', { user_id: a.user_id }) }}>Убрать доступ</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

