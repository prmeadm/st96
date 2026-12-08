import { useEffect, useId, useRef, useState } from 'react'
import { useLang } from '../../lib/i18n'

export type MascotMood = 'idle' | 'typing' | 'agree' | 'error' | 'speaking'
export type MascotTheme = 'acid' | 'pink' | 'violet' | 'paper' | 'ink'
export type MascotAccessory = 'glasses' | 'earrings' | 'scarf'
export type MascotAccessoryColor = 'pink' | 'acid' | 'violet' | 'paper' | 'ink'

type Expr = 'neutral' | 'happy' | 'surprised' | 'sleepy' | 'shy' | 'thinking'

const SKIN: Record<MascotTheme, [string, string, string, string, string]> = {
  acid: ['#FDFFB4', '#EEFF74', '#DDFF4A', '#C3E92F', '#9DBE1C'],
  pink: ['#FFD6EA', '#FF9AD5', '#FF5FA8', '#FF2D95', '#C4126E'],
  violet: ['#EFE9FF', '#B79BFF', '#8B6BFF', '#6547D6', '#4B32A8'],
  paper: ['#FFFFFF', '#F8F7F1', '#EDEBE2', '#D8D5C8', '#C6C3B5'],
  ink: ['#4A4A52', '#333338', '#24242A', '#17171B', '#0C0C0E'],
}
const FACE: Record<MascotTheme, string> = {
  acid: '#14150E',
  pink: '#14150E',
  violet: '#14150E',
  paper: '#14150E',
  ink: '#D8FF3F',
}
const ACC: Record<MascotTheme, [string, string, string]> = {
  acid: ['#565660', '#14150E', '#000000'],
  pink: ['#565660', '#14150E', '#000000'],
  violet: ['#565660', '#14150E', '#000000'],
  paper: ['#6A6A74', '#14150E', '#000000'],
  ink: ['#F6FFB0', '#D8FF3F', '#7E9412'],
}
const FRAME: Record<MascotTheme, [string, string, string]> = {
  acid: ['#6A6A74', '#14150E', '#000000'],
  pink: ['#6A6A74', '#14150E', '#000000'],
  violet: ['#6A6A74', '#14150E', '#000000'],
  paper: ['#6A6A74', '#14150E', '#000000'],
  ink: ['#FFFFFF', '#F5F4EF', '#BEBBAD'],
}
const ACC_COLOR: Record<MascotAccessoryColor, [string, string, string]> = {
  pink: ['#FFBBD9', '#FF5FA8', '#B01E5E'],
  acid: ['#E9FFA0', '#D8FF3F', '#8FA60F'],
  violet: ['#C9B8FF', '#8B6BFF', '#4B32A8'],
  paper: ['#FFFFFF', '#E7E5DA', '#9A978A'],
  ink: ['#565660', '#14150E', '#000000'],
}

const BODY = [
  { cx: 160, cy: 164, r: 96 },
  { cx: 116, cy: 114, r: 50 },
  { cx: 204, cy: 114, r: 50 },
  { cx: 92, cy: 172, r: 42 },
  { cx: 228, cy: 172, r: 42 },
  { cx: 160, cy: 216, r: 47 },
]

const EXPR: Record<MascotMood, Expr> = {
  idle: 'neutral',
  typing: 'thinking',
  agree: 'happy',
  error: 'surprised',
  speaking: 'neutral',
}
const BLUSH: Record<Expr, number> = { neutral: 0, happy: 0.22, surprised: 0, sleepy: 0.1, shy: 0.5, thinking: 0.12 }

