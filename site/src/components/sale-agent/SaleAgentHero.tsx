import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, CreditCard, MessageCircle, ShoppingCart, Sparkles } from 'lucide-react'
import type { Accent } from '../../../../crm/shared/data/services'
import { useLang } from '../../lib/i18n'
import Mascot, { type MascotMood } from './Mascot'

type BubbleIcon = 'chat' | 'sparkles' | 'cart' | 'pay' | 'check'
type BubbleData = { icon: BubbleIcon; text: string }

const COPY = {
  ru: {
    aria: 'Анимация: Sale AI-агент продаёт себя сам — подбирает товар, отвечает на вопросы, собирает корзину, доводит до оплаты и оставляет заявку',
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
    aria: 'Animation: the Sale AI agent sells itself — picks products, answers questions, fills the cart, guides to checkout and files the lead',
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

const ICONS = {
  chat: MessageCircle,
  sparkles: Sparkles,
  cart: ShoppingCart,
  pay: CreditCard,
  check: Check,
} as const

const MOODS: MascotMood[] = ['speaking', 'agree', 'typing']

// «Бродящие» траектории: карточки едва заметно дышат вокруг маскота.
const WANDER = [
  { x: [0, 5, -4, 0], y: [0, -8, 5, 0], rotate: [0, -1.4, 1.1, 0], duration: 6.8, delay: 0 },
  { x: [0, -4, 5, 0], y: [0, 6, -8, 0], rotate: [0, 1.6, -1.2, 0], duration: 7.6, delay: 0.6 },
  { x: [0, 6, -5, 0], y: [0, -6, 6, 0], rotate: [0, -1.2, 1.5, 0], duration: 8.4, delay: 1.2 },
  { x: [0, 4, -5, 0], y: [0, 7, -6, 0], rotate: [0, 1.3, -1.7, 0], duration: 7.2, delay: 1.5 },
  { x: [0, -5, 4, 0], y: [0, -6, 7, 0], rotate: [0, -1.4, 1.3, 0], duration: 9, delay: 1.8 },
]

// Асимметричное созвездие вокруг маскота: высоты и отступы намеренно разные.
const PLACEMENT: { pos: string; align: 'start' | 'end'; rotate: number; width?: string }[] = [
  { pos: 'left-0 top-0', align: 'start', rotate: -2 },
  { pos: 'right-0 top-[11%]', align: 'end', rotate: 1.5 },
  { pos: 'right-0 top-[45%]', align: 'end', rotate: -1.5, width: 'max-w-[41%] sm:max-w-[176px]' },
  { pos: 'left-0 bottom-[10%]', align: 'start', rotate: 1.8 },
  { pos: 'right-0 bottom-0', align: 'end', rotate: -1.2 },
]

function Bubble({
  b,
  i,
  accent,
  reduce,
}: {
  b: BubbleData
  i: number
  accent: Accent
  reduce: boolean
}) {
  const w = WANDER[i] ?? WANDER[0]
  const p = PLACEMENT[i] ?? PLACEMENT[0]
  const Icon = ICONS[b.icon] ?? Check
  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.35 + i * 0.12, duration: 0.5 }}
      className={`absolute z-20 flex ${p.width ?? 'max-w-[41%] sm:max-w-[190px]'} ${p.align === 'end' ? 'justify-end' : 'justify-start'} ${p.pos}`}
    >
      <motion.div
        animate={reduce ? undefined : { x: w.x, y: w.y, rotate: w.rotate.map((r) => r + p.rotate) }}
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
        className="flex w-fit max-w-full items-start gap-1.5 rounded-2xl border border-ink-line bg-ink-soft/90 px-3 py-2 text-[11px] leading-snug font-medium text-paper shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-sm sm:gap-2 sm:px-3.5 sm:py-2.5 sm:text-sm"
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
}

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

  const bubbles = t.bubbles as readonly BubbleData[]

  return (
    <div role="group" aria-label={t.aria} className="relative isolate mx-auto aspect-[46/47] w-full max-w-[460px]">
      {/* Маскот с кольцами и свечением — в центре сцены */}
      <div className="absolute top-1/2 left-1/2 grid aspect-square w-[44%] -translate-x-1/2 -translate-y-1/2 place-items-center sm:w-[58%]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[-28%] -z-10 rounded-full opacity-70"
          style={{ background: `radial-gradient(circle at 50% 46%, ${accent.soft} 0%, transparent 68%)` }}
        />
        {!reduce && (
          <>
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[-24%] -z-10 rounded-full border border-dashed"
              style={{ borderColor: 'color-mix(in oklab, var(--color-paper) 18%, transparent)' }}
              animate={{ rotate: 360 }}
              transition={{ duration: 70, repeat: Infinity, ease: 'linear' }}
            />
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[-6%] -z-10 rounded-full border"
              style={{ borderColor: accent.soft }}
              animate={{ rotate: -360 }}
              transition={{ duration: 95, repeat: Infinity, ease: 'linear' }}
            />
          </>
        )}
        <Mascot
          size={360}
          mood={reduce ? 'agree' : mood}
          theme="acid"
          interactive
          sparkles
          className="relative z-10 block h-full w-full drop-shadow-[0_0_38px_rgba(216,255,63,0.18)]"
        />
      </div>

      {/* Плашка статуса — у плеча маскота, слегка наклонена */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        className="absolute top-[27%] left-[4%] z-20 max-w-[46%] sm:max-w-none"
      >
        <motion.div
          animate={reduce ? undefined : { y: [0, -5, 3, 0], rotate: [-2, -1, -3, -2] }}
          transition={reduce ? undefined : { duration: 7.4, repeat: Infinity, ease: 'easeInOut' }}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink-line bg-ink-soft/90 px-3 py-1.5 text-[11px] font-semibold text-paper backdrop-blur-sm sm:text-xs"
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
      </motion.div>

      {/* Карточки-подсказки вокруг маскота */}
      {bubbles.map((b, i) => (
        <Bubble key={i} b={b} i={i} accent={accent} reduce={reduce} />
      ))}
    </div>
  )
}
