import type { ReactNode } from 'react'
import clsx from 'clsx'

type Props = {
  items: ReactNode[]
  className?: string
  speedClass?: string
  reverse?: boolean
}

export default function Marquee({ items, className, speedClass = 'animate-marquee', reverse }: Props) {
  return (
    <div className={clsx('relative overflow-hidden', className)}>
      <div
        className={clsx('flex w-max items-center gap-10 whitespace-nowrap', speedClass)}
        style={reverse ? { animationDirection: 'reverse' } : undefined}
      >
        {[...items, ...items].map((item, i) => (
          <div key={i} className="flex items-center gap-10">
            {item}
          </div>
        ))}
      </div>
      {/* Растворение краёв градиентом, а не mask-image: маска на контейнере
          выключает композитинг для бегущей строки и перерисовывала её каждый кадр. */}
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-ink to-transparent" />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-[6%] bg-gradient-to-l from-ink to-transparent" />
    </div>
  )
}
