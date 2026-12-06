// Таб «База знаний и виджет»: текст базы, настройки виджета и предпросмотр приветствия.

import { useState } from 'react'
import type { AgentWidgetConfig, CabinetProductDetail } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

const MAX_KNOWLEDGE = 20000
const MIN_KNOWLEDGE = 200

export default function KnowledgeTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx
  const [knowledge, setKnowledge] = useState(product.knowledge_text ?? '')
  const [knowledgeBusy, setKnowledgeBusy] = useState(false)
  const [knowledgeMsg, setKnowledgeMsg] = useState<string | null>(null)
  const [config, setConfig] = useState<AgentWidgetConfig>(product.config)
  const [configBusy, setConfigBusy] = useState(false)
  const [configMsg, setConfigMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const patch = <K extends keyof AgentWidgetConfig>(key: K, value: AgentWidgetConfig[K]) =>
    setConfig((prev) => ({ ...prev, [key]: value }))

  const saveKnowledge = async () => {
    // Сервер обрежет и сохранит короткий текст, но агент останется неготовым — лучше сказать сразу.
    if (knowledge.trim().length < MIN_KNOWLEDGE) {
      setError(t.knowledgeMinHint)
      return
    }
    setKnowledgeBusy(true)
    setKnowledgeMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, knowledge_text: knowledge }),
      })
      ctx.onChanged(d.product)
      setKnowledgeMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setKnowledgeBusy(false)
    }
  }

  const saveConfig = async () => {
    // Сервер молча подставит прежние значения для невалидных полей — валидируем до запроса.
    if (!config.name.trim()) {
      setError(t.nameRequired)
      return
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(config.accent)) {
      setError(t.accentInvalid)
      return
    }
    const privacy = (config.privacy_url ?? '').trim()
    if (privacy && !/^https:\/\/[^\s]+\.[^\s]+/.test(privacy)) {
      setError(t.privacyUrlInvalid)
      return
    }
    setConfigBusy(true)
    setConfigMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({
          id: product.agent_id,
          config: {
            name: config.name,
            greeting: config.greeting,
            tone: config.tone,
            accent: config.accent,
            position: config.position,
            lang: config.lang,
            privacy_url: config.privacy_url ?? '',
          },
        }),
      })
      ctx.onChanged(d.product)
      setConfig(d.product.config)
      setConfigMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setConfigBusy(false)
    }
  }

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const inputClass =
    'min-h-11 w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60'
  const labelClass = 'block text-xs text-paper-dim'

  const tones: { value: AgentWidgetConfig['tone']; label: string }[] = [
    { value: 'friendly', label: t.toneFriendly },
    { value: 'expert', label: t.toneExpert },
    { value: 'concise', label: t.toneConcise },
    { value: 'sales', label: t.toneSales },
  ]

  const tooShort = knowledge.trim().length < MIN_KNOWLEDGE

  return (
    <div className="mt-6 space-y-6">
      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.knowledgeTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.knowledgeLead}</p>
        <textarea
          value={knowledge}
          maxLength={MAX_KNOWLEDGE}
          rows={10}
          onChange={(e) => setKnowledge(e.target.value)}
          placeholder={t.knowledgePlaceholder}
          className={inputClass + ' mt-3 resize-y leading-relaxed'}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={tooShort ? 'text-[#ff8a3d]' : 'text-paper-dim'}>{tooShort ? t.knowledgeMinHint : ''}</span>
          <span className="text-paper-dim">{t.chars(knowledge.length, MAX_KNOWLEDGE)}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void saveKnowledge()}
            disabled={knowledgeBusy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {knowledgeBusy ? t.saving : t.saveKnowledge}
          </button>
          {knowledgeMsg && <p className="text-sm text-acid">{knowledgeMsg}</p>}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.widgetTitle}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            {t.widgetName}
            <input value={config.name} maxLength={80} onChange={(e) => patch('name', e.target.value)} className={inputClass + ' mt-1'} />
          </label>
          <label className={labelClass}>
            {t.widgetTone}
            <select value={config.tone} onChange={(e) => patch('tone', e.target.value as AgentWidgetConfig['tone'])} className={inputClass + ' mt-1'}>
              {tones.map((tone) => (
                <option key={tone.value} value={tone.value}>
                  {tone.label}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass + ' sm:col-span-2'}>
            {t.widgetGreeting}
            <textarea
              value={config.greeting}
              maxLength={500}
              rows={2}
              onChange={(e) => patch('greeting', e.target.value)}
              className={inputClass + ' mt-1 resize-y'}
            />
          </label>
          <label className={labelClass}>
            {t.widgetAccent}
            <span className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(config.accent) ? config.accent : '#d8ff3f'}
                onChange={(e) => patch('accent', e.target.value)}
                className="h-11 w-14 cursor-pointer rounded-xl border border-ink-line bg-ink p-1"
              />
              <input value={config.accent} maxLength={7} onChange={(e) => patch('accent', e.target.value)} className={inputClass} />
            </span>
          </label>
          <label className={labelClass}>
            {t.widgetPosition}
            <select value={config.position} onChange={(e) => patch('position', e.target.value as AgentWidgetConfig['position'])} className={inputClass + ' mt-1'}>
              <option value="right">{t.positionRight}</option>
              <option value="left">{t.positionLeft}</option>
            </select>
          </label>
          <label className={labelClass}>
            {t.widgetLang}
            <select value={config.lang} onChange={(e) => patch('lang', e.target.value as AgentWidgetConfig['lang'])} className={inputClass + ' mt-1'}>
              <option value="ru">{t.widgetLangRu}</option>
              <option value="en">{t.widgetLangEn}</option>
            </select>
          </label>
          <label className={labelClass}>
            {t.privacyUrl}
            <input
              value={config.privacy_url ?? ''}
              onChange={(e) => patch('privacy_url', e.target.value.trim() || null)}
              placeholder={t.privacyUrlPlaceholder}
              inputMode="url"
              className={inputClass + ' mt-1'}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void saveConfig()}
            disabled={configBusy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {configBusy ? t.saving : t.saveWidget}
          </button>
          {configMsg && <p className="text-sm text-acid">{configMsg}</p>}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.previewTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.previewHint}</p>
        <div className="mt-3 rounded-2xl border border-ink-line bg-ink p-4">
          <div className="ml-auto max-w-sm rounded-2xl border border-ink-line bg-ink-soft p-4" style={{ borderColor: config.accent }}>
            <p className="text-sm font-semibold text-paper">{config.name || t.unnamed}</p>
            <p className="mt-2 text-sm text-paper-dim">{config.greeting || '—'}</p>
            <span
              className="mt-3 inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold"
              style={{ background: config.accent, color: '#0b0d0a' }}
            >
              {t.previewButton}
            </span>
          </div>
        </div>
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
    </div>
  )
}
