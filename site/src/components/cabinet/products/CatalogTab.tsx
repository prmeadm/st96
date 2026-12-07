// Каталог и интерактивность Sale AI-агента: три источника знаний (парсинг сайта,
// XML/YML-фид, база данных через техспециалиста ST96) и разрешённые действия виджета
// на сайте клиента (открыть страницу, прокрутить, подсветить, форма заявки).

import { useState } from 'react'
import type { CabinetProductDetail, CatalogMode } from '../../../../../crm/shared/saleAgent'
import type { ProductCtx } from './types'

type Props = { product: CabinetProductDetail; ctx: ProductCtx }

const RU = {
  title: 'Каталог товаров и услуг',
  lead: 'Откуда агент берёт товары, услуги, цены и описания. Без каталога он отвечает только по тексту базы знаний.',
  modeOff: 'Выключен',
  modeOffHint: 'Только ручная база знаний.',
  modeSite: 'Парсить страницы сайта',
  modeSiteHint: 'Обойдём sitemap и карточки, заберём названия, цены, описания и категории. Работает для обычных и Tilda-сайтов; для каталогов на JavaScript лучше фид.',
  modeFeed: 'Загрузить XML/YML-фид',
  modeFeedHint: 'Выгрузка каталога из Tilda, WordPress, Битрикс24, 1С или маркетплейса. Самый точный способ для интернет-магазина.',
  modeDb: 'Подключить базу данных сайта',
  modeDbHint: 'Выполняет технический специалист ST96 в панели продукта. Клиент видит только статус.',
  modeLocked: 'Недоступно в вашем тарифе',
  siteMaxPages: 'Сколько страниц обойти (5–100)',
  includeServices: 'Учитывать услуги (не только товары)',
  feedUrl: 'Ссылка на XML/YML-фид',
  feedFormat: 'Формат',
  feedFormatYml: 'YML (Яндекс.Маркет)',
  feedFormatXml: 'Универсальный XML',
  feedHelpTitle: 'Как получить фид',
  feedHelp: [
    'Tilda: «Настройки сайта» → «Экспорт» → «Товары в YML» — скопируйте ссылку вида https://site.by/export/products.yml.',
    'WordPress/WooCommerce: «Товары» → «Экспорт» (или плагин Product Feed) → YML/XML.',
    'Битрикс24/1С: выгрузка каталога в format YML для Яндекс.Маркета.',
    'Свой сайт: отдайте XML с полями id, name, price, currencyId, description, url, categoryId.',
  ],
  feedSampleTitle: 'Минимальный пример YML',
  feedUpload: 'Или загрузите файл XML/YML (до 2 МБ)',
  feedUploadBtn: 'Загрузить файл',
  feedUploading: 'Загружаю…',
  feedUploadOk: 'Файл разобран, товаров в каталоге',
  feedTooLarge: 'Файл больше 2 МБ — используйте ссылку на фид',
  sync: 'Синхронизировать каталог',
  syncing: 'Синхронизирую…',
  syncOk: 'Готово: товаров в каталоге',
  syncErr: 'Ошибка синхронизации',
  dbNote: 'Подключение к базе данных настраивает только технический специалист ST96 в панели. Нажмите «Запросить подключение» — заявка появится в пульте.',
  dbRequest: 'Запросить подключение',
  dbRequested: 'Заявка отправлена техническому специалисту',
  save: 'Сохранить настройки каталога',
  saved: 'Сохранено',
  items: 'Записей в каталоге',
  lastSync: 'Последняя синхронизация',
  never: 'ещё не было',
  status: 'Статус',
  error: 'Ошибка',
  interactivityTitle: 'Действия виджета на сайте',
  interactivityLead: 'Разрешите агенту помогать клиенту не только текстом. Все действия выполняются только в пределах вашего сайта.',
  actNavigate: 'Открывать страницы',
  actNavigateHint: 'Например, вести в каталог или карточку товара.',
  actScroll: 'Прокручивать к блоку',
  actScrollHint: 'Агент называет раздел — страница плавно к нему прокручивается.',
  actHighlight: 'Подсвечивать блок',
  actHighlightHint: 'Кратко выделяет нужный блок, чтобы клиент его заметил.',
  actLead: 'Открывать форму заявки',
  actLeadHint: 'С именем и контактом, которые клиент уже назвал в чате.',
  actProduct: 'Показывать карточку товара',
  actProductHint: 'В чате появляется карточка с фото, ценой и кнопкой «Открыть».',
  actCart: 'Добавлять товар в корзину',
  actCartHint: 'Клиент просит — агент кладёт товар в корзину сайта (Tilda).',
  saveActions: 'Сохранить действия',
  actionsSaved: 'Действия сохранены',
  actionsLocked: 'Действия отключены в настройках продукта',
}

