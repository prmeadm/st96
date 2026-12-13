import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const BASE_URL = 'https://st96.by'
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = resolve(rootDir, 'dist')

// Must be set before the server entry (and its component graph) is imported.
;(globalThis as { __PRERENDER__?: boolean }).__PRERENDER__ = true

type Lang = 'ru' | 'en'

type PrerenderRoute = {
  /** Language-neutral path, e.g. '/' or '/privacy'. */
  path: string
  lang: Lang
  /** File written inside dist/. */
  out: string
  title: string
  description: string
}

const localized = (lang: Lang, path: string) =>
  lang === 'en' ? (path === '/' ? '/en' : `/en${path}`) : path

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function setAlternate(html: string, hreflang: string, href: string) {
  const pattern = new RegExp(
    `<link rel="alternate" hreflang="${escapeRegExp(hreflang)}" href="[^"]*"\\s*\\/>`,
  )
  return html.replace(pattern, `<link rel="alternate" hreflang="${hreflang}" href="${href}" />`)
}

/** Rewrites the head of the built index.html so each static file describes its own route. */
function patchHead(html: string, route: PrerenderRoute): string {
  const url = BASE_URL + localized(route.lang, route.path)
  const locale = route.lang === 'en' ? 'en_US' : 'ru_RU'
  let out = html

  out = out.replace(/<html lang="[^"]*"/, `<html lang="${route.lang}"`)
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(route.title)}</title>`)
  out = out.replace(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/,
    `<meta name="description" content="${escapeHtml(route.description)}" />`,
  )
  out = out.replace(
    /<link rel="canonical" href="[^"]*"\s*\/>/,
    `<link rel="canonical" href="${url}" />`,
  )
  out = setAlternate(out, 'ru', BASE_URL + localized('ru', route.path))
  out = setAlternate(out, 'en', BASE_URL + localized('en', route.path))
  out = setAlternate(out, 'x-default', BASE_URL + localized('ru', route.path))
  out = out.replace(
    /<meta property="og:locale" content="[^"]*"\s*\/>/,
    `<meta property="og:locale" content="${locale}" />`,
  )
  out = out.replace(
    /<meta property="og:url" content="[^"]*"\s*\/>/,
    `<meta property="og:url" content="${url}" />`,
  )
  out = out.replace(
    /<meta property="og:title" content="[\s\S]*?"\s*\/>/,
    `<meta property="og:title" content="${escapeHtml(route.title)}" />`,
  )
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/,
    `<meta property="og:description" content="${escapeHtml(route.description)}" />`,
  )
  out = out.replace(
    /<meta name="twitter:title" content="[\s\S]*?"\s*\/>/,
    `<meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
  )
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/,
    `<meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
  )

  return out
}

/**
 * framer-motion renders every scroll reveal with inline `opacity:0` because it
 * expects to animate on the client. Google's crawler does not run that script, so
 * the static copy has to be visible as-is.
 */
const forceVisible = (html: string) => html.replace(/opacity:\s*0(?![.\d])/g, 'opacity:1')

const vite = await createServer({
  root: rootDir,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { render } = (await vite.ssrLoadModule('/site/src/entry-server.tsx')) as {
    render: (url: string) => string
  }
  const { ui } = (await vite.ssrLoadModule('/site/src/data/ui.ts')) as {
    ui: {
      ru: { seoTitle: string; seoDescription: string }
      en: { seoTitle: string; seoDescription: string }
    }
  }
  const { OPERATOR } = (await vite.ssrLoadModule('/crm/shared/data/privacy.ts')) as {
    OPERATOR: { short: string; site: string }
  }
  // Сервисные страницы и каталог prerender'им тоже: nginx (try_files ... /index.html)
  // иначе отдаёт на их адресах prerender главной, и при перезагрузке/прямом входе
  // браузер сначала рисует чужую страницу, а после hydration контент «прыгает».
  const { getServices } = (await vite.ssrLoadModule('/site/src/data/content.ts')) as {
    getServices: (lang: Lang) => Array<{ slug: string; navLabel: string; tagline?: string }>
  }
  const { catalogCopy } = (await vite.ssrLoadModule('/site/src/components/catalog/catalog.ts')) as {
    catalogCopy: { ru: { title: string; lead: string }; en: { title: string; lead: string } }
  }

  const serviceRoutes: PrerenderRoute[] = []
  for (const lang of ['ru', 'en'] as Lang[]) {
    for (const s of getServices(lang)) {
      serviceRoutes.push({
        path: `/${s.slug}`,
        lang,
        out: lang === 'ru' ? `${s.slug}/index.html` : `en/${s.slug}/index.html`,
        title: `${s.navLabel} — ST96`,
        description: s.tagline ?? (lang === 'ru' ? ui.ru.seoDescription : ui.en.seoDescription),
      })
    }
  }
  const catalogRoutes: PrerenderRoute[] = (['ru', 'en'] as Lang[]).map((lang) => ({
    path: '/catalog',
    lang,
    out: lang === 'ru' ? 'catalog/index.html' : 'en/catalog/index.html',
    title: `${catalogCopy[lang].title} — ST96`,
    description: catalogCopy[lang].lead,
  }))

  const routes: PrerenderRoute[] = [
    {
      path: '/',
      lang: 'ru',
      out: 'index.html',
      title: ui.ru.seoTitle,
      description: ui.ru.seoDescription,
    },
    ...serviceRoutes,
    ...catalogRoutes,
    {
      path: '/privacy',
      lang: 'ru',
      out: 'privacy/index.html',
      title: 'Политика обработки персональных данных — ST96',
      description: `Политика ${OPERATOR.short} в отношении обработки персональных данных на сайте ${OPERATOR.site}.`,
    },
    {
      path: '/offer',
      lang: 'ru',
      out: 'offer/index.html',
      title: 'Публичная оферта на оказание услуг — ST96',
      description: `Публичная оферта ${OPERATOR.short} на оказание услуг (продукты, поддержка, доработки, пакеты и кредиты) ${OPERATOR.site}.`,
    },
    {
      path: '/',
      lang: 'en',
      out: 'en/index.html',
      title: ui.en.seoTitle,
      description: ui.en.seoDescription,
    },
    {
      path: '/privacy',
      lang: 'en',
      out: 'en/privacy/index.html',
      title: 'Personal Data Processing Policy — ST96',
      description: `Personal data processing policy of KINGSGARDEN LLC on the ${OPERATOR.site} website.`,
    },
    {
      path: '/offer',
      lang: 'en',
      out: 'en/offer/index.html',
      title: 'Public Offer for the Provision of Services — ST96',
      description: `Public offer of KINGSGARDEN LLC for the provision of services (products, support, development, packages and credits) at ${OPERATOR.site}.`,
    },
  ]

  const template = readFileSync(resolve(distDir, 'index.html'), 'utf8')
  const marker = '<div id="root"></div>'

  if (!template.includes(marker)) {
    throw new Error(`prerender: "${marker}" not found in dist/index.html`)
  }

  for (const route of routes) {
    const url = localized(route.lang, route.path)
    const body = forceVisible(render(url))
    const html = patchHead(template.replace(marker, `<div id="root">${body}</div>`), route)
    const target = resolve(distDir, route.out)

    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, html)
    console.log(`prerender: ${url} -> dist/${route.out} (${body.length} B)`)
  }
} finally {
  await vite.close()
}
