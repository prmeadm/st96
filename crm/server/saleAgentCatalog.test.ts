// Каталог: парсеры YML/XML и защита от SSRF. Запуск: npm run test:server.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseYml, parseXml, safePublicUrl } from './saleAgent/catalog.js'
import { normalizeConfig } from './saleAgent/settings.js'
import type { AppearanceOptions, ProductFeatures } from './saleAgent/settings.js'

const YML = `<?xml version="1.0" encoding="UTF-8"?>
<yml_catalog date="2026-12-07">
  <shop>
    <categories>
      <category id="1">Кроссовки</category>
    </categories>
    <offers>
      <offer id="p1" available="true">
        <name>Кроссовки Run</name>
        <price>199.90</price>
        <currencyId>BYN</currencyId>
        <categoryId>1</categoryId>
        <description><![CDATA[Лёгкие беговые кроссовки]]></description>
        <url>https://shop.by/p/1</url>
        <param name="Цвет">чёрный</param>
      </offer>
      <offer id="p2" available="false">
        <name>Носки</name>
        <price>12,50</price>
        <categoryId>1</categoryId>
      </offer>
    </offers>
  </shop>
</yml_catalog>`

test('catalog: YML разбирается в товары с ценой, категорией и параметрами', () => {
  const items = parseYml(YML)
  assert.equal(items.length, 2)
  assert.equal(items[0].external_id, 'feed:p1')
  assert.equal(items[0].title, 'Кроссовки Run')
  assert.equal(items[0].price, 199.9)
  assert.equal(items[0].currency, 'BYN')
  assert.equal(items[0].category, 'Кроссовки')
  assert.equal(items[0].availability, 'в наличии')
  assert.deepEqual(items[0].attrs, { 'Цвет': 'чёрный' })
  assert.equal(items[1].price, 12.5)
  assert.equal(items[1].availability, 'нет в наличии')
})

test('catalog: универсальный XML тоже разбирается', () => {
  const xml = `<products>
    <product id="9" type="service"><name>Настройка сайта</name><price>500</price><currency>BYN</currency><description>Под ключ</description><url>https://studio.by/s</url></product>
  </products>`
  const items = parseXml(xml)
  assert.equal(items.length, 1)
  assert.equal(items[0].kind, 'service')
  assert.equal(items[0].title, 'Настройка сайта')
  assert.equal(items[0].price, 500)
})

test('catalog: SSRF — только публичные http(s)', () => {
  assert.equal(safePublicUrl('https://shop.by/feed.yml'), 'https://shop.by/feed.yml')
  assert.equal(safePublicUrl('shop.by/feed.yml'), 'https://shop.by/feed.yml')
  assert.equal(safePublicUrl('http://127.0.0.1/feed'), null)
  assert.equal(safePublicUrl('http://10.0.0.5/feed'), null)
  assert.equal(safePublicUrl('http://192.168.1.2/feed'), null)
  assert.equal(safePublicUrl('http://localhost/feed'), null)
  assert.equal(safePublicUrl('file:///etc/passwd'), null)
})

test('catalog: режим вне разрешённых продуктом отбрасывается', () => {
  const options: AppearanceOptions = {
    mascot: ['acid'], accessories: ['scarf'], accessory_colors: ['pink'], chat: ['acid'], positions: ['right'],
  }
  const features: ProductFeatures = {
    voice: true, lead_form: true, site_actions: true, proactive: false, summary: true,
    catalog_site: false, catalog_feed: true, catalog_database: false,
    action_navigate: true, action_scroll: true, action_highlight: true, action_form: true,
  }
  const cfg = normalizeConfig({ catalog: { mode: 'site' } }, null, options, undefined, features)
  assert.equal(cfg.catalog.mode, 'off')
  const cfg2 = normalizeConfig({ catalog: { mode: 'feed', feed: { url: 'shop.by/feed.yml' } } }, null, options, undefined, features)
  assert.equal(cfg2.catalog.mode, 'feed')
  assert.equal(cfg2.catalog.feed.url, 'https://shop.by/feed.yml')
})

test('catalog: интерактивность сохраняет выключенные действия', () => {
  const cfg = normalizeConfig({ interactivity: { navigate: false, lead: false } })
  assert.equal(cfg.interactivity.navigate, false)
  assert.equal(cfg.interactivity.lead, false)
  assert.equal(cfg.interactivity.scroll, true)
})

import { validateActions } from './saleAgent/chat.js'

test('actions: сервер пропускает только разрешённые и безопасные действия', () => {
  const flags = { navigate: true, scroll: true, highlight: false, lead: false }
  const out = validateActions(
    [
      { type: 'navigate', path: '/catalog' },
      { type: 'navigate', path: 'https://evil.example' },
      { type: 'scroll', target: '#delivery' },
      { type: 'scroll', target: '#not-on-page' },
      { type: 'highlight', target: '#delivery' },
      { type: 'lead' },
    ],
    flags,
    ['#delivery'],
  )
  assert.deepEqual(out, [
    { type: 'navigate', path: '/catalog' },
    { type: 'scroll', target: '#delivery' },
  ])
})

test('actions: не больше двух и только объекты', () => {
  const flags = { navigate: true, scroll: true, highlight: true, lead: true }
  const out = validateActions(
    [{ type: 'navigate', path: '/a' }, { type: 'navigate', path: '/b' }, { type: 'navigate', path: '/c' }, null, 'x'],
    flags,
    [],
  )
  assert.equal(out.length, 2)
})

test('catalog: JSON-LD additionalProperty попадает в параметры', async () => {
  const { crawlSite } = await import('./saleAgent/catalog.js')
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    '@type': 'Product', name: 'Куртка', url: 'https://shop.by/p/3',
    additionalProperty: [{ '@type': 'PropertyValue', name: 'Размер', value: '42' }],
  })}</script></head></html>`
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: any) => {
    const url = String(input)
    const body = url.includes('sitemap') ? '<urlset><url><loc>https://shop.by/p/3</loc></url></urlset>' : html
    return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } })
  }) as any
  try {
    const items = await crawlSite('https://shop.by', { mode: 'site', site: { max_pages: 5, include_services: false }, feed: { url: null, format: 'yml' } } as any)
    assert.equal(items.length, 1)
    assert.equal(items[0].attrs['Размер'], '42')
  } finally {
    globalThis.fetch = realFetch
  }
})
