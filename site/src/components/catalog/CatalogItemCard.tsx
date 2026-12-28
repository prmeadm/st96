import { ArrowUpRight, Plus, Check } from 'lucide-react'
import type { CatalogItem, CatalogCopy } from './catalog'
import { defaultPackage, formatPrice, itemLoc } from './catalog'
import type { Lang } from '../../lib/i18n'

// Карточка списка — только текст: разношёрстные баннеры убраны из сетки.
// Анимированный баннер (те же сцены, что на /ai) показывается внутри карточки товара.
export default function CatalogItemCard({ item, copy, lang, inCart, onOpen, onAdd }: {
  item: CatalogItem
  copy: CatalogCopy
  lang: Lang
  inCart: boolean
  onOpen: () => void
  onAdd: () => void
}) {
  const pkg = defaultPackage(item)
  const t = itemLoc(item, lang)
  return (
    <article onClick={onOpen} data-cursor-hover className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-ink-line bg-ink-soft transition-colors hover:border-acid/50">
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <span className={'rounded-full px-2 py-0.5 text-[11px] font-semibold ' + (item.kind === 'product' ? 'bg-acid/15 text-acid' : 'bg-ink-line/40 text-paper-dim')}>
            {item.kind === 'product' ? copy.products : copy.services}
          </span>
        </div>
        <h3 className="mt-3 font-display text-lg font-semibold leading-snug text-paper transition-colors group-hover:text-acid">{t.title}</h3>
        {t.description && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-paper-dim">{t.description}</p>}
        <div className="mt-4 flex items-end justify-between gap-3 pt-1">
          <p className="font-display text-xl font-bold">
            {pkg ? (
              <>
                <span className="mr-1 text-sm font-normal text-paper-dim">{copy.priceFrom}</span>
                {pkg.old_price != null && pkg.old_price > pkg.price && (
                  <span className="mr-2 text-sm font-normal text-paper-dim line-through">{formatPrice(pkg.old_price, pkg.currency, lang)}</span>
                )}
                {formatPrice(pkg.price, pkg.currency, lang)}
                <span className="text-sm font-normal text-paper-dim">{copy.perMonth}</span>
              </>
            ) : item.price != null ? (
              <>
                {item.old_price != null && item.old_price > item.price && (
                  <span className="mr-2 text-sm font-normal text-paper-dim line-through">{formatPrice(item.old_price, item.currency, lang)}</span>
                )}
                {formatPrice(item.price, item.currency, lang)}
              </>
            ) : (
              <span className="text-sm font-normal text-paper-dim">{copy.onRequest}</span>
            )}
          </p>
        </div>
        <div className="mt-auto flex flex-col gap-2 border-t border-ink-line pt-4">
          <button type="button" onClick={(e) => { e.stopPropagation(); onOpen() }}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-ink-line px-4 text-sm font-semibold text-paper transition-colors hover:border-paper-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
            {copy.details}
            <ArrowUpRight className="h-4 w-4 shrink-0" />
          </button>
          {item.packages.length > 0 ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpen() }}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-acid-solid px-4 text-sm font-semibold text-on-solid transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
              {copy.choosePlan}
            </button>
          ) : (
            <button type="button" onClick={(e) => { e.stopPropagation(); onAdd() }}
              className={'inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' + (inCart ? 'bg-ink-line text-paper' : 'bg-acid-solid text-on-solid')}>
              {inCart ? <Check className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
              {inCart ? copy.inCart : copy.addToCart}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
