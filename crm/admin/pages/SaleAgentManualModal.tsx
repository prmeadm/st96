// Ручное продление Sale AI-агента из раздела «Sale AI-агент»:
// можно сменить/продлить пакет, добавить любое количество кредитов и возобновить агента.
import { useCallback, useEffect, useState } from 'react'
import { callApi } from '../api'
import { fmtDate } from '../types'
import { Icon } from '../ui/Icon'
import type { AdminAgent } from './SaleAgentPage'
import './crm.css'
import './leads.css'

type PackageOption = { id: string; code: string; title: string; kind: string; credits: number | null; is_active: boolean }
type ProductLite = { package_code: string | null; package_title: string | null; credits?: { period_end: string | null; total_left: number } | null }

const ERR: Record<string, string> = {
  agent_not_found: 'Агент не найден',
  project_required: 'У агента нет проекта — продление невозможно',
  nothing_to_apply: 'Укажите пакет или количество кредитов',
  period_required: 'Нет активного периода — выберите пакет и срок',
  package_not_found: 'Пакет не найден или неактивен',
  credits_failed: 'Не удалось начислить кредиты',
  period_update_failed: 'Не удалось продлить период',
  period_create_failed: 'Не удалось создать период',
  period_expire_failed: 'Не удалось закрыть старый период',
  project_update_failed: 'Не удалось обновить проект',
  resume_failed: 'Не удалось возобновить агента',
  packages_failed: 'Не удалось загрузить пакеты',
}

async function getJson(url: string): Promise<{ ok: boolean; data: Record<string, any> }> {
  const r = await fetch(url).catch(() => null)
  if (!r) return { ok: false, data: {} }
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, any> }
}

const agentName = (a: AdminAgent): string => a.clients?.name || a.clients?.company || a.clients?.email || 'Виджет'

export default function SaleAgentManualModal({ agent, onClose, onDone }: { agent: AdminAgent; onClose: () => void; onDone: (message: string) => void }) {
  const [packages, setPackages] = useState<PackageOption[]>([])
  const [product, setProduct] = useState<ProductLite | null>(null)
  const [packageId, setPackageId] = useState('')
  const [months, setMonths] = useState('1')
  const [credits, setCredits] = useState('')
  const [resume, setResume] = useState(true)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [pkgRes, prodRes] = await Promise.all([
        getJson(`/api/cabinet-admin?action=client_packages&client_id=${encodeURIComponent(agent.client_id)}`),
        getJson(`/api/cabinet-admin?action=sale_agent&id=${encodeURIComponent(agent.id)}`),
      ])
      if (!pkgRes.ok) {
        const code = typeof pkgRes.data.error === 'string' ? pkgRes.data.error : 'packages_failed'
        throw new Error(ERR[code] || code)
      }
      const list = ((pkgRes.data.packages ?? []) as PackageOption[]).filter((p) => p.kind === 'agent' && p.is_active)
      setPackages(list)
      const p = prodRes.ok ? (prodRes.data.product as ProductLite | null) : null
      setProduct(p)
      const cur = p?.package_code ? list.find((x) => x.code === p.package_code) : null
      setPackageId(cur?.id ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить пакеты')
    } finally {
      setLoading(false)
    }
  }, [agent.client_id, agent.id])

  useEffect(() => {
    void load()
  }, [load])

  const submit = async () => {
    const add = credits.trim() === '' ? 0 : Number(credits)
    const m = packageId ? Number(months) : 1
    if (!Number.isInteger(add) || add < 0 || add > 1_000_000_000) {
      setError('Количество кредитов должно быть целым числом от 0 до 1 000 000 000')
      return
    }
    if (packageId && (!Number.isInteger(m) || m < 1 || m > 24)) {
      setError('Срок должен быть от 1 до 24 месяцев')
      return
    }
    setBusy(true)
    setError('')
    const r = await callApi<{ period?: { period_end: string; credits_limit: number } | null; credits_added?: number; resumed?: boolean }>(
      '/api/cabinet-admin?action=sale_agent_manual_grant',
      { agent_id: agent.id, package_id: packageId || null, months: m, credits: add, resume },
    )
    setBusy(false)
    if (!r.ok) {
      setError(ERR[r.error] || r.error)
      return
    }
    const parts: string[] = []
    if (r.data.period) parts.push(`пакет до ${fmtDate(r.data.period.period_end)} · лимит ${r.data.period.credits_limit}`)
    if (r.data.credits_added) parts.push(`добавлено кредитов: ${r.data.credits_added}`)
    if (r.data.resumed) parts.push('агент возобновлён')
    onDone(parts.length ? `Сохранено: ${parts.join('; ')}` : 'Сохранено')
  }

  const selected = packages.find((p) => p.id === packageId) ?? null
  const currentCode = product?.package_code ?? null
  const hint = selected
    ? selected.code === currentCode
      ? 'Текущий пакет будет продлён: срок увеличится, кредиты пакета добавятся к лимиту.'
      : 'Пакет будет заменён: прежний активный период агента закроется, начнётся новый период.'
    : 'Пакет не меняется — будут только начислены кредиты и/или снята пауза.'

  return (
    <div className="lx-ov" onClick={onClose}>
      <div className="lx-modal sam" role="dialog" aria-modal="true" aria-label={`Ручное продление — ${agentName(agent)}`} onClick={(e) => e.stopPropagation()}>
        <div className="lx-h">
          <b>Ручное продление — {agentName(agent)}</b>
          <span className="sp" />
          <button type="button" className="x" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>
        </div>
        <div className="lx-b" style={{ padding: '12px 16px' }}>
          {error && <div className="err" role="alert">{error}</div>}
          {loading && <div className="empty">Загрузка пакетов…</div>}
          {!loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="hint">
                Текущий пакет: {product?.package_title || (currentCode ? currentCode : 'не выбран')} · остаток кредитов: {(product?.credits?.total_left ?? agent.credits?.total_left ?? 0).toLocaleString('ru-RU')}
                {product?.credits?.period_end ? ` · до ${fmtDate(product.credits.period_end)}` : ''}
              </div>
              <div className="fld">
                <label htmlFor="samg-package">Пакет</label>
                <select id="samg-package" value={packageId} onChange={(e) => setPackageId(e.target.value)}>
                  <option value="">Не менять пакет</option>
                  {packages.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.code}</option>)}
                </select>
              </div>
              {packageId && (
                <div className="fld">
                  <label htmlFor="samg-months">Срок, месяцев</label>
                  <input id="samg-months" type="number" min={1} max={24} value={months} onChange={(e) => setMonths(e.target.value)} />
                </div>
              )}
              <div className="fld">
                <label htmlFor="samg-credits">Добавить кредитов</label>
                <input id="samg-credits" type="number" min={0} step={1} value={credits} onChange={(e) => setCredits(e.target.value)} placeholder="0" />
              </div>
              {agent.status === 'paused' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={resume} onChange={(e) => setResume(e.target.checked)} />
                  Возобновить агента после продления
                </label>
              )}
              <div className="hint">{hint}</div>
              <div className="row">
                <button type="button" className="btn primary" onClick={() => void submit()} disabled={busy || loading}>{busy ? 'Применяем…' : 'Применить'}</button>
                <button type="button" className="btn" onClick={onClose}>Отмена</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
