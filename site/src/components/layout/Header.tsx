import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X, ArrowUpRight, UserRound, ChevronDown } from 'lucide-react'
import { getServices } from '../../data/content'
import { localePath, stripLang, useLang, useUi } from '../../lib/i18n'
import { trackLanguageSwitch } from '../../lib/analytics'
import MagneticButton from '../ui/MagneticButton'

export default function Header() {
  const location = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const [mega, setMega] = useState(false)
  const [mobileServices, setMobileServices] = useState(false)
  const megaRef = useRef<HTMLDivElement | null>(null)
  const locationKey = location.pathname + location.hash
  const [menu, setMenu] = useState({ open: false, key: locationKey })
  const open = menu.open && menu.key === locationKey
  const setOpen = (next: boolean) => setMenu({ open: next, key: locationKey })
  const navigate = useNavigate()
  const lang = useLang()
  const t = useUi()
  const otherLang = lang === 'ru' ? 'en' : 'ru'
  const services = getServices(lang)
  const serviceItems = services.map((s) => ({ label: s.navLabel, kicker: s.kicker, tagline: s.tagline, index: s.index, to: localePath(lang, '/' + s.slug) }))
  const catalogTo = localePath(lang, '/catalog')
  const signInPath = localePath(lang, '/auth')
  const isHome = stripLang(location.pathname) === '/'
  const switchTo = localePath(otherLang, stripLang(location.pathname)) + location.hash
  const navLabel = lang === 'ru' ? 'Основная навигация' : 'Main navigation'
  const isActive = (to: string) => stripLang(location.pathname) === stripLang(to)
  const isServicePage = serviceItems.some((s) => isActive(s.to))
  const onSwitch = () => {
    trackLanguageSwitch(lang, otherLang)
    setOpen(false)
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : ''
    return () => { document.documentElement.style.overflow = '' }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu((m) => ({ ...m, open: false })) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (!mega) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setMega(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mega])

  // мега-меню по клику: клик вне панели/навигации закрывает его
  useEffect(() => {
    if (!mega) return
    const onPointerDown = (e: MouseEvent) => {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) setMega(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [mega])

  const goToLead = (e: React.MouseEvent) => {
    e.preventDefault()
    setOpen(false)
    if (isHome) {
      document.getElementById('lead')?.scrollIntoView({ behavior: 'smooth' })
    } else {
      navigate(localePath(lang, '/') + '#lead')
    }
  }

  const leadHref = (isHome ? '' : localePath(lang, '/')) + '#lead'
  const closeAll = () => { setOpen(false); setMega(false); setMobileServices(false) }

  return (
    <header className={scrolled || open || mega ? 'fixed inset-x-0 top-0 z-50 bg-ink/85 backdrop-blur-md border-b border-ink-line transition-colors duration-300' : 'fixed inset-x-0 top-0 z-50 bg-transparent transition-colors duration-300'}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 sm:h-20 sm:px-8">
        <Link to={localePath(lang, '/')} onClick={closeAll} className="-mx-2 -my-2 shrink-0 rounded-full px-2 py-2 font-display text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid" data-cursor-hover>
          ST<span className="text-acid">96</span>
        </Link>

        <nav ref={megaRef} aria-label={navLabel} className="hidden items-center gap-5 xl:flex">
          <Link to={localePath(lang, '/')} onClick={closeAll} data-cursor-hover aria-current={isHome ? 'page' : undefined}
            className={isHome ? 'relative whitespace-nowrap text-sm font-medium text-paper transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid' : 'relative whitespace-nowrap text-sm font-medium text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid'}>
            {t.home}
            {isHome && <motion.span layoutId="nav-dot" aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-acid" />}
          </Link>

          <div className="relative">
            <button type="button" onClick={() => setMega((v) => !v)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMega((v) => !v) } }} aria-expanded={mega} aria-haspopup="true" data-cursor-hover
              className={isServicePage ? 'relative inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-paper transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid' : 'relative inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid'}>
              {t.servicesTitle}
              <ChevronDown aria-hidden="true" className={mega ? 'h-3.5 w-3.5 rotate-180 transition-transform duration-200' : 'h-3.5 w-3.5 transition-transform duration-200'} />
              {isServicePage && <motion.span layoutId="nav-dot" aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-acid" />}
            </button>
          </div>

          <Link to={catalogTo} onClick={closeAll} data-cursor-hover aria-current={isActive(catalogTo) ? 'page' : undefined}
            className={isActive(catalogTo) ? 'relative whitespace-nowrap text-sm font-medium text-paper transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid' : 'relative whitespace-nowrap text-sm font-medium text-paper-dim transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid'}>
            {t.catalogNav}
            {isActive(catalogTo) && <motion.span layoutId="nav-dot" aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-acid" />}
          </Link>

          <AnimatePresence>
            {mega && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18, ease: 'easeOut' }}
                className="fixed inset-x-0 top-20 border-b border-ink-line bg-ink/95 shadow-2xl backdrop-blur-xl">
                <div className="mx-auto max-w-7xl px-8 py-8">
                  <p className="mb-4 text-[11px] font-semibold tracking-[0.2em] text-paper-dim uppercase">{t.servicesTitle}</p>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-5">
                    {serviceItems.map((s) => (
                      <Link key={s.to} to={s.to} onClick={closeAll} data-cursor-hover className="group flex flex-col gap-1.5 rounded-2xl border border-transparent p-4 transition-colors hover:border-ink-line hover:bg-ink-soft">
                        <span className="font-display text-xs font-semibold text-acid">{s.index}</span>
                        <span className="font-display text-sm font-semibold leading-snug text-paper group-hover:text-acid">{s.label}</span>
                        <span className="line-clamp-2 text-xs leading-relaxed text-paper-dim">{s.tagline}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <Link to={switchTo} onClick={onSwitch} hrefLang={otherLang} aria-label={t.switchTo} title={t.switchTo} data-cursor-hover
            className="inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-full border border-ink-line px-3 font-display text-xs font-semibold tracking-wider transition-colors hover:border-paper-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
            <span className="text-acid">{t.langShort}</span>
            <span className="text-paper-dim">/</span>
            <span className="text-paper-dim">{t.langOtherShort}</span>
          </Link>
          <Link to={signInPath} aria-label={t.signIn} title={t.signIn} data-cursor-hover
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-ink-line px-3 text-sm font-medium text-paper-dim transition-colors hover:border-acid/60 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid">
            <UserRound className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t.signIn}</span>
          </Link>
          <MagneticButton as="a" href={leadHref} onClick={goToLead}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-paper px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-acid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid sm:inline-flex">
            {t.discuss}
            <ArrowUpRight className="h-4 w-4" />
          </MagneticButton>

          <button type="button" onClick={() => setOpen(!open)} className="grid h-10 w-10 place-items-center rounded-full border border-ink-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid xl:hidden"
            aria-label={t.menu} aria-expanded={open} aria-controls="mobile-nav" data-cursor-hover>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div id="mobile-nav" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-ink-line bg-ink sm:max-h-[calc(100dvh-5rem)] xl:hidden">
            <nav aria-label={navLabel} className="flex flex-col gap-1 px-5 py-6">
              <MobileLink to={localePath(lang, '/')} active={isHome} onGo={closeAll}>{t.home}</MobileLink>

              <div className="border-b border-ink-line/60">
                <button type="button" onClick={() => setMobileServices((v) => !v)} aria-expanded={mobileServices}
                  className="flex w-full items-center justify-between py-4 font-display text-2xl font-medium text-paper">
                  {t.servicesTitle}
                  <ChevronDown aria-hidden="true" className={mobileServices ? 'h-5 w-5 rotate-180 text-paper-dim transition-transform duration-200' : 'h-5 w-5 text-paper-dim transition-transform duration-200'} />
                </button>
                <AnimatePresence>
                  {mobileServices && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                      <div className="flex flex-col pb-3">
                        {serviceItems.map((s) => (
                          <Link key={s.to} to={s.to} onClick={closeAll} className="flex items-center gap-3 border-b border-ink-line/40 py-3 text-base text-paper-dim transition-colors hover:text-acid">
                            <span className="font-display text-xs font-semibold text-acid">{s.index}</span>
                            {s.label}
                          </Link>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <MobileLink to={catalogTo} active={isActive(catalogTo)} onGo={closeAll}>{t.catalogNav}</MobileLink>

              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.4 }} className="mt-6">
                <Link to={signInPath} onClick={closeAll} className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink-line px-6 py-3.5 text-center font-semibold text-paper transition-colors hover:border-acid/60">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  {t.signIn}
                </Link>
              </motion.div>
              <motion.a href={leadHref} onClick={goToLead} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.4 }}
                className="mt-6 inline-flex items-center justify-center gap-1.5 rounded-full bg-acid-solid px-6 py-3.5 text-center font-semibold text-on-solid">
                {t.discuss}
                <ArrowUpRight className="h-4 w-4" />
              </motion.a>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

function MobileLink({ to, active, onGo, children }: { to: string; active: boolean; onGo: () => void; children: React.ReactNode }) {
  return (
    <Link to={to} onClick={onGo} aria-current={active ? 'page' : undefined}
      className={active ? 'flex items-center justify-between border-b border-ink-line/60 py-4 font-display text-2xl font-medium text-acid' : 'flex items-center justify-between border-b border-ink-line/60 py-4 font-display text-2xl font-medium text-paper'}>
      {children}
      <ArrowUpRight className="h-5 w-5 text-paper-dim" />
    </Link>
  )
}
