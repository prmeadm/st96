// Таб «Подключение»: адрес сайта, код установки, перевыпуск ключа, инструкции, чек-лист.

import { useState } from 'react'
import type { CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import { copyText } from './util'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

const maskKey = (key: string): string => (key.length <= 12 ? key : key.slice(0, 8) + '…' + key.slice(-4))

export default function ConnectTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx
  const [siteUrl, setSiteUrl] = useState(product.site_url ?? '')
  const [siteBusy, setSiteBusy] = useState(false)
  const [siteMsg, setSiteMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [rotateArmed, setRotateArmed] = useState(false)
  const [rotateBusy, setRotateBusy] = useState(false)
  const [rotateMsg, setRotateMsg] = useState<string | null>(null)
  const [checkBusy, setCheckBusy] = useState(false)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const saveSite = async () => {
    setSiteBusy(true)
    setSiteMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, site_url: siteUrl.trim() }),
      })
      ctx.onChanged(d.product)
      setSiteMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setSiteBusy(false)
    }
  }

  const copySnippet = async () => {
    setCopyError(false)
    const ok = await copyText(product.embed_snippet)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } else {
      setCopyError(true)
    }
  }

  const rotateKey = async () => {
    if (!rotateArmed) {
      setRotateArmed(true)
      return
    }
    setRotateBusy(true)
    setRotateMsg(null)
    setError(null)
    try {
      const d = await api<{ public_key: string; embed_snippet: string; product: CabinetProductDetail }>('product_key_rotate', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id }),
      })
      ctx.onChanged(d.product)
      setRotateMsg(t.rotateSuccess)
      setRotateArmed(false)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'rotate_failed', lang))
    } finally {
      setRotateBusy(false)
    }
  }

  const checkInstall = async () => {
    setCheckBusy(true)
    setCheckMsg(null)
    setError(null)
    try {
      const fresh = await ctx.onReload()
      setCheckMsg(fresh?.readiness.install ? t.installOk : t.installPending)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'request_failed', lang))
    } finally {
      setCheckBusy(false)
    }
  }

  const readiness: { ok: boolean; label: string }[] = [
    { ok: product.readiness.install, label: t.readinessInstallLabel },
    { ok: product.readiness.delivery, label: t.readinessDeliveryLabel },
    { ok: product.readiness.knowledge, label: t.readinessKnowledgeLabel },
  ]

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-ink-line bg-ink-soft p-5">
        <h3 className="font-display text-base font-semibold">{t.siteUrlLabel}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.siteUrlHint}</p>
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <input
            value={siteUrl}
            onChange={(e) => setSiteUrl(e.target.value)}
            placeholder={t.siteUrlPlaceholder}
            inputMode="url"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60"
          />
          <button
            type="button"
            onClick={() => void saveSite()}
            disabled={siteBusy || !siteUrl.trim()}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:opacity-60"
          >
            {siteBusy ? t.saving : t.save}
          </button>
        </div>
        {siteMsg && <p className="mt-2 text-sm text-acid">{siteMsg}</p>}
      </section>

      <section className="rounded-2xl border border-ink-line bg-ink-soft p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold">{t.snippetTitle}</h3>
            <p className="mt-1 text-sm text-paper-dim">{t.snippetHint}</p>
          </div>
          <button
            type="button"
            onClick={() => void copySnippet()}
            className="inline-flex min-h-10 items-center rounded-full border border-ink-line px-4 text-sm text-paper transition-colors hover:border-acid/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
          >
            {copied ? t.copied : t.copy}
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-xl border border-ink-line bg-ink p-3 text-xs leading-relaxed text-paper-dim">
          <code className="break-all whitespace-pre-wrap">{product.embed_snippet}</code>
        </pre>
        {copyError && <p className="mt-2 text-xs text-[#ff8a3d]">{t.copyFailed}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-line pt-4">
          <span className="text-xs tracking-[0.12em] text-paper-dim uppercase">{t.keyLabel}</span>
          <code className="rounded-md border border-ink-line px-2 py-0.5 text-xs text-paper-dim">{maskKey(product.public_key)}</code>
          <button
            type="button"
            onClick={() => void rotateKey()}
            onBlur={() => setRotateArmed(false)}
            disabled={rotateBusy}
            className={
              'ml-auto inline-flex min-h-10 items-center rounded-full border px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:opacity-60 ' +
              (rotateArmed
                ? 'border-[#ff8a3d]/70 bg-[#ff8a3d]/10 text-[#ff8a3d]'
                : 'border-ink-line text-paper-dim hover:border-paper-dim/40 hover:text-paper')
            }
          >
            {rotateBusy ? t.saving : rotateArmed ? t.rotateConfirm : t.rotate}
          </button>
        </div>
        <p className="mt-2 text-xs text-paper-dim">{t.rotateWarning}</p>
        {rotateMsg && <p className="mt-1 text-sm text-acid">{rotateMsg}</p>}
      </section>

      <section className="rounded-2xl border border-ink-line bg-ink-soft p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold">{t.readinessTitle}</h3>
            <p className="mt-1 text-sm text-paper-dim">{t.readinessHint}</p>
          </div>
          <button
            type="button"
            onClick={() => void checkInstall()}
            disabled={checkBusy}
            className="inline-flex min-h-10 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition-colors hover:border-paper-dim/40 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:opacity-60"
          >
            {checkBusy ? t.checkInstallBusy : t.checkInstall}
          </button>
        </div>
        <ul className="mt-3 space-y-1.5 text-sm">
          {readiness.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={item.ok ? 'text-acid' : 'text-paper-dim'}>
                {item.ok ? '✓' : '—'}
              </span>
              <span className={item.ok ? 'text-paper' : 'text-paper-dim'}>{item.label}</span>
            </li>
          ))}
        </ul>
        {checkMsg && <p className={'mt-2 text-sm ' + (product.readiness.install ? 'text-acid' : 'text-paper-dim')}>{checkMsg}</p>}
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
    </div>
  )
}
