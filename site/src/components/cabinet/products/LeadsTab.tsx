// Таб «Заявки»: каналы доставки, секреты (только в режиме ввода), тестовая заявка, последние заявки.

import { useState } from 'react'
import type { AgentDelivery, CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import { fmtDateTime, leadStatusLabel } from './util'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

type Channel = 'email' | 'telegram' | 'webhook'

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i

type TestResult = { channel: string; status: string; error?: string }

export default function LeadsTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx
  const [delivery, setDelivery] = useState<AgentDelivery>(product.delivery)
  const [emailInput, setEmailInput] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [deliveryBusy, setDeliveryBusy] = useState(false)
  const [deliveryMsg, setDeliveryMsg] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [tokenBusy, setTokenBusy] = useState(false)
  const [tokenMsg, setTokenMsg] = useState<string | null>(null)
  const [secret, setSecret] = useState('')
  const [secretBusy, setSecretBusy] = useState(false)
  const [secretMsg, setSecretMsg] = useState<string | null>(null)
  const [testChannel, setTestChannel] = useState<'all' | Channel>('all')
  const [testBusy, setTestBusy] = useState(false)
  const [testResults, setTestResults] = useState<TestResult[] | null>(null)
  const [testMsg, setTestMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const saveDelivery = async () => {
    setDeliveryBusy(true)
    setDeliveryMsg(null)
    setError(null)
    // Зеркалим нормализацию сервера: иначе неверные значения молча отключают канал.
    const tg = delivery.telegram
    const wh = delivery.webhook
    if (delivery.email.enabled && delivery.email.addresses.length === 0) {
      setError(errText('email_required', lang))
      setDeliveryBusy(false)
      return
    }
    if (tg.enabled && !tg.chat_id) {
      setError(t.chatIdInvalid)
      setDeliveryBusy(false)
      return
    }
    if (tg.chat_id && !/^-?\d{3,32}$/.test(tg.chat_id)) {
      setError(t.chatIdInvalid)
      setDeliveryBusy(false)
      return
    }
    if (tg.thread_id && !/^\d{1,16}$/.test(tg.thread_id)) {
      setError(t.threadIdInvalid)
      setDeliveryBusy(false)
      return
    }
    if (wh.enabled && !wh.url) {
      setError(t.webhookUrlRequired)
      setDeliveryBusy(false)
      return
    }
    if (wh.url && !/^https:\/\//i.test(wh.url)) {
      setError(t.webhookUrlInvalid)
      setDeliveryBusy(false)
      return
    }
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({
          id: product.agent_id,
          delivery: {
            email: { enabled: delivery.email.enabled, addresses: delivery.email.addresses },
            telegram: { enabled: delivery.telegram.enabled, chat_id: delivery.telegram.chat_id, thread_id: delivery.telegram.thread_id },
            webhook: { enabled: delivery.webhook.enabled, url: delivery.webhook.url },
          },
        }),
      })
      ctx.onChanged(d.product)
      setDelivery(d.product.delivery)
      setDeliveryMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setDeliveryBusy(false)
    }
  }

  const saveToken = async (clear: boolean) => {
    if (!clear && token.trim().length < 10) {
      setError(t.tokenTooShort)
      return
    }
    setTokenBusy(true)
    setTokenMsg(null)
    setError(null)
    try {
      const body = clear
        ? { id: product.agent_id, clear_secrets: ['telegram_bot_token'] }
        : { id: product.agent_id, secrets: { telegram_bot_token: token.trim() } }
      const d = await api<{ product: CabinetProductDetail }>('product_save', { method: 'POST', body: JSON.stringify(body) })
      ctx.onChanged(d.product)
      setDelivery(d.product.delivery)
      setToken('')
      setTokenMsg(clear ? t.saved : t.tokenSaved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setTokenBusy(false)
    }
  }

  const saveSecret = async () => {
    if (secret.trim().length > 0 && secret.trim().length < 10) {
      setError(t.secretTooShort)
      return
    }
    setSecretBusy(true)
    setSecretMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, secrets: { webhook_secret: secret.trim() } }),
      })
      ctx.onChanged(d.product)
      setDelivery(d.product.delivery)
      setSecret('')
      setSecretMsg(t.webhookSecretSaved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setSecretBusy(false)
    }
  }

  const addEmail = () => {
    const value = emailInput.trim()
    if (!value) return
    if (!EMAIL_RE.test(value)) {
      setEmailError(t.emailInvalid)
      return
    }
    setEmailError(null)
    setDelivery((prev) => ({
      ...prev,
      email: { enabled: true, addresses: Array.from(new Set([...prev.email.addresses, value])).slice(0, 5) },
    }))
    setEmailInput('')
  }

  const removeEmail = (address: string) => {
    setDelivery((prev) => ({ ...prev, email: { ...prev.email, addresses: prev.email.addresses.filter((a) => a !== address) } }))
  }

  const sendTest = async () => {
    setTestBusy(true)
    setTestResults(null)
    setTestMsg(null)
    setError(null)
    try {
      const d = await api<{ results: TestResult[] }>('product_test_lead', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, channel: testChannel === 'all' ? undefined : testChannel }),
      })
      setTestResults(d.results)
      const delivered = d.results.some((r) => r.status === 'sent' || r.status === 'pending')
      setTestMsg(delivered ? t.testSent : t.testFailed)
      await ctx.onReload()
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'request_failed', lang))
    } finally {
      setTestBusy(false)
    }
  }

  const resultLabel = (status: string) =>
    status === 'sent' || status === 'pending' ? t.resultSent : status === 'skipped' ? t.resultSkipped : t.resultFailed

  const toggleClass = 'h-4 w-4 accent-[#d8ff3f]'
  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const inputClass =
    'min-h-11 w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60'

  return (
    <div className="mt-6 space-y-6">
      <p className="text-sm text-paper-dim">{t.leadsLead}</p>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.emailTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.emailHint}</p>
        <label className="mt-3 flex items-center gap-2 text-sm text-paper-dim">
          <input
            type="checkbox"
            checked={delivery.email.enabled}
            onChange={(e) => setDelivery((prev) => ({ ...prev, email: { ...prev.email, enabled: e.target.checked } }))}
            className={toggleClass}
          />
          {delivery.email.enabled ? t.enabled : t.disabled}
        </label>
        <ul className="mt-3 space-y-2">
          {delivery.email.addresses.map((address) => (
            <li key={address} className="flex items-center justify-between gap-3 rounded-xl border border-ink-line bg-ink px-3 py-2">
              <span className="truncate text-sm text-paper">{address}</span>
              <button
                type="button"
                onClick={() => removeEmail(address)}
                className="shrink-0 text-xs text-paper-dim underline-offset-4 hover:text-paper hover:underline"
              >
                {t.remove}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <input
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addEmail()
            }}
            placeholder={t.emailPlaceholder}
            inputMode="email"
            className={inputClass + ' min-w-0 flex-1'}
          />
          <button
            type="button"
            onClick={addEmail}
            className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition hover:text-paper"
          >
            {t.addAddress}
          </button>
        </div>
        {emailError && <p className="mt-2 text-xs text-[#ff8a3d]">{emailError}</p>}
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.telegramTitle}</h3>
        <label className="mt-2 flex items-center gap-2 text-sm text-paper-dim">
          <input
            type="checkbox"
            checked={delivery.telegram.enabled}
            onChange={(e) => setDelivery((prev) => ({ ...prev, telegram: { ...prev.telegram, enabled: e.target.checked } }))}
            className={toggleClass}
          />
          {delivery.telegram.enabled ? t.enabled : t.disabled}
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-paper-dim">
            {t.chatIdLabel}
            <input
              value={delivery.telegram.chat_id ?? ''}
              onChange={(e) => setDelivery((prev) => ({ ...prev, telegram: { ...prev.telegram, chat_id: e.target.value.trim() || null } }))}
              placeholder={t.chatIdPlaceholder}
              className={inputClass + ' mt-1'}
            />
            <span className="mt-1 block text-[11px] text-paper-dim">{t.chatIdHint}</span>
          </label>
          <label className="block text-xs text-paper-dim">
            {t.threadIdLabel}
            <input
              value={delivery.telegram.thread_id ?? ''}
              onChange={(e) => setDelivery((prev) => ({ ...prev, telegram: { ...prev.telegram, thread_id: e.target.value.trim() || null } }))}
              placeholder={t.threadIdPlaceholder}
              className={inputClass + ' mt-1'}
            />
          </label>
        </div>

        <div className="mt-4 border-t border-ink-line pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs tracking-[0.12em] text-paper-dim uppercase">{t.tokenLabel}</span>
            {delivery.telegram.has_token && (
              <span className="rounded-full border border-acid/50 bg-acid/10 px-2 py-0.5 text-[11px] text-acid">{t.tokenSaved}</span>
            )}
            {delivery.telegram.bot_username && <span className="text-xs text-paper-dim">@{delivery.telegram.bot_username}</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-start gap-2">
            <input
              type="password"
              value={token}
              autoComplete="new-password"
              onChange={(e) => setToken(e.target.value)}
              placeholder={t.tokenPlaceholder}
              className={inputClass + ' min-w-0 flex-1'}
            />
            <button
              type="button"
              onClick={() => void saveToken(false)}
              disabled={tokenBusy || token.trim().length === 0}
              className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-50"
            >
              {tokenBusy ? t.saving : t.saveToken}
            </button>
            {delivery.telegram.has_token && (
              <button
                type="button"
                onClick={() => void saveToken(true)}
                disabled={tokenBusy}
                className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition hover:text-paper disabled:opacity-50"
              >
                {t.clearToken}
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-paper-dim">{t.tokenHint}</p>
          {tokenMsg && <p className="mt-1 text-sm text-acid">{tokenMsg}</p>}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.webhookTitle}</h3>
        <label className="mt-2 flex items-center gap-2 text-sm text-paper-dim">
          <input
            type="checkbox"
            checked={delivery.webhook.enabled}
            onChange={(e) => setDelivery((prev) => ({ ...prev, webhook: { ...prev.webhook, enabled: e.target.checked } }))}
            className={toggleClass}
          />
          {delivery.webhook.enabled ? t.enabled : t.disabled}
        </label>
        <label className="mt-3 block text-xs text-paper-dim">
          {t.webhookUrlLabel}
          <input
            value={delivery.webhook.url ?? ''}
            onChange={(e) => setDelivery((prev) => ({ ...prev, webhook: { ...prev.webhook, url: e.target.value.trim() || null } }))}
            placeholder={t.webhookUrlPlaceholder}
            inputMode="url"
            className={inputClass + ' mt-1'}
          />
        </label>
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <input
            type="password"
            value={secret}
            autoComplete="new-password"
            onChange={(e) => setSecret(e.target.value)}
            placeholder={delivery.webhook.has_secret ? t.webhookSecretSaved : t.webhookSecretLabel}
            className={inputClass + ' min-w-0 flex-1'}
          />
          <button
            type="button"
            onClick={() => void saveSecret()}
            disabled={secretBusy || secret.trim().length === 0}
            className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-4 text-sm text-paper-dim transition hover:text-paper disabled:opacity-50"
          >
            {secretBusy ? t.saving : t.save}
          </button>
        </div>
        <p className="mt-2 text-xs text-paper-dim">{t.webhookSecretHint}</p>
        {secretMsg && <p className="mt-1 text-sm text-acid">{secretMsg}</p>}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void saveDelivery()}
          disabled={deliveryBusy}
          className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
        >
          {deliveryBusy ? t.saving : t.saveDelivery}
        </button>
        {deliveryMsg && <p className="text-sm text-acid">{deliveryMsg}</p>}
      </div>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.testTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.testHint}</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block text-xs text-paper-dim">
            {t.testChannelLabel}
            <select
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value as 'all' | Channel)}
              className={inputClass + ' mt-1 min-h-11'}
            >
              <option value="all">{t.testAll}</option>
              <option value="email">{t.emailTitle}</option>
              <option value="telegram">{t.telegramTitle}</option>
              <option value="webhook">{t.webhookTitle}</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void sendTest()}
            disabled={testBusy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {testBusy ? t.testing : t.testSend}
          </button>
        </div>
        {testMsg && <p className={'mt-2 text-sm ' + (testResults?.some((r) => r.status === 'sent' || r.status === 'pending') ? 'text-acid' : 'text-[#ff8a3d]')}>{testMsg}</p>}
        {testResults && testResults.length > 0 && (
          <div className="mt-3">
            <p className="text-xs tracking-[0.12em] text-paper-dim uppercase">{t.resultsTitle}</p>
            <ul className="mt-2 space-y-1.5">
              {testResults.map((r) => (
                <li key={r.channel} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={r.status === 'sent' || r.status === 'pending' ? 'text-acid' : 'text-[#ff8a3d]'}>
                    {r.status === 'sent' || r.status === 'pending' ? '✓' : '!'}
                  </span>
                  <span className="text-paper">{r.channel}</span>
                  <span className="text-paper-dim">{resultLabel(r.status)}</span>
                  {r.error && <span className="text-xs text-paper-dim">— {r.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.recentTitle}</h3>
        {product.leads_recent.length === 0 ? (
          <p className="mt-2 text-sm text-paper-dim">{t.recentEmpty}</p>
        ) : (
          <div className="mt-3 divide-y divide-ink-line">
            {product.leads_recent.map((lead) => (
              <div key={lead.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-paper">
                    {lead.name || t.leadName}
                    {lead.contact ? ' · ' + lead.contact : ''}
                  </p>
                  <span className="text-xs text-paper-dim">{fmtDateTime(lead.created_at, lang)}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-paper-dim">
                  <span className="rounded-full border border-ink-line px-2 py-0.5">{leadStatusLabel(t, lead.status)}</span>
                  {lead.delivered.length > 0 && (
                    <span className="text-acid">{t.leadDelivered}: {lead.delivered.join(', ')}</span>
                  )}
                  {lead.failed.length > 0 && (
                    <span className="text-[#ff8a3d]">{t.leadNotDelivered}: {lead.failed.join(', ')}</span>
                  )}
                  {lead.source_page && <span className="truncate">{lead.source_page}</span>}
                </div>
                {lead.context && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-paper-dim">{t.leadContext}</summary>
                    <p className="mt-1 text-xs text-paper-dim">{lead.context}</p>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
    </div>
  )
}
