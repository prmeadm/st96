import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Header from './Header'
import Footer from './Footer'
import SaleWidget from '../sale-agent/SaleWidget'
import { setPageLanguage } from '../../lib/analytics'
import { useLang } from '../../lib/i18n'
import type { ReactNode } from 'react'

export default function Layout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const lang = useLang()
  // Бегущая строка «сайт в разработке» — на языке текущей страницы (EN-версия сайта без русского текста).
  const notice = lang === 'en'
    ? 'the site is under construction — apologies for any inconvenience'
    : 'сайт находится в процессе разработки - приносим извинения за возможные неудобства'

  useEffect(() => {
    document.documentElement.lang = lang
    setPageLanguage(lang)
  }, [lang])

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '')
      requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
      })
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    }
  }, [location.pathname, location.hash])

  return (
    <div className="relative">
      <div className="grain" />
      <Header />
      <AnimatePresence mode="wait">
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: 'easeInOut' }}
        >
          {children}
        </motion.main>
      </AnimatePresence>
      <div className="relative z-[70] flex h-5 w-full items-center overflow-hidden bg-acid-solid text-[11px] font-semibold leading-5 text-ink">
        <div className="flex w-max shrink-0 animate-marquee-fast whitespace-nowrap">
          <span className="px-6">{notice}</span>
          <span className="px-6">{notice}</span>
        </div>
      </div>
      <Footer />
      <SaleWidget />
    </div>
  )
}
