import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, CreditCard, MessageCircle, ShoppingCart, Sparkles } from 'lucide-react'
import type { Accent } from '../../../../crm/shared/data/services'
import { useLang } from '../../lib/i18n'
import Mascot, { type MascotMood } from './Mascot'

const COPY = {
  ru: {
    aria: 'Анимация: Sale AI-агент продаёт себя сам — подбирает товар, отвечает на вопросы и оставляет заявку',
    online: 'На связи 24/7',
    bubbles: [
      { icon: 'chat', text: 'Подберу товар из каталога' },
      { icon: 'sparkles', text: 'Отвечу на вопрос за секунды' },
      { icon: 'cart', text: 'Соберу корзину' },
      { icon: 'pay', text: 'Доведу до оплаты' },
      { icon: 'check', text: 'Оставлю заявку в CRM' },
    ],
  },
  en: {
    aria: 'Animation: the Sale AI agent sells itself — picks products, answers questions and files the lead',
    online: 'Online 24/7',
    bubbles: [
      { icon: 'chat', text: 'Picks the right product from your catalog' },
      { icon: 'sparkles', text: 'Answers any question in seconds' },
      { icon: 'cart', text: 'Fills the cart for you' },
      { icon: 'pay', text: 'Guides you to checkout' },
      { icon: 'check', text: 'Files the lead in your CRM' },
    ],
  },
} as const

const MOODS: MascotMood[] = ['speaking', 'agree', 'typing']

export default function SaleAgentHero({ accent }: { accent: Accent }) {
  const lang = useLang()
  const t = COPY[lang]
  const reduce = useReducedMotion() ?? false
  const [mood, setMood] = useState<MascotMood>('speaking')

  useEffect(() => {
    if (reduce) return
    let i = 0
    const id = window.setInterval(() => {
      i = (i + 1) % MOODS.length
      setMood(MOODS[i])
    }, 3400)
    return () => window.clearInterval(id)
  }, [reduce])

  const positions = [
    'top-0 left-0',
    'top-[2%] right-0',
    'top-[38%] right-0',
    'bottom-[4%] left-0',
    'bottom-[2%] right-0',
  ]
  const wander = [
    { x: [0, 7, -5, 0], y: [0, -9, 5, 0], rotate: [0, -1.6, 1.2, 0], duration: 6.8, delay: 0 },
    { x: [0, -6, 5, 0], y: [0, 6, -8, 0], rotate: [0, 1.8, -1.4, 0], duration: 7.6, delay: 0.6 },
    { x: [0, 6, -6, 0], y: [0, -7, 7, 0], rotate: [0, -1.2, 1.6, 0], duration: 8.4, delay: 1.2 },
    { x: [0, -5, 6, 0], y: [0, 7, -6, 0], rotate: [0, 1.4, -1.8, 0], duration: 7.2, delay: 1.5 },
    { x: [0, 5, -7, 0], y: [0, -6, 8, 0], rotate: [0, -1.5, 1.3, 0], duration: 9, delay: 1.8 },
  ]

  return (
    <div
      role="group"
      aria-label={t.aria}
      className="relative mx-auto aspect-square w-full max-w-[460px]"
    >
      {/* мягкое свечение и вращающиеся кольца — глубина сцены */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[8%] rounded-full opacity-70"
        style={{ background: `radial-gradient(circle at 50% 46%, ${accent.soft} 0%, transparent 68%)` }}
      />
      {!reduce && (
        <>
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[10%] rounded-full border border-dashed"
            style={{ borderColor: 'color-mix(in oklab, var(--color-paper) 18%, transparent)' }}
            animate={{ rotate: 360 }}
            transition={{ duration: 70, repeat: Infinity, ease: 'linear' }}
          />
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[20%] rounded-full border"
            style={{ borderColor: accent.soft }}
            animate={{ rotate: -360 }}
            transition={{ duration: 95, repeat: Infinity, ease: 'linear' }}
          />
        </>
      )}

      {/* сам маскот */}
      <div className="absolute inset-0 grid place-items-center">
        <Mascot
          size={360}
          mood={reduce ? 'agree' : mood}
          theme="acid"
          interactive
          sparkles
          className="block h-[50%] w-[50%] drop-shadow-[0_0_38px_rgba(216,255,63,0.18)] sm:h-[54%] sm:w-[54%]"
        />
      </div>

      {/* плашка «на связи 24/7» */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        className="absolute top-[17%] right-[4%] inline-flex items-center gap-1.5 rounded-full border border-ink-line bg-ink-soft/90 px-3 py-1.5 text-[11px] font-semibold text-paper backdrop-blur-sm sm:text-xs"
      >
        <span className="relative flex h-2 w-2">
          {!reduce && (
            <motion.span
              aria-hidden="true"
              className="absolute inline-flex h-full w-full rounded-full"
              style={{ background: accent.solid }}
              animate={{ scale: [1, 2.4], opacity: [0.7, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: accent.solid }} />
        </span>
        {t.online}
      </motion.div>

      {/* 3 «бродящие» анимации-подсказки, продающие агента */}
      {t.bubbles.map((b, i) => {
        const w = wander[i]
        const Icon = b.icon === 'chat' ? MessageCircle : b.icon === 'sparkles' ? Sparkles : b.icon === 'cart' ? ShoppingCart : b.icon === 'pay' ? CreditCard : Check
        return (
          <motion.div
            key={b.text}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.35 + i * 0.18, duration: 0.5 }}
            className={`pointer-events-none absolute z-10 ${positions[i]}`}
          >
            <motion.div
              animate={reduce ? undefined : { x: w.x, y: w.y, rotate: w.rotate }}
              transition={
                reduce
                  ? undefined
                  : {
                      duration: w.duration,
                      delay: w.delay,
                      repeat: Infinity,
                      repeatType: 'mirror',
                      ease: 'easeInOut',
                    }
              }
              className="flex max-w-[150px] items-start gap-1.5 rounded-2xl border border-ink-line bg-ink-soft/90 px-3 py-2 text-[11px] leading-snug font-medium text-paper shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-sm sm:max-w-[190px] sm:gap-2 sm:px-3.5 sm:py-2.5 sm:text-sm"
            >
              <span
                className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full"
                style={{ background: accent.solid, color: 'var(--color-on-solid)' }}
              >
                <Icon className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span>{b.text}</span>
            </motion.div>
          </motion.div>
        )
      })}
    </div>
  )
}
