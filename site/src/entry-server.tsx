import { Route, Routes, StaticRouter } from 'react-router-dom'
import { renderToStaticMarkup } from 'react-dom/server'
import Layout from './components/layout/Layout'
import Home from './pages/Home'
import PrivacyRoute from './pages/PrivacyRoute'
import Offer from './pages/Offer'
import OfferEn from './pages/OfferEn'
import CatalogPage from './pages/CatalogPage'
import ServicePage from './pages/ServicePage'

/**
 * Static-render one public URL for the build (`scripts/prerender.ts`).
 *
 * Only the crawlable / document routes are handled here; service pages and the
 * cabinet stay client-rendered. `App` is deliberately not reused: it imports the
 * cabinet, which pulls in `import.meta.env`, and it mounts browser-only widgets.
 */
export function render(url: string): string {
  return renderToStaticMarkup(
    <StaticRouter location={url}>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/en" element={<Home />} />
          {/* Сервисные страницы и каталог — их prerender отдаёт nginx по прямым заходам. */}
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/en/catalog" element={<CatalogPage />} />
          <Route path="/en/:slug" element={<ServicePage />} />
          <Route path="/:slug" element={<ServicePage />} />
          <Route path="/privacy" element={<PrivacyRoute />} />
          <Route path="/en/privacy" element={<PrivacyRoute />} />
          <Route path="/offer" element={<Offer />} />
          <Route path="/en/offer" element={<OfferEn />} />
        </Routes>
      </Layout>
    </StaticRouter>,
  )
}
