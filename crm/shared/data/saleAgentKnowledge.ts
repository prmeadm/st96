import { services } from './services.js'

/** Тарифы Sale AI-агента — docs/SALE-AGENT-SPEC.md §9 (согласованы владельцем). */
export const SALE_AGENT_PLANS: { name: string; price: number; note?: string }[] = [
  { name: 'Старт', price: 0, note: '14 дней бесплатно' },
  { name: 'Базовый', price: 149 },
  { name: 'Профессиональный', price: 449 },
  { name: 'Бизнес', price: 1490 },
]

export const SALE_AGENT_EXTRA = 'Интерпрайс — по запросу; докупка ~12 BYN за 1000 сообщений; стартовый сбор 0'

/**
 * Компактный блок знаний для Sale AI-агента (промпт системного сообщения).
 * Строится из реального каталога услуг ST96 + тарифов самого агента, чтобы агент
 * не выдумывал услуги/цены и не путал тарифы агента с тарифами поддержки.
 */
export function buildSaleKnowledge(): string {
  const lines: string[] = []

  lines.push('ПРОДУКТ — Sale AI-agent: AI-агент, который продаёт товары/услуги клиента прямо на его сайте.')
  lines.push(
    '  Тарифы Sale AI-agent (BYN/мес): ' +
      SALE_AGENT_PLANS.map((p) => p.name + ' — ' + p.price + (p.note ? ' (' + p.note + ')' : '')).join('; '),
  )
  lines.push('  ' + SALE_AGENT_EXTRA + '.')

  lines.push('УСЛУГИ СТУДИИ ST96:')
  for (const s of services) {
    const name = s.navLabel || s.title.join(' ')
    lines.push('• ' + name + ' — ' + s.tagline)
    if (s.offers?.length) lines.push('  Направления: ' + s.offers.map((o) => o.title).join('; '))
    const plans = s.pricing?.plans
    if (plans?.length) {
      lines.push('  Тарифы поддержки сайтов (BYN/мес): ' + plans.map((p) => p.name + ' — ' + p.price).join('; '))
      if (s.pricing?.enterprise) lines.push('  Интерпрайс поддержки — по запросу')
      const t = s.pricing?.topups
      if (t) lines.push('  Докупка кредитов поддержки: ' + t.bundles.map((b) => b.credits + ' кр. — ' + b.price + ' BYN').join(', '))
    }
  }
  return lines.join('\n')
}
