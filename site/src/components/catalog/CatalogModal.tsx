import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { X, ArrowUpRight, Check, Plus, Play, CheckCircle2 } from 'lucide-react'
import Mascot from '../sale-agent/Mascot'
import CatalogScene from './CatalogScene'
import type { CatalogItem, CatalogCopy, CartLine } from './catalog'
import { cartLineFor, defaultPackage, formatPrice, hasCatalogScene, itemLoc, packageCredits, packageLimits, packageShort, pkgLabel } from './catalog'
import { localePath, useLang, useUi } from '../../lib/i18n'

export default function CatalogModal({ item, copy, cartIds, onClose, onAdd, onDiscuss }: {
  item: CatalogItem
  copy: CatalogCopy
  cartIds: string[]
  onClose: () => void
  onAdd: (line: CartLine) => void
  onDiscuss: () => void
}) {
  const lang = useLang()
  const t = useUi()
  // Тексты товара на текущем языке (фолбэк — русский).
  const it = itemLoc(item, lang)
  const [active, setActive] = useState(0)
  const [pkgCode, setPkgCode] = useState(() => defaultPackage(item)?.code ?? '')
  const [sent, setSent] = useState(false)
  const [fName, setFName] = useState('')
  const [fContact, setFContact] = useState('')
  const [fConsent, setFConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const images = [item.media_type === 'photo' && item.media_url ? item.media_url : null, ...item.gallery].filter((x): x is string => !!x)
  const video = item.video_url || (item.media_type === 'video' && item.media_url ? item.media_url : null)
  // Анимированный баннер (сцена с /ai или созданная в том же стиле); у старых позиций без сцены — прежние фото/видео.
  const scene = hasCatalogScene(item.slug)
  // Выбранный тариф: у товара без тарифов — null.
  const pkg = item.packages.find((p) => p.code === pkgCode) ?? defaultPackage(item)
  const inCartNow = cartIds.includes(pkg ? item.id + ':' + pkg.code : item.id)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])

  const submit = async () => {
    if (!fName.trim() || !fContact.trim()) { setErr(t.lead.errFill); return }
    if (!fConsent) { setErr(t.lead.errConsent); return }
    setBusy(true)
    setErr('')
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fName.trim().slice(0, 120),
          contact: fContact.trim().slice(0, 200),
          interest: it.title,
          message: (lang === 'en' ? 'Catalog order: ' : 'Заказ из каталога: ') + it.title,
          consent: true,
          lang,
          pageUrl: typeof location !== 'undefined' ? location.href : undefined,
        }),
      })
      if (!res.ok) throw new Error('bad')
      setSent(true)
    } catch {
      setErr(t.lead.errSend)
    } finally {
      setBusy(false)
    }
  }

  const media = () => {
    if (item.mascot) {
      return (
        <div className="flex aspect-square w-full items-center justify-center rounded-2xl border border-ink-line bg-gradient-to-b from-ink-soft to-ink">
          <Mascot size={320} mood="agree" sparkles className="block h-44 w-44 sm:h-56 sm:w-56" />
        </div>
      )
    }
    if (!images.length && !video) {
      return <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-ink-line bg-ink-soft font-display text-sm text-paper-dim">ST96</div>
    }
    const showVideo = !!video && active === -1
    const src = showVideo ? undefined : images[Math.min(active, Math.max(images.length - 1, 0))]
    return (
      <div className="flex flex-col gap-2">
        <div className="aspect-video w-full overflow-hidden rounded-2xl border border-ink-line bg-ink-soft">
          {showVideo ? (
            <video src={video as string} controls playsInline className="h-full w-full object-contain" />
          ) : (
            <img src={src} alt={it.title} className="h-full w-full object-cover" />
          )}
        </div>
        {(images.length > 1 || !!video) && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {images.map((u, i) => (
              <button key={i} type="button" onClick={() => setActive(i)} aria-label={'photo ' + (i + 1)}
                className={'h-16 w-24 shrink-0 overflow-hidden rounded-lg border transition-colors ' + (active === i ? 'border-acid' : 'border-ink-line hover:border-paper-dim')}>
                <img src={u} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
            {!!video && (
              <button type="button" onClick={() => setActive(-1)} aria-label={copy.video}
                className={'grid h-16 w-24 shrink-0 place-items-center rounded-lg border transition-colors ' + (active === -1 ? 'border-acid' : 'border-ink-line hover:border-paper-dim')}>
                <Play className="h-5 w-5 text-acid" />
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] overflow-y-auto bg-ink/80 p-3 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label={it.title}
        initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.98 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative mx-auto my-4 w-full max-w-4xl overflow-hidden rounded-3xl border border-ink-line bg-ink-soft shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label={copy.close} data-cursor-hover className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full border border-ink-line bg-ink/70 text-paper transition-colors hover:border-acid/60 hover:text-acid">
          <X className="h-5 w-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="p-5 sm:p-7">
            {scene ? <CatalogScene slug={item.slug} lang={lang} /> : media()}
          </div>
          <div className="p-5 sm:p-7">
            <span className={'rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (item.kind === 'product' ? 'bg-acid/15 text-acid' : 'bg-ink-line/40 text-paper-dim')}>
              {item.kind === 'product' ? copy.products : copy.services}
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold leading-tight sm:text-3xl">{it.title}</h2>
            {pkg ? (
              pkg.price > 0 ? (
                <p className="mt-3 font-display text-2xl font-bold text-acid">
                  {pkg.old_price != null && pkg.old_price > pkg.price && (
                    <span className="mr-2 text-base font-normal text-paper-dim line-through">{formatPrice(pkg.old_price, pkg.currency, lang)}</span>
                  )}
                  {formatPrice(pkg.price, pkg.currency, lang)}
                  <span className="text-sm font-normal text-paper-dim">{copy.perMonth}</span>
                </p>
              ) : (
                <p className="mt-3 font-display text-2xl font-bold text-acid">{copy.free}</p>
              )
            ) : item.price != null ? (
              <p className="mt-3 font-display text-2xl font-bold text-acid">
                {item.old_price != null && item.old_price > item.price && (
                  <span className="mr-2 text-base font-normal text-paper-dim line-through">{formatPrice(item.old_price, item.currency, lang)}</span>
                )}
                {formatPrice(item.price, item.currency, lang)}
              </p>
            ) : (
              <p className="mt-3 text-sm text-paper-dim">{copy.onRequest}</p>
            )}
            {it.description && <p className="mt-3 text-paper-dim">{it.description}</p>}

            {item.packages.length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-semibold tracking-[0.16em] text-paper-dim uppercase">{copy.plans}</p>
                <div className="mt-2 space-y-2" role="radiogroup" aria-label={copy.plans}>
                  {item.packages.map((p) => {
                    const on = p.code === pkg?.code
                    return (
                      <button key={p.code} type="button" role="radio" aria-checked={on} onClick={() => setPkgCode(p.code)} data-cursor-hover
                        className={'flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ' + (on ? 'border-acid bg-acid/10' : 'border-ink-line hover:border-paper-dim')}>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-paper">{pkgLabel(p, it.title, lang)}</span>
                          <span className="mt-0.5 block text-xs text-paper-dim">{packageCredits(p, lang) ?? packageShort(p, lang)}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          {p.old_price != null && p.old_price > p.price && (
                            <span className="mr-1.5 text-[11px] text-paper-dim line-through">{formatPrice(p.old_price, p.currency, lang)}</span>
                          )}
                          <span className="block font-display text-sm font-bold text-acid">{p.price > 0 ? formatPrice(p.price, p.currency, lang) : copy.free}</span>
                          <span className="block text-[11px] text-paper-dim">{p.price > 0 ? copy.perMonth : (lang === 'en' && p.description_en ? p.description_en : p.description) || ''}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
                {pkg && (
                  <div className="mt-3 rounded-xl border border-ink-line bg-ink p-3.5">
                    <p className="text-[11px] font-semibold tracking-[0.16em] text-paper-dim uppercase">{copy.includes}</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {packageLimits(pkg, lang).map((x) => (
                        <li key={x} className="rounded-full border border-ink-line px-2.5 py-1 text-xs text-paper-dim">{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2">
              {pkg && pkg.price === 0 ? (
                <button type="button" onClick={onDiscuss} data-cursor-hover
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-acid-solid px-5 py-2.5 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90">
                  {copy.requestCta}
                  <ArrowUpRight className="h-4 w-4 shrink-0" />
                </button>
              ) : (
                <button type="button" onClick={() => onAdd(cartLineFor(item, pkg))} data-cursor-hover
                  className={'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2.5 font-display text-sm font-semibold transition-opacity hover:opacity-90 ' + (inCartNow ? 'bg-ink-line text-paper' : 'bg-acid-solid text-on-solid')}>
                  {inCartNow ? <Check className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
                  {inCartNow ? copy.inCart : copy.addToCart}
                </button>
              )}
              <button type="button" onClick={onDiscuss} data-cursor-hover className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-ink-line px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:border-paper-dim">
                {copy.discuss}
                <ArrowUpRight className="h-4 w-4 shrink-0" />
              </button>
            </div>

            {it.advantages.length > 0 && (
              <div className="mt-6 border-t border-ink-line pt-5">
                <h3 className="text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">{copy.advantages}</h3>
                <ul className="mt-3 space-y-2.5">
                  {it.advantages.map((a, i) => (
                    <li key={i} className="flex gap-2.5 text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-acid" />
                      <span><span className="font-semibold text-paper">{a.title}</span>{a.text ? ' — ' + a.text : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {(it.details || it.how_it_works.length > 0 || it.for_whom.length > 0 || it.ctaTitle) && (
          <div className="border-t border-ink-line p-5 sm:p-7">
            {it.details && (
              <div className="prose-invert">
                <h3 className="text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">{copy.details}</h3>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-paper-dim">
                  {it.details.split(/\n\s*\n/).map((p, i) => (<p key={i}>{p}</p>))}
                </div>
              </div>
            )}

            {it.how_it_works.length > 0 && (
              <div className="mt-7">
                <h3 className="text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">{copy.howItWorks}</h3>
                <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {it.how_it_works.map((s, i) => (
                    <li key={i} className="flex gap-3 rounded-2xl border border-ink-line bg-ink p-4">
                      <span className="font-display text-lg font-bold text-acid">{s.step || String(i + 1).padStart(2, '0')}</span>
                      <span className="text-sm"><span className="font-semibold text-paper">{s.title}</span>{s.text && <span className="block mt-1 text-paper-dim">{s.text}</span>}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {it.for_whom.length > 0 && (
              <div className="mt-7">
                <h3 className="text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">{copy.forWhom}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {it.for_whom.map((w, i) => (
                    <li key={i} className="rounded-full border border-ink-line px-3.5 py-1.5 text-sm text-paper-dim">{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {(it.ctaTitle || it.ctaText) && (
              <div className="mt-8 rounded-2xl border border-acid/30 bg-acid/5 p-6">
                {it.ctaTitle && <h3 className="font-display text-xl font-bold">{it.ctaTitle}</h3>}
                {it.ctaText && <p className="mt-2 text-sm text-paper-dim">{it.ctaText}</p>}
                {sent ? (
                  <div className="mt-5 flex items-center gap-2 rounded-xl border border-acid/40 bg-acid/10 px-4 py-3 text-sm font-semibold text-acid">
                    <CheckCircle2 className="h-5 w-5" />
                    {t.lead.sentTitle}
                  </div>
                ) : (
                  <form className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
                    <input type="text" value={fName} onChange={(e) => setFName(e.target.value)} placeholder={t.lead.namePh} aria-label={t.lead.name} className="h-11 rounded-full border border-ink-line bg-ink px-4 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60" />
                    <input type="text" value={fContact} onChange={(e) => setFContact(e.target.value)} placeholder={t.lead.contactPh} aria-label={t.lead.contact} className="h-11 rounded-full border border-ink-line bg-ink px-4 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60" />
                    <label className="flex items-center gap-2 text-xs text-paper-dim sm:col-span-2">
                      <input type="checkbox" checked={fConsent} onChange={(e) => setFConsent(e.target.checked)} className="h-4 w-4 accent-[#d8ff3f]" />
                      <span>{t.lead.consentPre} <Link to={localePath(lang, '/privacy')} onClick={onClose} className="text-acid underline">{t.lead.consentLink}</Link></span>
                    </label>
                    {err && <p className="text-xs text-pink sm:col-span-2">{err}</p>}
                    <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-1.5 rounded-full bg-acid-solid px-6 py-3 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90 disabled:opacity-50 sm:col-span-2">
                      {busy ? t.lead.sending : copy.orderNow}
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </div>
            )}

            {item.kind === 'service' && (
              <div className="mt-6 flex">
                <Link to={localePath(lang, '/' + item.slug)} onClick={onClose}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-ink-line px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:border-acid/60 hover:text-acid">
                  {copy.servicePage}
                  <ArrowUpRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
