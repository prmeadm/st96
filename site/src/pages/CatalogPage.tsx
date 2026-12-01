import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, ShoppingBag, SlidersHorizontal } from 'lucide-react'
import { useSeo } from '../hooks/useSeo'
import { localePath, useLang } from '../lib/i18n'
import { cartLineFor, catalogCopy, inCartAny, useCart, type CatalogItem, type CartLine } from '../components/catalog/catalog'
import CatalogItemCard from '../components/catalog/CatalogItemCard'
import CatalogModal from '../components/catalog/CatalogModal'
import CartDrawer from '../components/catalog/CartDrawer'
import Reveal from '../components/ui/Reveal'

type Kind = '' | 'service' | 'product'

export default function CatalogPage() {
  const lang = useLang()
  const copy = catalogCopy[lang]
  const navigate = useNavigate()
  const cart = useCart()
  const [items, setItems] = useState<CatalogItem[] | null>(null)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind>('')
  const [selected, setSelected] = useState<CatalogItem | null>(null)
  const [cartOpen, setCartOpen] = useState(false)

  useSeo({ title: copy.title + ' — ST96', description: copy.lead, path: '/catalog' })

  useEffect(() => {
    let alive = true
    fetch('/api/catalog', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (alive) setItems((d?.items ?? []) as CatalogItem[]) })
      .catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => {
    const list = items ?? []
    const needle = q.trim().toLowerCase()
    return list.filter((it) =>
      (!kind || it.kind === kind)
      && (!needle || [it.title, it.title_en, it.description, it.description_en, it.slug].filter(Boolean).join(' ').toLowerCase().includes(needle)),
    )
  }, [items, kind, q])

  const discuss = () => navigate(localePath(lang, '/') + '#lead')
  const addLine = (line: CartLine) => cart.addLine(line)

  // В кабинет уходит первая позиция: тариф — как ?add=package:<code>, услуга — ?add=service:<slug>.
  const checkout = () => {
    const first = cart.lines[0]
    if (!first) return
    cart.clear()
    const base = localePath(lang, '/cabinet')
    if (first.kind === 'package' && first.code) {
      navigate(base + '?add=package:' + encodeURIComponent(first.code))
      return
    }
    navigate(base + '?add=service:' + encodeURIComponent(first.slug) + '&title=' + encodeURIComponent(first.title))
  }

  const kinds: { value: Kind; label: string }[] = [
    { value: '', label: copy.all },
    { value: 'service', label: copy.services },
    { value: 'product', label: copy.products },
  ]

  return (
    <>
      <section className="relative border-b border-ink-line pt-28 pb-10 sm:pt-36 sm:pb-14">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal>
            <p className="text-xs font-semibold tracking-[0.2em] text-acid uppercase">{copy.kicker}</p>
            <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">{copy.title}</h1>
            <p className="mt-5 max-w-2xl text-lg text-paper-dim">{copy.lead}</p>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-dim" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={copy.search}
                  className="h-12 w-full rounded-full border border-ink-line bg-ink-soft pl-11 pr-4 text-sm text-paper outline-none placeholder:text-paper-dim focus:border-acid/60" />
              </label>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-paper-dim" />
                {kinds.map((k) => (
                  <button key={k.value} type="button" onClick={() => setKind(k.value)}
                    className={'rounded-full px-4 py-2 text-sm font-semibold transition-colors ' + (kind === k.value ? 'bg-acid-solid text-on-solid' : 'border border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper')}>
                    {k.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setCartOpen(true)} data-cursor-hover
                className="inline-flex h-12 items-center gap-2 rounded-full border border-ink-line px-5 text-sm font-semibold text-paper transition-colors hover:border-acid/60">
                <ShoppingBag className="h-4 w-4 text-acid" />
                {copy.cart}
                {cart.lines.length > 0 && <span className="rounded-full bg-acid px-2 py-0.5 text-xs font-bold text-ink">{cart.lines.length}</span>}
              </button>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="py-10 sm:py-16">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          {items === null && <p className="text-center text-paper-dim">…</p>}
          {items !== null && filtered.length === 0 && <p className="py-16 text-center text-paper-dim">{copy.empty}</p>}
          {filtered.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((it) => (
                <CatalogItemCard key={it.id} item={it} copy={copy} lang={lang} inCart={inCartAny(cart.lines, it)}
                  onOpen={() => setSelected(it)} onAdd={() => cart.add(cartLineFor(it))} />
              ))}
            </div>
          )}
        </div>
      </section>

      {selected && (
        <CatalogModal item={selected} copy={copy} cartIds={cart.lines.map((l) => l.id)}
          onClose={() => setSelected(null)} onAdd={addLine} onDiscuss={discuss} />
      )}

      <CartDrawer open={cartOpen} lines={cart.lines} copy={copy} lang={lang}
        onClose={() => setCartOpen(false)} onRemove={cart.remove} onCheckout={checkout} />
    </>
  )
}