const STYLES = `
.m96-bob{animation:m96-bob 4.6s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:50% 82%;will-change:transform}
@keyframes m96-bob{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-18px) rotate(1.7deg)}}
.m96-breathe{animation:m96-breathe 3.8s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:50% 64%}
@keyframes m96-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.03)}}
.m96-shadow{animation:m96-shadow 4.6s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:center}
@keyframes m96-shadow{0%,100%{transform:scaleX(1);opacity:.5}50%{transform:scaleX(.86);opacity:.28}}
.m96-look{animation:m96-look 9.5s ease-in-out infinite}
@keyframes m96-look{0%,14%{transform:translateX(0)}24%,34%{transform:translateX(-4px)}44%,58%{transform:translateX(0)}68%,78%{transform:translateX(4px)}88%,100%{transform:translateX(0)}}
.m96-eyes{animation:m96-blink 4.9s infinite;transform-box:fill-box;transform-origin:center}
@keyframes m96-blink{0%,93%,100%{transform:scaleY(1)}95.4%{transform:scaleY(.12)}}
.m96-talk{animation:m96-talk .32s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes m96-talk{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}
.m96-root{transition:transform .4s cubic-bezier(.2,.8,.2,1),filter .4s ease;transform-origin:50% 88%}
.m96-root.m96-pop{animation:m96-pop .52s cubic-bezier(.2,.8,.2,1)}
@keyframes m96-pop{0%{transform:scale(1)}28%{transform:scale(1.13) translateY(-12px) rotate(-2deg)}58%{transform:scale(.97) translateY(2px)}100%{transform:scale(1)}}
.m96-gaze{transition:transform .18s ease-out;will-change:transform}
.m96-gaze.is-live .m96-look{animation:none}
.m96-sp{fill:#D8FF3F;stroke:rgba(20,21,14,.3);stroke-width:.8;paint-order:stroke;animation:m96-twinkle 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.m96-sp2{animation-delay:.9s}.m96-sp3{animation-delay:1.8s}
@keyframes m96-twinkle{0%,100%{opacity:.12;transform:scale(.5)}50%{opacity:.95;transform:scale(1)}}
`

function ThinkingEye({ theme, big }: { theme: MascotTheme; big: boolean }) {
  const c = FACE[theme]
  const ink = theme === 'ink'
  const glint = (cx: number, cy: number, r: number) =>
    ink ? null : <circle cx={cx} cy={cy} r={r} fill="#FFFFFF" opacity={0.9} />
  if (big) {
    return ink ? (
      <>
        <ellipse cx="126" cy="151" rx="17" ry="20" fill={c} />
        <circle cx="127" cy="152" r="7.5" fill="#0A0A0C" />
      </>
    ) : (
      <>
        <ellipse cx="126" cy="151" rx="15" ry="18" fill={c} />
        {glint(122, 144, 4)}
      </>
    )
  }
  return ink ? (
    <>
      <ellipse cx="194" cy="157" rx="11" ry="14" fill={c} />
      <circle cx="194" cy="158" r="5" fill="#0A0A0C" />
    </>
  ) : (
    <>
      <ellipse cx="194" cy="157" rx="9" ry="12" fill={c} />
      {glint(191, 153, 2.6)}
    </>
  )
}

