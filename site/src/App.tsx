import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { trackClicks } from './lib/analytics'
import { captureAttribution } from './lib/attribution'
import Layout from './components/layout/Layout'
import CustomCursor from './components/ui/CustomCursor'
import Home from './pages/Home'
import ServicePage from './pages/ServicePage'
import CatalogPage from './pages/CatalogPage'
import PrivacyRoute from './pages/PrivacyRoute'
import Cabinet from './pages/Cabinet'
import Auth from './pages/Auth'
import Succes from './pages/Succes'
import Offer from './pages/Offer'
import OfferEn from './pages/OfferEn'
import CookieBanner from './components/ui/CookieBanner'

function App() {
  useEffect(() => {
    captureAttribution()
    // Supabase после подтверждения email возвращает токены на Site URL. Если redirect_to ещё не
    // добавлен в Supabase Allow list, ссылка приходит на «/» — уводим токены на /succes.
    const payload = window.location.search + window.location.hash
    if (
      /(access_token|error_description|token_hash)=/.test(payload) &&
      /(type=(signup|email)|error_code=)/.test(payload)
    ) {
      const prefix = window.location.pathname.startsWith('/en') ? '/en' : ''
      window.location.replace(prefix + '/succes' + window.location.search + window.location.hash)
      return
    }
    document.addEventListener('click', trackClicks)
    return () => document.removeEventListener('click', trackClicks)
  }, [])

  return (
    <>
      <CustomCursor />
      <CookieBanner />
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/privacy" element={<PrivacyRoute />} />
          <Route path="/en" element={<Home />} />
          <Route path="/en/privacy" element={<PrivacyRoute />} />
          <Route path="/offer" element={<Offer />} />
          <Route path="/en/offer" element={<OfferEn />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/en/auth" element={<Auth lang="en" />} />
          <Route path="/succes" element={<Succes />} />
          <Route path="/en/succes" element={<Succes lang="en" />} />
          <Route path="/cabinet" element={<Cabinet />} />
          <Route path="/en/cabinet" element={<Cabinet lang="en" />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/en/catalog" element={<CatalogPage />} />
          <Route path="/en/:slug" element={<ServicePage />} />
          <Route path="/:slug" element={<ServicePage />} />
        </Routes>
      </Layout>
    </>
  )
}

export default App
