import { services } from './services.js'

/** Тарифы Sale AI-агента — docs/SALE-AGENT-SPEC.md §9 (согласованы владельцем). */
export const SALE_AGENT_PLANS: { name: string; price: number; note?: string }[] = [
  { name: 'Старт', price: 100, note: '333 кредита/мес' },
  { name: 'Базовый', price: 245, note: '817 кредитов/мес' },
  { name: 'Профессиональный', price: 480, note: '1 600 кредитов/мес' },
  { name: 'Бизнес', price: 780, note: '2 600 кредитов/мес' },
]

export const SALE_AGENT_EXTRA =
  '1 сообщение = 1 кредит; интерпрайс — по запросу; докупка 0,30 BYN за кредит; на второй сайт — Профессиональный −25%, Бизнес −35%; годовая оплата — −20%'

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
    // Тарифы самого агента уже перечислены выше — не выдаём их за тарифы поддержки.
    if (plans?.length && s.slug !== 'sale-ai-agent') {
      lines.push('  Тарифы поддержки сайтов (BYN/мес): ' + plans.map((p) => p.name + ' — ' + p.price).join('; '))
      if (s.pricing?.enterprise) lines.push('  Интерпрайс поддержки — по запросу')
      const t = s.pricing?.topups
      if (t) {
        const label = t.unit === 'messages' ? 'сообщ.' : 'кр.'
        const kind = t.unit === 'messages' ? 'Докупка сообщений' : 'Докупка кредитов поддержки'
        lines.push('  ' + kind + ': ' + t.bundles.map((b) => b.amount + ' ' + label + ' — ' + b.price + ' BYN').join(', '))
      }
    }
  }

  lines.push('ОПЛАТА И ДОКУМЕНТЫ:')
  lines.push('  Счёт формируется в личном кабинете, раздел «Документы»; оплата — по реквизитам из счёта.')
  lines.push('  После оплаты менеджер подтверждает платёж и активирует пакет — обычно в тот же рабочий день.')
  lines.push('  Закрывающие документы: акт оказанных услуг появляется в кабинете после оплаты; электронный чек — по мере подключения платёжного провайдера.')
  lines.push('  Исполнитель: ООО «КИНГСГАРДЕН», УНП 193999293; полные реквизиты — в счёте и в оферте /offer.')
  lines.push('  Продление пакета и автопродление включаются/отключаются в кабинете, раздел «Проекты».')
  lines.push('  Вопросы по оплате и закрывающим: hi@st96.by, телефон +375 (29) 954-51-51.')
  return lines.join('\n')
}