function Eyes({ expr, theme }: { expr: Expr; theme: MascotTheme }) {
  const c = FACE[theme]
  const ink = theme === 'ink'
  const glint = (cx: number, cy: number, r: number) =>
    ink ? null : <circle cx={cx} cy={cy} r={r} fill="#FFFFFF" opacity={0.9} />
  if (expr === 'happy') {
    return (
      <>
        <path d="M114 160 q12 -16 24 0" fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
        <path d="M182 160 q12 -16 24 0" fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
      </>
    )
  }
  if (expr === 'sleepy') {
    return (
      <>
        <path d="M114 156 h24" fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
        <path d="M182 156 h24" fill="none" stroke={c} strokeWidth={6} strokeLinecap="round" />
      </>
    )
  }
  if (expr === 'surprised') {
    return ink ? (
      <>
        <circle cx="126" cy="153" r="17" fill={c} />
        <circle cx="126" cy="154" r="6.5" fill="#0A0A0C" />
        <circle cx="194" cy="153" r="17" fill={c} />
        <circle cx="194" cy="154" r="6.5" fill="#0A0A0C" />
      </>
    ) : (
      <>
        <circle cx="126" cy="153" r="15" fill={c} />
        {glint(122, 147, 4)}
        <circle cx="194" cy="153" r="15" fill={c} />
        {glint(190, 147, 4)}
      </>
    )
  }
  if (expr === 'shy') {
    return ink ? (
      <>
        <ellipse cx="128" cy="158" rx="12" ry="15" fill={c} />
        <circle cx="128" cy="159" r="5.5" fill="#0A0A0C" />
        <ellipse cx="192" cy="158" rx="12" ry="15" fill={c} />
        <circle cx="192" cy="159" r="5.5" fill="#0A0A0C" />
      </>
    ) : (
      <>
        <ellipse cx="128" cy="158" rx="10" ry="13" fill={c} />
        {glint(125, 153, 3)}
        <ellipse cx="192" cy="158" rx="10" ry="13" fill={c} />
        {glint(189, 153, 3)}
      </>
    )
  }
  if (expr === 'thinking') {
    return (
      <>
        <ThinkingEye theme={theme} big />
        <ThinkingEye theme={theme} big={false} />
      </>
    )
  }
  return ink ? (
    <>
      <ellipse cx="126" cy="154" rx="15" ry="18" fill={c} />
      <circle cx="126" cy="155" r="7.5" fill="#0A0A0C" />
      <ellipse cx="194" cy="154" rx="15" ry="18" fill={c} />
      <circle cx="194" cy="155" r="7.5" fill="#0A0A0C" />
    </>
  ) : (
    <>
      <ellipse cx="126" cy="154" rx="12" ry="16" fill={c} />
      {glint(122, 148, 3.4)}
      <ellipse cx="194" cy="154" rx="12" ry="16" fill={c} />
      {glint(190, 148, 3.4)}
    </>
  )
}

function Mouth({ expr, theme, speaking }: { expr: Expr; theme: MascotTheme; speaking: boolean }) {
  const c = FACE[theme]
  if (speaking) return <ellipse className="m96-talk" cx="160" cy="189" rx="9" ry="10" fill={c} />
  if (expr === 'happy') return <path d="M143 184 q17 19 34 0" fill="none" stroke={c} strokeWidth={5.5} strokeLinecap="round" />
  if (expr === 'surprised') return <ellipse cx="160" cy="190" rx="7" ry="9" fill={c} />
  if (expr === 'sleepy') return <path d="M152 190 h16" fill="none" stroke={c} strokeWidth={5} strokeLinecap="round" />
  if (expr === 'shy') return <path d="M150 188 q10 8 20 0" fill="none" stroke={c} strokeWidth={4.5} strokeLinecap="round" />
  if (expr === 'thinking') return <ellipse cx="160" cy="189" rx="6" ry="7.5" fill={c} />
  return <path d="M147 187 q13 11 26 0" fill="none" stroke={c} strokeWidth={5} strokeLinecap="round" />
}