const EN: typeof RU = {
  title: 'Product and service catalog',
  lead: 'Where the agent gets products, services, prices and descriptions. Without a catalog it answers only from the knowledge base text.',
  modeOff: 'Off',
  modeOffHint: 'Manual knowledge base only.',
  modeSite: 'Parse site pages',
  modeSiteHint: 'We follow the sitemap and product pages, collecting names, prices, descriptions and categories. Works for plain and Tilda sites; for JavaScript catalogs use a feed.',
  modeFeed: 'Upload XML/YML feed',
  modeFeedHint: 'Catalog export from Tilda, WordPress, Bitrix24, 1C or a marketplace. The most accurate option for an online store.',
  modeDb: 'Connect the site database',
  modeDbHint: 'Configured by an ST96 technician in the product panel. The client only sees the status.',
  modeLocked: 'Not available on your plan',
  siteMaxPages: 'Pages to crawl (5–100)',
  includeServices: 'Include services (not only products)',
  feedUrl: 'XML/YML feed URL',
  feedFormat: 'Format',
  feedFormatYml: 'YML (Yandex.Market)',
  feedFormatXml: 'Generic XML',
  feedHelpTitle: 'How to get a feed',
  feedHelp: [
    'Tilda: Site settings → Export → Products to YML — copy a link like https://site.com/export/products.yml.',
    'WordPress/WooCommerce: Products → Export (or a Product Feed plugin) → YML/XML.',
    'Bitrix24/1C: export the catalog in Yandex.Market YML.',
    'Custom site: serve XML with id, name, price, currencyId, description, url, categoryId.',
  ],
  feedSampleTitle: 'Minimal YML example',
  feedUpload: 'Or upload an XML/YML file (up to 2 MB)',
  feedUploadBtn: 'Upload file',
  feedUploading: 'Uploading…',
  feedUploadOk: 'File parsed, products in the catalog',
  feedTooLarge: 'The file is over 2 MB — use a feed URL',
  sync: 'Sync catalog',
  syncing: 'Syncing…',
  syncOk: 'Done: products in the catalog',
  syncErr: 'Sync failed',
  dbNote: 'Only an ST96 technician configures the database connection in the panel. Click “Request connection” — the request appears in the panel.',
  dbRequest: 'Request connection',
  dbRequested: 'Request sent to the technician',
  save: 'Save catalog settings',
  saved: 'Saved',
  items: 'Catalog entries',
  lastSync: 'Last sync',
  never: 'never',
  status: 'Status',
  error: 'Error',
  interactivityTitle: 'Widget actions on your site',
  interactivityLead: 'Let the agent help beyond text. All actions run only inside your own site.',
  actNavigate: 'Open pages',
  actNavigateHint: 'For example, lead to the catalog or a product page.',
  actScroll: 'Scroll to a section',
  actScrollHint: 'The agent names a section and the page smoothly scrolls there.',
  actHighlight: 'Highlight a section',
  actHighlightHint: 'Briefly outlines the right block so the client notices it.',
  actLead: 'Open the lead form',
  actLeadHint: 'With the name and contact the client already gave in the chat.',
  actProduct: 'Show a product card',
  actProductHint: 'A card with photo, price and an “Open” button appears in the chat.',
  actCart: 'Add a product to the cart',
  actCartHint: 'When the client asks, the agent puts the product into the site cart (Tilda).',
  saveActions: 'Save actions',
  actionsSaved: 'Actions saved',
  actionsLocked: 'Actions are disabled in the product settings',
}

