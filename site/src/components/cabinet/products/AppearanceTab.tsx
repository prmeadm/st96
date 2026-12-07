// Подтаб «Внешний вид»: клиент выбирает маскота, аксессуары, их цвет, тему чата
// и место на сайте — только из наборов, которые предложены глобальными настройками
// продукта (product.appearance_options). Сохраняется в config.appearance.

import { useState } from 'react'
import type {
  AccessoryColor,
  CabinetProductDetail,
  ChatTheme,
  MascotAccessory,
  MascotTheme,
  WidgetAppearance,
} from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'
import Mascot from '../../sale-agent/Mascot'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

const MASCOT_COLORS: Record<MascotTheme, string> = {
  acid: '#d8ff3f',
  pink: '#ff5fa8',
  violet: '#8b6bff',
  paper: '#f5f4ef',
  ink: '#14150e',
}

const ACC_COLORS: Record<AccessoryColor, string> = {
  pink: '#ff5fa8',
  acid: '#d8ff3f',
  violet: '#8b6bff',
  paper: '#e7e5da',
  ink: '#14150e',
}

const CHAT_COLORS: Record<ChatTheme, string> = {
  acid: '#d8ff3f',
  pink: '#ff5fa8',
  violet: '#8b6bff',
  paper: '#f5f4ef',
}

export default function AppearanceTab({ product, ctx }: Props) {
  const { t, lang, api, errText } = ctx
  const options = product.appearance_options
  const [appearance, setAppearance] = useState<WidgetAppearance>(product.config.appearance)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const patch = <K extends keyof WidgetAppearance>(key: K, value: WidgetAppearance[K]) => {
    setAppearance((prev) => ({ ...prev, [key]: value }))
    setMsg(null)
  }

  const toggleAccessory = (a: MascotAccessory) => {
    setAppearance((prev) => ({
      ...prev,
      accessories: prev.accessories.includes(a) ? prev.accessories.filter((x) => x !== a) : [...prev.accessories, a],
    }))
    setMsg(null)
  }

  const save = async () => {
    setBusy(true)
    setMsg(null)
    setError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, config: { appearance } }),
      })
      ctx.onChanged(d.product)
      setAppearance(d.product.config.appearance)
      setMsg(t.saved)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setBusy(false)
    }
  }

  const sectionClass = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const labelClass = 'block text-xs text-paper-dim'
  const chipClass = (active: boolean) =>
    'inline-flex min-h-10 items-center rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
    (active ? 'border-acid/60 bg-acid/10 text-paper' : 'border-ink-line text-paper-dim hover:text-paper')

  const mascotLabel = (m: MascotTheme): string =>
    ({ acid: t.mascotAcid, pink: t.mascotPink, violet: t.mascotViolet, paper: t.mascotPaper, ink: t.mascotInk })[m]
  const accLabel = (a: MascotAccessory): string => ({ scarf: t.accScarf, glasses: t.accGlasses, earrings: t.accEarrings })[a]
  const colorLabel = (c: AccessoryColor): string =>
    ({ pink: t.colorPink, acid: t.colorAcid, violet: t.colorViolet, paper: t.colorPaper, ink: t.colorInk })[c]

  return (
    <div className="mt-6 space-y-6">
      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.appearanceTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.appearanceLead}</p>

        <div className="mt-5 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          {/* Живой предпросмотр: маскот + мини-чат в выбранной теме */}
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-ink-line bg-ink p-4">
            <Mascot
              size={168}
              theme={appearance.mascot}
              accessories={appearance.accessories}
              accessoryColor={appearance.accessory_color}
              mood="idle"
            />
            <div
              className={
                'w-full max-w-[210px] rounded-2xl border border-ink-line bg-ink-soft p-3 ' +
                (appearance.position === 'right' ? 'self-end' : 'self-start')
              }
            >
              <p className="text-xs font-semibold text-paper">{product.config.name}</p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-paper-dim">{product.config.greeting}</p>
              <span
                className="mt-2 inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold text-ink"
                style={{ background: CHAT_COLORS[appearance.chat] }}
              >
                {t.previewButton}
              </span>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <span className={labelClass}>{t.mascotLabel}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.mascot.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => patch('mascot', m)}
                    aria-pressed={appearance.mascot === m}
                    className={chipClass(appearance.mascot === m)}
                  >
                    <span
                      className="mr-2 inline-block h-4 w-4 rounded-full border border-ink-line"
                      style={{ background: MASCOT_COLORS[m] }}
                      aria-hidden="true"
                    />
                    {mascotLabel(m)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={labelClass}>{t.accessoriesLabel}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.accessories.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAccessory(a)}
                    aria-pressed={appearance.accessories.includes(a)}
                    className={chipClass(appearance.accessories.includes(a))}
                  >
                    {accLabel(a)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-paper-dim">{t.accessoriesHint}</p>
            </div>

            <div>
              <span className={labelClass}>{t.accessoryColorLabel}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.accessory_colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => patch('accessory_color', c)}
                    aria-pressed={appearance.accessory_color === c}
                    title={colorLabel(c)}
                    className={
                      'inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
                      (appearance.accessory_color === c
                        ? 'border-acid/60 bg-acid/10 text-paper'
                        : 'border-ink-line text-paper-dim hover:text-paper')
                    }
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full border border-ink-line"
                      style={{ background: ACC_COLORS[c] }}
                      aria-hidden="true"
                    />
                    {colorLabel(c)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={labelClass}>{t.chatColorLabel}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.chat.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => patch('chat', c)}
                    aria-pressed={appearance.chat === c}
                    title={colorLabel(c)}
                    className={
                      'inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
                      (appearance.chat === c
                        ? 'border-acid/60 bg-acid/10 text-paper'
                        : 'border-ink-line text-paper-dim hover:text-paper')
                    }
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full border border-ink-line"
                      style={{ background: CHAT_COLORS[c] }}
                      aria-hidden="true"
                    />
                    {colorLabel(c)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={labelClass}>{t.positionLabel}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {options.positions.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => patch('position', p)}
                    aria-pressed={appearance.position === p}
                    className={chipClass(appearance.position === p)}
                  >
                    {p === 'right' ? t.positionRight : t.positionLeft}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
          >
            {busy ? t.saving : t.saveAppearance}
          </button>
          {msg && <p className="text-sm text-acid">{msg}</p>}
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className="font-display text-base font-semibold">{t.featuresTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.featuresLead}</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {(
            [
              ['voice', t.featureVoice],
              ['lead_form', t.featureLead],
              ['site_actions', t.featureActions],
              ['proactive', t.featureProactive],
              ['summary', t.featureSummary],
            ] as const
          ).map(([key, label]) => (
            <li key={key} className="flex items-center gap-2 rounded-xl border border-ink-line bg-ink px-3 py-2.5 text-sm">
              <span
                aria-hidden="true"
                className={
                  'inline-block h-2.5 w-2.5 shrink-0 rounded-full ' +
                  (product.features[key] ? 'bg-acid' : 'bg-paper-dim/40')
                }
              />
              <span className={product.features[key] ? 'text-paper' : 'text-paper-dim line-through'}>{label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-paper-dim">{t.featuresHint}</p>
      </section>

      {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
    </div>
  )
}