export default function Mascot({
  size = 96,
  mood = 'idle',
  className = '',
  theme = 'acid',
  accessories = [],
  accessoryColor = 'pink',
  interactive = false,
  sparkles = false,
}: {
  size?: number
  mood?: MascotMood
  className?: string
  theme?: MascotTheme
  accessories?: MascotAccessory[]
  /** Цвет аксессуаров (шарф, оправы, серьги) — независимо от цвета тела. */
  accessoryColor?: MascotAccessoryColor
  /** Следит за курсором, реагирует на наведение и нажатие (для большого маскота на странице) */
  interactive?: boolean
  /** Искры вокруг — для крупного маскота на странице */
  sparkles?: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const id = (n: string) => 'm96-' + uid + '-' + n
  const skin = SKIN[theme]
  const acc = ACC[theme]
  const frame = FRAME[theme]
  const sc = ACC_COLOR[accessoryColor]
  const ink = theme === 'ink'
  const speak = mood === 'speaking'
  const has = (a: MascotAccessory) => accessories.indexOf(a) !== -1
  const svgRef = useRef<SVGSVGElement>(null)
  const [gaze, setGaze] = useState({ x: 0, y: 0 })
  const [hover, setHover] = useState(false)
  const [pop, setPop] = useState(false)
  const live = interactive && (gaze.x !== 0 || gaze.y !== 0)
  // При наведении маскот улыбается (радуется), а не увеличивается.
  const expr = hover ? 'happy' : (EXPR[mood] ?? 'neutral')
  // Подпись для скринридеров на языке страницы (EN-страницы без кириллицы).
  const lang = useLang()

  useEffect(() => {
    if (!interactive || typeof window === 'undefined') return
    let raf = 0
    const reset = () => setGaze({ x: 0, y: 0 })
    const onMove = (e: PointerEvent) => {
      const el = svgRef.current
      if (!el) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return
        // Следит за курсором без ограничения по расстоянию — единое поведение
        // с виджетом на клиентских сайтах.
        const dx = e.clientX - (r.left + r.width / 2)
        const dy = e.clientY - (r.top + r.height / 2)
        const d = Math.hypot(dx, dy) || 1
        const k = Math.min(7, d / 16)
        setGaze({ x: (dx / d) * k, y: (dy / d) * (k * 0.8) })
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointercancel', reset, { passive: true })
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
      cancelAnimationFrame(raf)
    }
  }, [interactive])

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 320 320"
      className={'m96-root ' + (pop ? 'm96-pop ' : '') + className}
      role="img"
      aria-label={lang === 'en' ? 'ST96 AI agent' : 'AI-агент ST96'}
      onPointerEnter={() => interactive && setHover(true)}
      onPointerLeave={() => {
        if (!interactive) return
        setHover(false)
      }}
      onPointerDown={() => {
        if (!interactive) return
        setPop(true)
        window.setTimeout(() => setPop(false), 520)
      }}
    >
      <style>{STYLES}</style>
      <defs>
        <radialGradient id={id('skin')} gradientUnits="userSpaceOnUse" cx="120" cy="96" r="230">
          <stop offset="0%" stopColor={skin[0]} />
          <stop offset="22%" stopColor={skin[1]} />
          <stop offset="52%" stopColor={skin[2]} />
          <stop offset="78%" stopColor={skin[3]} />
          <stop offset="100%" stopColor={skin[4]} />
        </radialGradient>
        <radialGradient id={id('shade')} gradientUnits="userSpaceOnUse" cx="170" cy="250" r="170">
          <stop offset="0%" stopColor="#5B730E" stopOpacity="0" />
          <stop offset="60%" stopColor="#5B730E" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#48590A" stopOpacity="0.34" />
        </radialGradient>
        <radialGradient id={id('gloss')}>
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.55} />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity={0.18} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id('gloss2')}>
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.8} />
          <stop offset="60%" stopColor="#FFFFFF" stopOpacity={0.3} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id('low')}>
          <stop offset="0%" stopColor="#6F8A14" stopOpacity={0.3} />
          <stop offset="70%" stopColor="#6F8A14" stopOpacity={0.08} />
          <stop offset="100%" stopColor="#6F8A14" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id('low2')}>
          <stop offset="0%" stopColor="#DFFF5E" stopOpacity={0.45} />
          <stop offset="65%" stopColor="#DFFF5E" stopOpacity={0.12} />
          <stop offset="100%" stopColor="#DFFF5E" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id('shadowG')}>
          <stop offset="0%" stopColor="#000000" stopOpacity={0.5} />
          <stop offset="55%" stopColor="#000000" stopOpacity={0.22} />
          <stop offset="100%" stopColor="#000000" stopOpacity={0} />
        </radialGradient>
        <filter id={id('soft6')} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation={6} />
        </filter>
        <filter id={id('accDrop')} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx={0} dy={2.5} stdDeviation={2.2} floodColor="#000000" floodOpacity={0.42} />
        </filter>
        <clipPath id={id('bodyClip')}>
          {BODY.map((c, i) => (
            <circle key={i} cx={c.cx} cy={c.cy} r={c.r} />
          ))}
        </clipPath>
        <linearGradient id={id('ag')} x1="0.12" y1="0" x2="0.88" y2="1">
          <stop offset="0" stopColor={acc[0]} />
          <stop offset="0.52" stopColor={acc[1]} />
          <stop offset="1" stopColor={acc[2]} />
        </linearGradient>
        <radialGradient id={id('agr')} cx="0.3" cy="0.22" r="0.92">
          <stop offset="0" stopColor={acc[0]} />
          <stop offset="0.55" stopColor={acc[1]} />
          <stop offset="1" stopColor={acc[2]} />
        </radialGradient>
        <linearGradient id={id('fg')} x1="0.12" y1="0" x2="0.88" y2="1">
          <stop offset="0" stopColor={frame[0]} />
          <stop offset="0.5" stopColor={frame[1]} />
          <stop offset="1" stopColor={frame[2]} />
        </linearGradient>
        <linearGradient id={id('scf')} x1="0.12" y1="0" x2="0.88" y2="1">
          <stop offset="0" stopColor={sc[0]} />
          <stop offset="0.5" stopColor={sc[1]} />
          <stop offset="1" stopColor={sc[2]} />
        </linearGradient>
        <radialGradient id={id('scfr')} cx="0.3" cy="0.22" r="0.92">
          <stop offset="0" stopColor={sc[0]} />
          <stop offset="0.55" stopColor={sc[1]} />
          <stop offset="1" stopColor={sc[2]} />
        </radialGradient>
      </defs>

      <ellipse className="m96-shadow" cx="160" cy="268" rx="104" ry="19" fill={'url(#' + id('shadowG') + ')'} />

      {sparkles && (
        <g className="m96-sparkles">
          <g transform="translate(287 100) scale(1.55)">
            <path className="m96-sp" d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z" />
          </g>
          <g transform="translate(33 152) scale(1.3)">
            <path className="m96-sp m96-sp2" d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z" />
          </g>
          <g transform="translate(277 214) scale(1.15)">
            <path className="m96-sp m96-sp3" d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z" />
          </g>
        </g>
      )}

      <g className="m96-bob">
        <g className="m96-breathe">
          <g fill={'url(#' + id('skin') + ')'}>
            {BODY.map((c, i) => (
              <circle key={i} cx={c.cx} cy={c.cy} r={c.r} />
            ))}
          </g>
          <g clipPath={'url(#' + id('bodyClip') + ')'}>
            {!ink && (
              <>
                <rect x="40" y="40" width="240" height="240" fill={'url(#' + id('shade') + ')'} />
                <ellipse cx="122" cy="106" rx="82" ry="58" fill={'url(#' + id('gloss') + ')'} />
                <ellipse cx="102" cy="98" rx="34" ry="23" fill={'url(#' + id('gloss2') + ')'} />
                <ellipse cx="160" cy="232" rx="128" ry="40" fill={'url(#' + id('low') + ')'} />
                <ellipse cx="160" cy="252" rx="96" ry="18" fill={'url(#' + id('low2') + ')'} />
              </>
            )}
          </g>

          {has('earrings') && (
            <g fill="none" stroke={sc[1]} strokeWidth={5} filter={'url(#' + id('accDrop') + ')'}>
              <circle cx="62" cy="170" r="8" />
              <circle cx="258" cy="170" r="8" />
              <path d="M56 166 a8 8 0 0 1 6 -4" stroke="#FFFFFF" strokeWidth={2} opacity={0.45} />
              <path d="M252 166 a8 8 0 0 1 6 -4" stroke="#FFFFFF" strokeWidth={2} opacity={0.45} />
            </g>
          )}

          {has('scarf') && (
            <g filter={'url(#' + id('accDrop') + ')'}>
              <path d="M60 214 Q160 250 260 214" stroke="#000000" strokeWidth={18} opacity={0.22} filter={'url(#' + id('soft6') + ')'} fill="none" />
              <path d="M58 184 Q160 218 262 184 L262 218 Q160 252 58 218 Z" fill={'url(#' + id('scf') + ')'} />
              <path d="M62 190 Q160 224 258 190" stroke={sc[0]} opacity={0.55} strokeWidth={4} fill="none" />
              <path d="M60 214 Q160 248 260 214" stroke={sc[2]} opacity={0.3} strokeWidth={4} fill="none" />
              <path d="M96 194 Q100 210 98 216 M126 201 Q130 217 128 223 M194 201 Q190 217 192 223 M224 194 Q220 210 222 216" stroke={sc[1]} opacity={0.35} strokeWidth={3} fill="none" />
              <rect x="140" y="198" width="44" height="40" rx="16" fill={'url(#' + id('scfr') + ')'} />
              <path d="M146 206 Q162 200 178 206" stroke={sc[0]} opacity={0.5} strokeWidth={4} fill="none" />
              <path d="M146 226 Q162 232 178 226" stroke={sc[2]} opacity={0.28} strokeWidth={4} fill="none" />
              <path d="M144 232 Q134 256 142 270 L166 270 Q160 252 164 234 Z" fill={'url(#' + id('scf') + ')'} />
              <path d="M168 234 Q176 258 172 274 L196 274 Q200 256 190 234 Z" fill={'url(#' + id('scf') + ')'} />
              <path d="M156 240 Q152 256 156 266" stroke={sc[2]} opacity={0.25} strokeWidth={3} fill="none" />
              <path d="M182 240 Q186 256 182 270" stroke={sc[2]} opacity={0.22} strokeWidth={3} fill="none" />
              <path d="M149 240 Q145 256 149 266" stroke={sc[0]} opacity={0.45} strokeWidth={3} fill="none" />
              <path d="M143 270 l-1 9 M150 270 v9 M157 270 l1 9 M164 270 l2 9" stroke={'url(#' + id('scf') + ')'} strokeWidth={4} strokeLinecap="round" />
              <path d="M173 274 l-1 9 M180 274 v9 M187 274 l1 9 M194 274 l2 9" stroke={'url(#' + id('scf') + ')'} strokeWidth={4} strokeLinecap="round" />
            </g>
          )}

          {expr === 'thinking' ? (
            <>
              <g className={'m96-gaze' + (live ? ' is-live' : '')} style={{ transform: 'translate(' + gaze.x.toFixed(2) + 'px,' + gaze.y.toFixed(2) + 'px)' }}>
                <g className="m96-look">
                  <g className="m96-eyes">
                    <ThinkingEye theme={theme} big />
                  </g>
                </g>
              </g>
              <g className="m96-eyes">
                <ThinkingEye theme={theme} big={false} />
              </g>
            </>
          ) : (
            <g className={'m96-gaze' + (live ? ' is-live' : '')} style={{ transform: 'translate(' + gaze.x.toFixed(2) + 'px,' + gaze.y.toFixed(2) + 'px)' }}>
              <g className="m96-look">
                <g className="m96-eyes">
                  <Eyes expr={expr} theme={theme} />
                </g>
              </g>
            </g>
          )}
          <Mouth expr={expr} theme={theme} speaking={speak} />

          {has('glasses') && (
            <g fill="none" stroke={sc[1]} strokeWidth={5} filter={'url(#' + id('accDrop') + ')'}>
              <rect x="104" y="132" width="44" height="44" rx="16" />
              <rect x="172" y="132" width="44" height="44" rx="16" />
              <path d="M148 152 q12 -6 24 0" />
              <path d="M104 152 q-18 2 -26 12" />
              <path d="M216 152 q18 2 26 12" />
            </g>
          )}

          <g opacity={BLUSH[expr]}>
            <ellipse cx="100" cy="184" rx="14" ry="8" fill="#FF8A5C" />
            <ellipse cx="220" cy="184" rx="14" ry="8" fill="#FF8A5C" />
          </g>
        </g>
      </g>
    </svg>
  )
}
