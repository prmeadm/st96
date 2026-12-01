import { AnimatePresence, motion } from 'framer-motion'
import { X, ShoppingBag, Trash2, ArrowUpRight } from 'lucide-react'
import type { CatalogCopy, CartLine } from './catalog'
import { formatPrice } from './catalog'
import type { Lang } from '../../lib/i18n'

export default function CartDrawer({ open, lines, copy, lang, onClose, onRemove, onCheckout }: {
  open: boolean
  lines: CartLine[]
  copy: CatalogCopy
  lang: Lang
  onClose: () => void
  onRemove: (id: string) => void
  onCheckout: () => void
}) {
  const total = lines.reduce((s, l) => s + (l.price ?? 0), 0)
  const priced = total > 0
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[92] bg-ink/70 backdrop-blur-sm" onClick={onClose} />
          <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="fixed inset-y-0 right-0 z-[93] flex w-full max-w-sm flex-col border-l border-ink-line bg-ink-soft shadow-2xl">
            <div className="flex items-center justify-between border-b border-ink-line px-5 py-4">
              <div className="flex items-center gap-2 font-display text-lg font-semibold">
                <ShoppingBag className="h-5 w-5 text-acid" />
                {copy.cart}
                {lines.length > 0 && <span className="rounded-full bg-acid px-2 py-0.5 text-xs font-bold text-ink">{lines.length}</span>}
              </div>
              <button type="button" onClick={onClose} aria-label={copy.close} className="grid h-9 w-9 place-items-center rounded-full border border-ink-line text-paper-dim transition-colors hover:border-acid/60 hover:text-paper">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {lines.length === 0 ? (
                <p className="mt-10 text-center text-paper-dim">{copy.cartEmpty}</p>
              ) : (
                <ul className="space-y-3">
                  {lines.map((l) => (
                    <li key={l.id} className="flex items-start gap-3 rounded-2xl border border-ink-line bg-ink p-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-snug text-paper">{lang === 'en' && l.title_en ? l.title_en : l.title}</p>
                        {(lang === 'en' && l.packageTitle_en ? l.packageTitle_en : l.packageTitle) && (
                          <p className="mt-0.5 text-xs text-paper-dim">{copy.plans}: {lang === 'en' && l.packageTitle_en ? l.packageTitle_en : l.packageTitle}</p>
                        )}
                        <p className="mt-1 text-sm text-paper-dim">{l.price != null ? formatPrice(l.price, l.currency, lang) : copy.onRequest}</p>
                      </div>
                      <button type="button" onClick={() => onRemove(l.id)} aria-label={copy.remove} className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink-line text-paper-dim transition-colors hover:border-pink hover:text-pink">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length > 0 && (
              <div className="border-t border-ink-line px-5 py-4">
                {priced && (
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm text-paper-dim">{copy.total}</span>
                    <span className="font-display text-xl font-bold">{formatPrice(total, 'BYN', lang)}</span>
                  </div>
                )}
                <button type="button" onClick={onCheckout} data-cursor-hover className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-acid-solid px-6 py-3.5 font-display text-sm font-semibold text-on-solid transition-opacity hover:opacity-90">
                  {copy.checkout}
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
