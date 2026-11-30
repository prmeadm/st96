import { services } from './services.js'

/**
 * Компактный блок знаний для Sale AI-агента (промпт системного сообщения).
 * Строится из реального каталога услуг ST96, чтобы агент не выдумывал услуги и цены.
 */
export function buildSaleKnowledge(): string {
  const lines: string[] = []
  for (const s of services) {
    const name = s.navLabel || s.title.join(' ')
    lines.push('• ' + name + ' — ' + s.tagline)
    if (s.offers?.length) lines.push('  Направления: ' + s.offers.map((o) => o.title).join('; '))
    const plans = s.pricing?.plans
    if (plans?.length) {
      lines.push('  Тарифы (BYN/мес): ' + plans.map((p) => p.name + ' — ' + p.price).join('; '))
      if (s.pricing?.enterprise) lines.push('  Интерпрайс — по запросу')
      const t = s.pricing?.topups
      if (t) lines.push('  Докупка кредитов: ' + t.bundles.map((b) => b.credits + ' кр. — ' + b.price + ' BYN').join(', '))
    }
  }
  return lines.join('\n')
}
