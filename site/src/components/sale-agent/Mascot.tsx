import { useEffect, useId, useRef, useState } from 'react'

const UNIT = 4
const PATTERNS: Record<string, string[]> = {
  bars: ['##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##'],
  flat: ['.......', '.......', '#######', '#######', '#######', '.......', '.......'],
  check: ['.......', '.......', '......#', '.#...#.', '..#.#..', '...#...', '.......'],
  slant: ['......#', '.....#.', '....#..', '...#...', '..#....', '.#.....', '#......'],
  wink: ['##.....', '##.....', '##.....', '##..###', '##.....', '##.....', '##.....'],
  caret: ['.......', '.......', '..#..#.', '.#.##.#', '.......', '.......', '.......'],
  blink: ['.......', '.......', '.......', '.#####.', '.......', '.......', '.......'],
  x: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
}
const ORDER = ['bars', 'check', 'bars', 'slant', 'caret', 'bars', 'wink', 'x', 'bars', 'flat']

export type MascotMood = 'idle' | 'typing' | 'agree' | 'error' | 'speaking'

const STYLES = `
.st96-sa-mascot{animation:st96sa-bob 3.2s ease-in-out infinite;transform-origin:50% 72%}
@keyframes st96sa-bob{0%,100%{transform:translateY(0) rotate(-1.1deg)}50%{transform:translateY(-9px) rotate(1.3deg)}}
.st96-sa-mouth rect{animation:st96sa-eq .55s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:bottom}
.st96-sa-mouth rect:nth-child(2){animation-delay:.1s}.st96-sa-mouth rect:nth-child(3){animation-delay:.2s}.st96-sa-mouth rect:nth-child(4){animation-delay:.3s}.st96-sa-mouth rect:nth-child(5){animation-delay:.4s}
@keyframes st96sa-eq{from{transform:scaleY(.32)}to{transform:scaleY(1)}}
.st96-sa-mascot.speaking .st96-sa-mouth rect{animation-duration:.24s}
.st96-sa-mascot.speaking{animation-duration:2.1s}
.st96-sa-ticker{opacity:0;transition:opacity .35s}
.st96-sa-ticker.on{opacity:1}
.st96-sa-run{animation:st96sa-run 2.6s linear infinite}
@keyframes st96sa-run{from{transform:translateX(0)}to{transform:translateX(-60px)}}
.st96-sa-scan{animation:st96sa-scan 2.4s linear infinite;opacity:.16}
@keyframes st96sa-scan{from{transform:translateY(0)}to{transform:translateY(92px)}}
@media (prefers-reduced-motion:reduce){.st96-sa-mascot,.st96-sa-mouth rect,.st96-sa-run,.st96-sa-scan{animation:none!important}}
`

function Eye({ pattern }: { pattern: string[] }) {
  return (
    <>
      {pattern.map((row, r) =>
        row.split('').map((c, col) =>
          c === '#' ? <rect key={r + '-' + col} x={col * UNIT} y={r * UNIT} width={UNIT} height={UNIT} /> : null,
        ),
      )}
    </>
  )
}

export default function Mascot({ size = 96, mood = 'idle', className = '' }: { size?: number; mood?: MascotMood; className?: string }) {
  const clipId = 'st96sa-face-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [pat, setPat] = useState('bars')
  const [ticker, setTicker] = useState(false)
  const tickerTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (mood !== 'idle') {
      setPat(mood === 'typing' ? 'slant' : mood === 'agree' ? 'check' : mood === 'speaking' ? 'bars' : 'x')
      return
    }
    if (typeof window === 'undefined') return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    let i = 0
    const cycle = setInterval(() => {
      i = (i + 1) % ORDER.length
      setPat(ORDER[i])
    }, 1900)
    const blink = setInterval(() => {
      setPat('blink')
      setTimeout(() => setPat(ORDER[i]), 130)
    }, 4600)
    tickerTimer.current = setInterval(() => {
      setTicker(true)
      setTimeout(() => setTicker(false), 2800)
    }, 9000)
    return () => {
      clearInterval(cycle)
      clearInterval(blink)
      if (tickerTimer.current) clearInterval(tickerTimer.current)
    }
  }, [mood])

  const p = PATTERNS[pat] ?? PATTERNS.bars
  return (
    <svg width={size} height={size} viewBox="0 0 240 240" className={className} role="img" aria-label="AI-агент ST96">
      <style>{STYLES}</style>
      <defs>
        <clipPath id={clipId}>
          <rect x="58" y="70" width="124" height="92" rx="18" />
        </clipPath>
      </defs>
      <g className={'st96-sa-mascot' + (mood === 'speaking' ? ' speaking' : '')}>
        <path d="M78 172 q-2 27 -23 35 q-6 3 -8 -3 q-3 -22 13 -35 Z" fill="#D8FF3F" stroke="#232328" strokeWidth="5" />
        <rect x="30" y="30" width="180" height="150" rx="52" fill="#D8FF3F" stroke="#232328" strokeWidth="6" />
        <ellipse cx="92" cy="52" rx="34" ry="9" fill="#ffffff" opacity=".2" />
        <rect x="56" y="68" width="128" height="96" rx="20" fill="#0E0F0C" stroke="#232328" strokeWidth="4" />
        <g clipPath={'url(#' + clipId + ')'}>
          <rect className="st96-sa-scan" x="58" y="70" width="124" height="2" fill="#D8FF3F" />
          <g className={'st96-sa-ticker' + (ticker ? ' on' : '')}>
            <g className="st96-sa-run" fill="#FF2D95">
              {Array.from({ length: 44 }, (_, n) => (
                <rect key={n} x={52 + n * 6} y={122} width="2" height="4" />
              ))}
            </g>
          </g>
        </g>
        <g transform="translate(84,88)" shapeRendering="crispEdges" fill="#FF2D95">
          <Eye pattern={p} />
        </g>
        <g transform="translate(128,88)" shapeRendering="crispEdges" fill="#FF2D95">
          <Eye pattern={p} />
        </g>
        <g className="st96-sa-mouth" transform="translate(97,132)" fill="#FF2D95" shapeRendering="crispEdges">
          <rect x="0" y="0" width="6" height="16" />
          <rect x="10" y="0" width="6" height="16" />
          <rect x="20" y="0" width="6" height="16" />
          <rect x="30" y="0" width="6" height="16" />
          <rect x="40" y="0" width="6" height="16" />
        </g>
      </g>
    </svg>
  )
}
