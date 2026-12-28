import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, CheckCircle2, ShoppingBag } from 'lucide-react'
import Mascot from '../components/sale-agent/Mascot'
import Reveal from '../components/ui/Reveal'
import { useSeo } from '../hooks/useSeo'
import { localePath, useLang, useUi } from '../lib/i18n'
import {
  cartLineFor,
  catalogCopy,
  defaultPackage,
  formatPrice,
  inCartAny,
  itemLoc,
  packageLimits,
  pkgLabel,
  packageShort,
  useCart,
  type CatalogItem,
} from '../components/catalog/catalog'

/**
 * Страница товара (kind='product') из каталога: контент приходит из crm.catalog_items
 * через /api/catalog и полностью переключается по языку. Раньше /:slug для товаров
 * редиректил на главную — теперь у каждого продукта есть отдельная страница.
 */
export default function ProductPage() {
  const { slug } = useParams()
  const lang = useLang()
  const t = useUi()
  const copy = catalogCopy[lang]
  const navigate = useNavigate()
  const cart = useCart()

  // undefined — грузим, null — товара нет.
  const [item, setItem] = useState<CatalogItem | null | undefined>(undefined)
  const [pkgCode, setPkgCode] = useState('')
  const [sent, setSent] = useState(false)
  const [fName, setFName] = useState('')
  const [fContact, setFContact] = useState('')
  const [fConsent, setFConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    fetch('/api/catalog', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        const found = ((d?.items ?? []) as CatalogItem[]).find((i) => i.slug === slug && i.kind === 'product') ?? null
        setItem(found)
        if (found) setPkgCode(defaultPackage(found)?.code ?? '')
      })
      .catch(() => { if (alive) setItem(null) })
    return () => { alive = false }
  }, [slug])

  const it = item ? itemLoc(item, lang) : { title: '', description: '', details: '', advantages: [] as { title: string; text: string }[], how_it_works: [] as { step: string; title: string; text: string }[], for_whom: [] as string[], ctaTitle: null as string | null, ctaText: null as string | null }

  useSeo({
    title: item ? `${it.title} — ST96` : 'ST96',
    description: item ? (it.description ?? '') : '',
    path: `/${slug ?? ''}`,
  })

  if (item === null) return <Navigate to={localePath(lang, '/')} replace />
  if (item === undefined) {
    return <div className="grid min-h-[60vh] place-items-center text-paper-dim">…</div>
  }

  const pkg = item.packages.find((p) => p.code === pkgCode) ?? defaultPackage(item)
  const inCart = inCartAny(cart.lines, item)
  const images = [item.media_type === 'photo' && item.media_url ? item.media_url : null, ...item.gallery].filter((x): x is string => !!x)
  const video = item.video_url || (item.media_type === 'video' && item.media_url ? item.media_url : null)
  const freePlan = pkg != null && pkg.price === 0

  const add = () => {
    if (pkg) cart.addLine(cartLineFor(item, pkg))
    else cart.add(cartLineFor(item))
  }
  const discuss = () => navigate(localePath(lang, '/') + '#lead')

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
        <div className="flex aspect-square w-full items-center justify-center rounded-3xl border border-ink-line bg-gradient-to-b from-ink-soft to-ink">
          <Mascot size={360} mood="agree" sparkles className="block h-48 w-48 sm:h-64 sm:w-64" />
        </div>
      )
    }
    if (video) return <video src={video} controls playsInline poster={images[0]} className="aspect-video w-full rounded-3xl border border-ink-line bg-ink-soft object-contain" />
    if (images[0]) return <img src={images[0]} alt={it.title} className="aspect-video w-full rounded-3xl border border-ink-line bg-ink-soft object-cover" />
    return <div className="flex aspect-video w-full items-center justify-center rounded-3xl border border-ink-line bg-ink-soft font-display text-sm text-paper-dim">ST96</div>
  }

  return (
    <div className="pb-20">
      <section className="relative border-b border-ink-line pt-28 pb-12 sm:pt-36 sm:pb-16">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal>
            <Link to={localePath(lang, '/catalog')} data-cursor-hover
              className="inline-flex items-center gap-2 text-sm text-paper-dim transition-colors hover:text-paper">
              <ArrowLeft className="h-4 w-4" />
              {t.catalogNav}
            </Link>
          </Reveal>

          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12">
            <Reveal>
              {media()}
              {images.length > 1 && (
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {images.map((u, i) => (
                    <img key={i} src={u} alt="" className="h-16 w-24 shrink-0 rounded-lg border border-ink-line object-cover" />
                  ))}
                </div>
              )}
            </Reveal>

            <Reveal delay={0.06}>
              <span className={'rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (item.kind === 'product' ? 'bg-acid/15 text-acid' : 'bg-ink-line/40 text-paper-dim')}>
                {item.kind === 'product' ? copy.products : copy.services}
              </span>
              <h1 className="mt-3 font-display text-3xl font-bold leading-[1.05] tracking-tight sm:text-5xl">{it.title}</h1>
              {pkg ? (
                pkg.price > 0 ? (
                  <p className="mt-4 font-display text-2xl font-bold text-acid">
                    {formatPrice(pkg.price, pkg.currency, lang)}
                    <span className="text-sm font-normal text-paper-dim">{copy.perMonth}</span>
                  </p>
                ) : (
                  <p className="mt-4 font-display text-2xl font-bold text-acid">{copy.free}</p>
                )
              ) : item.price != null ? (
                <p className="mt-4 font-display text-2xl font-bold text-acid">{formatPrice(item.price, item.currency, lang)}</p>
              ) : (
                <p className="mt-4 text-sm text-paper-dim">{copy.onRequest}</p>
              )}
              {it.description && <p className="mt-4 max-w-xl text-lg text-paper-dim">{it.description}</p>}

              <div className="mt-6 flex flex-wrap gap-3">
                {freePlan ? (
                  <button type="button" onClick={discuss} data-cursor-hover
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-acid-solid px-6 py-3 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90">
                    {copy.requestCta}
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button type="button" onClick={add} data-cursor-hover
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-acid-solid px-6 py-3 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90">
                    <ShoppingBag className="h-4 w-4" />
                    {inCart ? copy.inCart : copy.addToCart}
                  </button>
                )}
                <button type="button" onClick={discuss} data-cursor-hover
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-ink-line px-6 py-3 text-sm font-semibold text-paper transition-colors hover:border-acid/60">
                  {copy.discuss}
                </button>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {item.packages.length > 0 && (
        <section className="py-12 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <Reveal>
              <h2 className="font-display text-2xl font-bold sm:text-3xl">{copy.plans}</h2>
            </Reveal>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label={copy.plans}>
              {item.packages.map((p) => {
                const on = p.code === pkg?.code
                return (
                  <button key={p.code} type="button" role="radio" aria-checked={on} onClick={() => setPkgCode(p.code)} data-cursor-hover
                    className={'flex flex-col gap-3 rounded-2xl border p-4 text-left transition-colors ' + (on ? 'border-acid bg-acid/10' : 'border-ink-line bg-ink-soft hover:border-paper-dim')}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-display text-base font-bold text-paper">{pkgLabel(p, it.title, lang)}</span>
                      <span className="shrink-0 font-display text-sm font-bold text-acid">
                        {p.price > 0 ? (
                          <>{formatPrice(p.price, p.currency, lang)}<span className="text-[11px] font-normal text-paper-dim">{copy.perMonth}</span></>
                        ) : copy.free}
                      </span>
                    </span>
                    <span className="text-xs text-paper-dim">{packageShort(p, lang)}</span>
                  </button>
                )
              })}
            </div>
            {pkg && packageLimits(pkg, lang).length > 0 && (
              <Reveal>
                <div className="mt-5 rounded-2xl border border-ink-line bg-ink p-4">
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-paper-dim uppercase">{copy.includes}</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {packageLimits(pkg, lang).map((x) => (
                      <li key={x} className="rounded-full border border-ink-line px-2.5 py-1 text-xs text-paper-dim">{x}</li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            )}
          </div>
        </section>
      )}

      {(it.advantages.length > 0 || it.details || it.how_it_works.length > 0 || it.for_whom.length > 0) && (
        <section className="py-12 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            {it.advantages.length > 0 && (
              <Reveal>
                <h2 className="font-display text-2xl font-bold sm:text-3xl">{copy.advantages}</h2>
                <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {it.advantages.map((a, i) => (
                    <li key={i} className="flex gap-3 rounded-2xl border border-ink-line bg-ink-soft p-4 text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-acid" />
                      <span><span className="font-semibold text-paper">{a.title}</span>{a.text ? ' — ' + a.text : ''}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            )}

            {it.details && (
              <Reveal>
                <div className="mt-12 max-w-3xl">
                  <h2 className="font-display text-2xl font-bold sm:text-3xl">{copy.details}</h2>
                  <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-paper-dim">
                    {it.details.split(/\n\s*\n/).map((p, i) => (<p key={i}>{p}</p>))}
                  </div>
                </div>
              </Reveal>
            )}

            {it.how_it_works.length > 0 && (
              <Reveal>
                <div className="mt-12">
                  <h2 className="font-display text-2xl font-bold sm:text-3xl">{copy.howItWorks}</h2>
                  <ol className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {it.how_it_works.map((s, i) => (
                      <li key={i} className="flex gap-3 rounded-2xl border border-ink-line bg-ink-soft p-4">
                        <span className="font-display text-lg font-bold text-acid">{s.step || String(i + 1).padStart(2, '0')}</span>
                        <span className="text-sm"><span className="font-semibold text-paper">{s.title}</span>{s.text && <span className="mt-1 block text-paper-dim">{s.text}</span>}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </Reveal>
            )}

            {it.for_whom.length > 0 && (
              <Reveal>
                <div className="mt-12">
                  <h2 className="font-display text-2xl font-bold sm:text-3xl">{copy.forWhom}</h2>
                  <ul className="mt-6 flex flex-wrap gap-2">
                    {it.for_whom.map((w, i) => (
                      <li key={i} className="rounded-full border border-ink-line px-3.5 py-1.5 text-sm text-paper-dim">{w}</li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            )}
          </div>
        </section>
      )}

      {(it.ctaTitle || it.ctaText) && (
        <section className="py-12 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <Reveal>
              <div className="rounded-3xl border border-acid/30 bg-acid/5 p-6 sm:p-10">
                {it.ctaTitle && <h2 className="font-display text-2xl font-bold sm:text-3xl">{it.ctaTitle}</h2>}
                {it.ctaText && <p className="mt-2 max-w-2xl text-sm text-paper-dim">{it.ctaText}</p>}
                {sent ? (
                  <div className="mt-6 flex items-center gap-2 rounded-xl border border-acid/40 bg-acid/10 px-4 py-3 text-sm font-semibold text-acid">
                    <CheckCircle2 className="h-5 w-5" />
                    {t.lead.sentTitle}
                  </div>
                ) : (
                  <form className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
                    <input type="text" value={fName} onChange={(e) => setFName(e.target.value)} placeholder={t.lead.namePh} aria-label={t.lead.name} className="h-11 rounded-full border border-ink-line bg-ink px-4 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60" />
                    <input type="text" value={fContact} onChange={(e) => setFContact(e.target.value)} placeholder={t.lead.contactPh} aria-label={t.lead.contact} className="h-11 rounded-full border border-ink-line bg-ink px-4 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60" />
                    <label className="flex items-center gap-2 text-xs text-paper-dim sm:col-span-2">
                      <input type="checkbox" checked={fConsent} onChange={(e) => setFConsent(e.target.checked)} className="h-4 w-4 accent-[#d8ff3f]" />
                      <span>{t.lead.consentPre} <Link to={localePath(lang, '/privacy')} className="text-acid underline">{t.lead.consentLink}</Link></span>
                    </label>
                    {err && <p className="text-xs text-pink sm:col-span-2">{err}</p>}
                    <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-1.5 rounded-full bg-acid-solid px-6 py-3 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90 disabled:opacity-50 sm:col-span-2">
                      {busy ? t.lead.sending : copy.orderNow}
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      )}
    </div>
  )
}
