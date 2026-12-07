// Таб «Настройки»: установка скрипта на сайт клиента, технология продаж агента
// (методика, персона, настойчивость, глубина, запреты, свой промпт), база знаний и виджет.

import { useState } from 'react'
import type {
  CabinetProductDetail,
  DialogDepth,
  Persona,
  Platform,
  SalesMethodology,
} from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import ConnectTab from './ConnectTab'
import KnowledgeTab from './KnowledgeTab'
import CatalogTab from './CatalogTab'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

type Preset = { stored: string; label: string }

export default function SettingsTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // ── Установка скрипта: платформа + пошаговая инструкция ──────────────────
  const [platform, setPlatform] = useState<Platform>(product.install.platform)
  const [platformBusy, setPlatformBusy] = useState(false)
  const [platformMsg, setPlatformMsg] = useState<string | null>(null)
  const [platformError, setPlatformError] = useState<string | null>(null)

  const savePlatform = async (next: Platform) => {
    setPlatform(next)
    setPlatformBusy(true)
    setPlatformMsg(null)
    setPlatformError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, config: { platform: next } }),
      })
      ctx.onChanged(d.product)
      setPlatformMsg(t.saved)
    } catch (e) {
      setPlatformError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setPlatformBusy(false)
    }
  }

  // ── Технология продаж ────────────────────────────────────────────────────
  const presets: Preset[] = [
    { stored: 'Не обещать скидку', label: t.forbiddenDiscount },
    { stored: 'Не обсуждать конкурентов', label: t.forbiddenCompetitors },
    { stored: 'Не говорить от первого лица компании', label: t.forbiddenFirstPerson },
    { stored: 'Не упоминать бренды', label: t.forbiddenBrands },
  ]
  const presetStored = presets.map((p) => p.stored)

  const splitForbidden = (list: string[]) => ({
    presets: presets.filter((p) => list.includes(p.stored)).map((p) => p.stored),
    custom: list.filter((s) => !presetStored.includes(s)),
  })

  const init = splitForbidden(product.config.forbidden ?? [])
  const [methodology, setMethodology] = useState<SalesMethodology>(product.config.methodology)
  const [persona, setPersona] = useState<Persona>(product.config.persona)
  const [persistence, setPersistence] = useState<number>(product.config.persistence)
  const [depth, setDepth] = useState<DialogDepth>(product.config.depth)
  const [checkedPresets, setCheckedPresets] = useState<string[]>(init.presets)
  const [customRules, setCustomRules] = useState<string[]>(init.custom)
  const [customDraft, setCustomDraft] = useState('')
  const [customPrompt, setCustomPrompt] = useState(product.config.custom_prompt ?? '')

  const togglePreset = (stored: string) =>
    setCheckedPresets((prev) => (prev.includes(stored) ? prev.filter((s) => s !== stored) : [...prev, stored]))

  const addCustomRule = () => {
    const s = customDraft.trim()
    if (!s || customRules.includes(s)) return
    setCustomRules((prev) => [...prev, s])
    setCustomDraft('')
  }

  const removeCustomRule = (rule: string) => setCustomRules((prev) => prev.filter((r) => r !== rule))

  const save = async () => {
    setBusy(true)
    setMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({
          id: product.agent_id,
          config: {
            methodology,
            persona,
            persistence,
            depth,
            forbidden: [...checkedPresets, ...customRules],
            custom_prompt: customPrompt.trim() || null,
          },
        }),
      })
      ctx.onChanged(d.product)
      setMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setBusy(false)
    }
  }

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const inputClass =
    'min-h-11 w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60'
  const labelClass = 'block text-xs text-paper-dim'
  const chipClass = (active: boolean) =>
    'inline-flex min-h-10 items-center rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
    (active ? 'border-acid/60 bg-acid/10 text-paper' : 'border-ink-line text-paper-dim hover:text-paper')

  const methodologies: { value: SalesMethodology; label: string }[] = [
    { value: 'consultative', label: t.mthConsultative },
    { value: 'spin', label: t.mthSpin },
    { value: 'aida', label: t.mthAida },
    { value: 'challenger', label: t.mthChallenger },
    { value: 'pas', label: t.mthPas },
    { value: 'fab', label: t.mthFab },
    { value: 'strict_script', label: t.mthStrict },
    { value: 'custom', label: t.mthCustom },
  ]
  const personas: { value: Persona; label: string }[] = [
    { value: 'friendly', label: t.persFriendly },
    { value: 'expert', label: t.persExpert },
    { value: 'business', label: t.persBusiness },
    { value: 'youth', label: t.persYouth },
    { value: 'premium', label: t.persPremium },
    { value: 'humorous', label: t.persHumorous },
  ]
  const depths: { value: DialogDepth; label: string }[] = [
    { value: 'quick_lead', label: t.depthQuick },
    { value: 'balanced', label: t.depthBalanced },
    { value: 'deep', label: t.depthDeep },
  ]
  const showCustomPrompt = methodology === 'custom' || methodology === 'strict_script'

  return (
    <>
      {/* 1. Установка скрипта: адрес сайта, код, проверка (ConnectTab) */}
      <ConnectTab product={product} ctx={ctx} />

      {/* 2. Инструкция установки под платформу */}
      <div className="mt-6">
        <section className={sectionClass}>
          <h3 className="font-display text-base font-semibold">{t.installStepsTitle}</h3>
          <p className="mt-1 text-sm text-paper-dim">{t.platformHint}</p>

          <div className="mt-4 flex flex-wrap gap-2">
            {product.install.platforms.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => void savePlatform(p.key)}
                disabled={platformBusy}
                aria-pressed={platform === p.key}
                className={chipClass(platform === p.key)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {product.install.steps.length > 0 && (
            <ol className="mt-4 space-y-2">
              {product.install.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-paper">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-acid/10 font-display text-xs font-semibold text-acid">
                    {i + 1}
                  </span>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
          )}
          {platformMsg && <p className="mt-2 text-sm text-acid">{platformMsg}</p>}
          {platformError && <p className="mt-2 text-sm text-[#ff8a3d]">{platformError}</p>}
        </section>
      </div>

      {/* 3. Технология продаж */}
      <div className="mt-6">
        <section className={sectionClass}>
          <h3 className="font-display text-base font-semibold">{t.salesTechTitle}</h3>
          <p className="mt-1 text-sm text-paper-dim">{t.salesTechLead}</p>

          <div className="mt-5 space-y-5">
            <div>
              <p className={labelClass}>{t.methodologyLabel}</p>
              <p className="mt-1 text-xs text-paper-dim/70">{t.methodologyHint}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {methodologies.map((m) => (
                  <button key={m.value} type="button" onClick={() => setMethodology(m.value)} className={chipClass(methodology === m.value)}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className={labelClass}>{t.personaLabel}</p>
              <p className="mt-1 text-xs text-paper-dim/70">{t.personaHint}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {personas.map((p) => (
                  <button key={p.value} type="button" onClick={() => setPersona(p.value)} className={chipClass(persona === p.value)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className={labelClass}>{t.persistenceLabel}</p>
                <span className="text-xs text-acid">{persistence}/10</span>
              </div>
              <p className="mt-1 text-xs text-paper-dim/70">{t.persistenceHint}</p>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={persistence}
                onChange={(e) => setPersistence(Number(e.target.value))}
                className="mt-3 w-full accent-[#d8ff3f]"
              />
              <div className="mt-1 flex justify-between text-xs text-paper-dim">
                <span>{t.persistenceSoft}</span>
                <span>{t.persistenceHard}</span>
              </div>
            </div>

            <div>
              <p className={labelClass}>{t.depthLabel}</p>
              <p className="mt-1 text-xs text-paper-dim/70">{t.depthHint}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {depths.map((d) => (
                  <button key={d.value} type="button" onClick={() => setDepth(d.value)} className={chipClass(depth === d.value)}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className={labelClass}>{t.forbiddenTitle}</p>
              <p className="mt-1 text-xs text-paper-dim/70">{t.forbiddenLead}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {presets.map((p) => (
                  <button
                    key={p.stored}
                    type="button"
                    onClick={() => togglePreset(p.stored)}
                    aria-pressed={checkedPresets.includes(p.stored)}
                    className={chipClass(checkedPresets.includes(p.stored))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <p className="mt-4 text-xs text-paper-dim">{t.forbiddenCustomLabel}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addCustomRule()
                    }
                  }}
                  placeholder={t.forbiddenPlaceholder}
                  className={inputClass + ' min-w-0 flex-1'}
                />
                <button
                  type="button"
                  onClick={addCustomRule}
                  disabled={!customDraft.trim()}
                  className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-4 text-sm text-paper transition hover:border-acid/60 disabled:opacity-50"
                >
                  {t.forbiddenAdd}
                </button>
              </div>
              {customRules.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {customRules.map((rule) => (
                    <li key={rule} className="flex items-center gap-2 rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper">
                      <span className="min-w-0 flex-1 break-words">{rule}</span>
                      <button
                        type="button"
                        onClick={() => removeCustomRule(rule)}
                        aria-label={t.remove}
                        className="shrink-0 text-xs text-paper-dim transition hover:text-[#ff8a3d]"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {showCustomPrompt && (
              <div>
                <label className={labelClass}>
                  {t.customPromptLabel}
                  <textarea
                    value={customPrompt}
                    maxLength={2000}
                    rows={4}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder={t.customPromptPlaceholder}
                    className={inputClass + ' mt-1 resize-y leading-relaxed'}
                  />
                </label>
                <p className="mt-1 text-xs text-paper-dim/70">{t.customPromptHint}</p>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
            >
              {busy ? t.saving : t.saveSalesTech}
            </button>
            {msg && <p className="text-sm text-acid">{msg}</p>}
            {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
          </div>
        </section>
      </div>

      {/* 4. База знаний и виджет */}
      <KnowledgeTab product={product} ctx={ctx} />

      {/* 5. Каталог и интерактивные действия */}
      <CatalogTab product={product} ctx={ctx} />
    </>
  )
}
