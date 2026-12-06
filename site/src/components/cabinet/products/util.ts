// Мелкие утилиты экранов «Продукты»: даты, статусы, копирование в буфер.

import type { ProductStatus } from '../../../../../crm/shared/saleAgent'
import type { ProductT } from './i18n'
import type { Lang } from './types'

export const localeOf = (lang: Lang): string => (lang === 'en' ? 'en-GB' : 'ru-RU')

export function fmtDate(s: string | null | undefined, lang: Lang): string {
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(localeOf(lang), { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtDateTime(s: string | null | undefined, lang: Lang): string {
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(localeOf(lang), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function fmtNum(n: number, lang: Lang): string {
  return n.toLocaleString(localeOf(lang))
}

export function statusLabel(t: ProductT, status: ProductStatus): string {
  if (status === 'active') return t.statusActive
  if (status === 'paused') return t.statusPaused
  if (status === 'expired') return t.statusExpired
  return t.statusDraft
}

export function statusHint(t: ProductT, status: ProductStatus): string {
  if (status === 'paused') return t.statusHintPaused
  if (status === 'expired') return t.statusHintExpired
  if (status === 'draft') return t.statusHintDraft
  return ''
}

export function statusTone(status: ProductStatus): string {
  if (status === 'active') return 'border-acid/60 bg-acid/10 text-acid'
  if (status === 'paused') return 'border-[#ff8a3d]/60 bg-[#ff8a3d]/10 text-[#ff8a3d]'
  if (status === 'expired') return 'border-ink-line bg-ink text-paper-dim'
  return 'border-ink-line bg-ink-soft text-paper-dim'
}

/** Название пакета: английское из БД, иначе русское. */
export function packageLabel(
  t: ProductT,
  p: { package_title: string | null; package_title_en: string | null },
  lang: Lang,
): string {
  if (lang === 'en') return p.package_title_en || p.package_title || t.packageEmpty
  return p.package_title || p.package_title_en || t.packageEmpty
}

export function leadStatusLabel(t: ProductT, status: string): string {
  const map: Record<string, string> = {
    new: t.leadStatusNew,
    qualified: t.leadStatusQualified,
    sent: t.leadStatusSent,
    won: t.leadStatusWon,
    lost: t.leadStatusLost,
  }
  return map[status] || status
}

/** Копирование в буфер: Clipboard API, при отказе — textarea + execCommand (http/старые браузеры). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* ниже резервный способ */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}