export default function CatalogTab({ product, ctx }: Props) {
  const { t: tr, lang, api, errText } = ctx
  const t = lang === 'en' ? EN : RU
  const [mode, setMode] = useState<CatalogMode>(product.config.catalog?.mode ?? 'off')
  const [maxPages, setMaxPages] = useState(product.config.catalog?.site?.max_pages ?? 30)
  const [includeServices, setIncludeServices] = useState(product.config.catalog?.site?.include_services ?? true)
  const [feedUrl, setFeedUrl] = useState(product.config.catalog?.feed?.url ?? '')
  const [feedFormat, setFeedFormat] = useState<'yml' | 'xml'>(product.config.catalog?.feed?.format ?? 'yml')
  const [busy, setBusy] = useState(false)
  const [fileBusy, setFileBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState(product.catalog_status)
  const features = product.features
  const allowed: Record<CatalogMode, boolean> = {
    off: true,
    site: features.catalog_site,
    feed: features.catalog_feed,
    database: features.catalog_database,
  }

  const [actions, setActions] = useState(product.config.interactivity)
  const [actBusy, setActBusy] = useState(false)
  const [actMsg, setActMsg] = useState<string | null>(null)
  const [actError, setActError] = useState<string | null>(null)
  const actionsAvailable = features.site_actions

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
            catalog: {
              mode,
              site: { max_pages: maxPages, include_services: includeServices },
              feed: { url: feedUrl.trim(), format: feedFormat },
            },
          },
        }),
      })
      ctx.onChanged(d.product)
      setStatus(d.product.catalog_status)
      setMsg(t.saved)
      if (mode === 'database') {
        // Сервер создаёт заявку техспециалисту и отвечает 409 managed_by_tech — это успех для клиента.
        await api('product_catalog_sync', {
          method: 'POST',
          body: JSON.stringify({ id: product.agent_id }),
        }).catch(() => null)
        setStatus((prev) => ({ ...prev, mode: 'database', tech_pending: true }))
        setSyncMsg(t.dbRequested)
      }
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setBusy(false)
    }
  }

  const sync = async () => {
    setBusy(true)
    setSyncMsg(null)
    setError(null)
    try {
      const r = await api<{ ok: boolean; items?: number; catalog_status: typeof status; message?: string }>('product_catalog_sync', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id }),
      })
      setStatus(r.catalog_status)
      if (r.ok) setSyncMsg(t.syncOk + ': ' + (r.items ?? 0))
      else setError(r.message || t.syncErr)
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'sync_failed', lang))
      setStatus((s) => ({ ...s, sync: 'error' }))
    } finally {
      setBusy(false)
    }
  }

  const uploadFile = async (file: File | null) => {
    if (!file) return
    setError(null)
    setSyncMsg(null)
    if (file.size > 2 * 1024 * 1024) {
      setError(t.feedTooLarge)
      return
    }
    setFileBusy(true)
    try {
      const content = await file.text()
      const r = await api<{ ok: boolean; items?: number; catalog_status?: typeof status }>('product_catalog_import', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, filename: file.name, content }),
      })
      if (r.catalog_status) setStatus(r.catalog_status)
      setSyncMsg(t.feedUploadOk + ': ' + (r.items ?? 0))
      setMode('feed')
      setFeedUrl('')
      await ctx.onReload()
    } catch (e) {
      setError(errText(e instanceof Error ? e.message : 'upload_failed', lang))
    } finally {
      setFileBusy(false)
    }
  }

  const saveActions = async () => {
    setActBusy(true)
    setActMsg(null)
    setActError(null)
    try {
      const d = await api<{ product: CabinetProductDetail }>('product_save', {
        method: 'POST',
        body: JSON.stringify({ id: product.agent_id, config: { interactivity: actions } }),
      })
      ctx.onChanged(d.product)
      setActMsg(t.actionsSaved)
    } catch (e) {
      setActError(errText(e instanceof Error ? e.message : 'save_failed', lang))
    } finally {
      setActBusy(false)
    }
  }

  const section = 'rounded-2xl border border-ink-line bg-ink-soft p-5'
  const input = 'min-h-11 w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60'
  const label = 'block text-xs text-paper-dim'
  const chip = (on: boolean) => 'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition ' + (on ? 'border-acid/60 bg-acid/10 text-paper' : 'border-ink-line text-paper-dim hover:text-paper')

  const modes: { key: CatalogMode; title: string; hint: string }[] = [
    { key: 'off', title: t.modeOff, hint: t.modeOffHint },
    { key: 'site', title: t.modeSite, hint: t.modeSiteHint },
    { key: 'feed', title: t.modeFeed, hint: t.modeFeedHint },
    { key: 'database', title: t.modeDb, hint: t.modeDbHint },
  ]

  return (
    <div className="mt-6 space-y-6">
      <section className={section}>
        <h3 className="font-display text-base font-semibold">{t.title}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.lead}</p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {modes.map((m) => {
            const disabled = !allowed[m.key]
            return (
              <button
                key={m.key}
                type="button"
                disabled={disabled}
                onClick={() => setMode(m.key)}
                aria-pressed={mode === m.key}
                className={chip(mode === m.key) + ' !items-start !rounded-2xl !px-4 !py-3 text-left disabled:opacity-40'}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{m.title}</span>
                  <span className="mt-1 block text-xs font-normal text-paper-dim">{disabled ? t.modeLocked : m.hint}</span>
                </span>
              </button>
            )
          })}
        </div>

        {mode === 'site' && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className={label}>
              {t.siteMaxPages}
              <input
                type="number"
                min={5}
                max={100}
                value={maxPages}
                onChange={(e) => setMaxPages(Math.max(5, Math.min(100, Number(e.target.value) || 30)))}
                className={input + ' mt-1'}
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={includeServices} onChange={(e) => setIncludeServices(e.target.checked)} className="h-4 w-4 accent-[#d8ff3f]" />
              {t.includeServices}
            </label>
          </div>
        )}

        {mode === 'feed' && (
          <div className="mt-4 space-y-3">
            <label className={label}>
              {t.feedUrl}
              <input
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                placeholder="https://site.by/export/products.yml"
                className={input + ' mt-1'}
              />
            </label>
            <label className={label}>
              {t.feedFormat}
              <select value={feedFormat} onChange={(e) => setFeedFormat(e.target.value === 'xml' ? 'xml' : 'yml')} className={input + ' mt-1'}>
                <option value="yml">{t.feedFormatYml}</option>
                <option value="xml">{t.feedFormatXml}</option>
              </select>
            </label>
            <div className="rounded-xl border border-ink-line bg-ink p-3">
              <p className="text-xs text-paper-dim">{t.feedUpload}</p>
              <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-ink-line px-4 text-sm text-paper transition hover:border-acid/60">
                {fileBusy ? t.feedUploading : t.feedUploadBtn}
                <input
                  type="file"
                  accept=".xml,.yml,.yaml,application/xml,text/xml"
                  disabled={fileBusy}
                  onChange={(e) => { void uploadFile(e.target.files?.[0] ?? null); e.target.value = '' }}
                  className="sr-only"
                />
              </label>
            </div>
            <details className="rounded-xl border border-ink-line bg-ink p-3 text-sm">
              <summary className="cursor-pointer font-medium">{t.feedHelpTitle}</summary>
              <ul className="mt-2 space-y-1 text-xs text-paper-dim">
                {t.feedHelp.map((line) => <li key={line}>• {line}</li>)}
              </ul>
              <p className="mt-3 text-xs font-medium">{t.feedSampleTitle}</p>
              <pre className="mt-1 overflow-x-auto rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed text-paper-dim">{`<yml_catalog>
  <shop>
    <offers>
      <offer id="1" available="true">
        <name>Товар</name>
        <price>99.90</price>
        <currencyId>BYN</currencyId>
        <categoryId>1</categoryId>
        <description>Описание</description>
        <url>https://site.by/product/1</url>
      </offer>
    </offers>
  </shop>
</yml_catalog>`}</pre>
            </details>
          </div>
        )}

        {mode === 'database' && (
          <div className="mt-4 rounded-xl border border-ink-line bg-ink p-3 text-sm text-paper-dim">
            <p>{t.dbNote}</p>
            {status.tech_pending && <p className="mt-2 text-acid">{t.dbRequested}</p>}
          </div>
        )}

        <div className="mt-4 rounded-xl border border-ink-line bg-ink p-3 text-xs text-paper-dim">
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span>{t.items}: <b className="text-paper">{status.items}</b></span>
            <span>{t.lastSync}: <b className="text-paper">{status.last_sync_at ? new Date(status.last_sync_at).toLocaleString(lang === 'en' ? 'en-GB' : 'ru-RU') : t.never}</b></span>
            {status.sync === 'error' && <span className="text-[#ff8a3d]">{t.error}: {status.error}</span>}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void save()} disabled={busy} className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60">
            {busy ? tr.saving : mode === 'database' ? t.dbRequest : t.save}
          </button>
          {mode !== 'off' && mode !== 'database' && (
            <button type="button" onClick={() => void sync()} disabled={busy} className="inline-flex min-h-11 items-center rounded-full border border-ink-line px-5 text-sm text-paper transition hover:border-acid/60 disabled:opacity-60">
              {busy ? t.syncing : t.sync}
            </button>
          )}
          {msg && <p className="text-sm text-acid">{msg}</p>}
          {syncMsg && <p className="text-sm text-acid">{syncMsg}</p>}
          {error && <p className="text-sm text-[#ff8a3d]">{error}</p>}
        </div>
      </section>

      <section className={section}>
        <h3 className="font-display text-base font-semibold">{t.interactivityTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.interactivityLead}</p>
        {!actionsAvailable && <p className="mt-2 text-xs text-[#ff8a3d]">{t.actionsLocked}</p>}
        <div className="mt-4 space-y-2">
          {([
            ['navigate', t.actNavigate, t.actNavigateHint],
            ['scroll', t.actScroll, t.actScrollHint],
            ['highlight', t.actHighlight, t.actHighlightHint],
            ['lead', t.actLead, t.actLeadHint],
            ['product', t.actProduct, t.actProductHint],
            ['cart', t.actCart, t.actCartHint],
          ] as const).map(([key, title, hint]) => (
            <label key={key} className={'flex items-start gap-3 rounded-xl border border-ink-line bg-ink p-3 ' + (actionsAvailable ? 'cursor-pointer' : 'opacity-50')}>
              <input
                type="checkbox"
                disabled={!actionsAvailable}
                checked={!!actions[key]}
                onChange={(e) => setActions((prev) => ({ ...prev, [key]: e.target.checked }))}
                className="mt-1 h-4 w-4 accent-[#d8ff3f]"
              />
              <span>
                <span className="block text-sm">{title}</span>
                <span className="block text-xs text-paper-dim">{hint}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void saveActions()} disabled={actBusy || !actionsAvailable} className="inline-flex min-h-11 items-center rounded-full bg-acid px-5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60">
            {actBusy ? tr.saving : t.saveActions}
          </button>
          {actMsg && <p className="text-sm text-acid">{actMsg}</p>}
          {actError && <p className="text-sm text-[#ff8a3d]">{actError}</p>}
        </div>
      </section>
    </div>
  )
}
