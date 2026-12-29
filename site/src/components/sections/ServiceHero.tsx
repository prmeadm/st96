import { motion } from 'framer-motion'
import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { services as allServices, type Service } from '../../../../crm/shared/data/services'
import Aurora from '../ui/Aurora'
import RevealText from '../ui/RevealText'
import KeywordOrbit from '../ui/KeywordOrbit'
import SaleAgentHero from '../sale-agent/SaleAgentHero'
import HeroVideo from '../ui/HeroVideo'
import MagneticButton from '../ui/MagneticButton'
import { useUi } from '../../lib/i18n'

export default function ServiceHero({ service }: { service: Service }) {
  const t = useUi()
  const total = String(allServices.length).padStart(2, '0')
  const video = service.heroVideo
  const wide = Boolean(video && !video.portrait)
  return (
    <section className="relative flex min-h-[100svh] items-center overflow-hidden pt-28 pb-16 sm:pt-32">
      <Aurora accent={service.accent} />

      <div className={`relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-14 px-5 sm:px-8 ${wide ? 'lg:grid-cols-[1fr_1fr] lg:gap-12' : 'lg:grid-cols-[1.15fr_0.85fr] lg:gap-8'}`}>
        <div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-ink-line px-4 py-1.5 text-xs font-semibold tracking-[0.15em] text-paper-dim uppercase"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: service.accent.solid }}
            />
            {service.kicker} · {service.index}/{total}
          </motion.div>

          <RevealText
            lines={service.title}
            as="h1"
            className={`font-display leading-[1.05] font-semibold text-balance ${
              wide ? 'text-[clamp(2.1rem,5.4vw,3.7rem)]' : 'text-[clamp(2.1rem,7vw,4.2rem)]'
            }`}
          />

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.5 }}
            className="mt-6 max-w-xl text-balance text-lg text-paper-dim sm:text-xl"
          >
            {service.tagline}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.65 }}
            className="mt-9 flex flex-wrap items-center gap-4"
          >
            <MagneticButton
              as="a"
              href="#lead"
              className="inline-flex items-center gap-2 rounded-full px-7 py-4 font-display text-sm font-semibold text-on-solid"
              style={{ background: service.accent.btn }}
            >
              {service.ctaTitle.includes('?') ? t.discuss : service.ctaTitle}
              <ArrowUpRight className="h-4 w-4" />
            </MagneticButton>
            <a
              href="#process"
              data-cursor-hover
              className="inline-flex items-center gap-2 rounded-full border border-ink-line px-7 py-4 text-sm font-semibold text-paper transition-colors hover:border-paper-dim"
            >
              {service.heroNote}
            </a>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.3 }}
        >
          {video ? (
            <HeroVideo
              src={video.src}
              poster={video.poster}
              accent={service.accent}
              portrait={video.portrait}
              audio={video.audio}
            />
          ) : service.slug === 'sale-ai-agent' ? (
            <SaleAgentHero accent={service.accent} />
          ) : (
            <KeywordOrbit keywords={service.keywords} accent={service.accent} />
          )}
        </motion.div>
      </div>

      <motion.div
        className="absolute bottom-8 left-1/2 -translate-x-1/2"
        animate={{ y: [0, 8, 0] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <ArrowDown className="h-5 w-5 text-paper-dim" />
      </motion.div>
    </section>
  )
}
