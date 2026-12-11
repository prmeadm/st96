export type Lang = 'ru' | 'en'

/** Личный кабинет: публичные ссылки бота всегда ведут на боевой домен (как st96.by в воронках). */
export const CABINET_URL = 'https://st96.by/cabinet'

/** Дата окончания периода «до 31.12» — из ISO-строки, без часовых поясов. */
export const shortDate = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`

export const T = {
  ru: {
    welcome: 'Здравствуйте! Это студия ST96. Напишите, что вас интересует: передадим администратору, он ответит здесь.',
    agreed: 'Спасибо! Если захотите отписаться, отправьте /stop.',
    declined: 'Хорошо, без рассылок. Администратор всё равно ответит на ваши сообщения.',
    stopped: 'Вы отписались от рассылок. Вернуть подписку можно командой /start.',
    ack: 'Спасибо! Передали администратору, он ответит здесь в ближайшее время.',
    staleButton: 'Эта кнопка больше не работает. Отправьте /start, чтобы начать заново.',
    humanOn: 'С вами уже общается администратор: напишите ему здесь, в чате.',
    supportAck: 'Принял! ИИ-агент взял задачу в работу — результат придёт сюда в течение нескольких минут.',
    balanceHeader: '💳 Ваши кредиты:',
    balancePackage: (title: string, left: number, limit: number, until: string) => `Пакет «${title}»: осталось ${left} из ${limit} (до ${until}).`,
    balanceTopup: (left: number) => `Докуплено: ${left}.`,
    balanceUsage: (messages: number, credits: number) => `Расход сегодня: ${messages} сообщений / ${credits} кредитов.`,
    balanceCabinet: `Кабинет: ${CABINET_URL}`,
    balanceNone: `Активных пакетов нет. Купить: ${CABINET_URL}`,
    balanceLinkHint: `Личный кабинет: ${CABINET_URL}`,
  },
  en: {
    welcome: "Hello! This is the ST96 studio. Tell us what you're interested in: we'll pass it to the administrator, who will reply here.",
    agreed: 'Thank you! To unsubscribe at any time, send /stop.',
    declined: 'Okay, no mailings. The administrator will still reply to your messages.',
    stopped: 'You have unsubscribed from mailings. Send /start to subscribe again.',
    ack: "Thank you! We've passed this to the administrator, who will reply here soon.",
    staleButton: 'This button no longer works. Send /start to begin again.',
    humanOn: 'An administrator is already talking to you: just write here in the chat.',
    supportAck: 'Got it! The AI agent is on it — the result will arrive here in a few minutes.',
    balanceHeader: '💳 Your credits:',
    balancePackage: (title: string, left: number, limit: number, until: string) => `Package “${title}”: ${left} of ${limit} left (until ${until}).`,
    balanceTopup: (left: number) => `Top-ups: ${left}.`,
    balanceUsage: (messages: number, credits: number) => `Spent today: ${messages} messages / ${credits} credits.`,
    balanceCabinet: `Portal: ${CABINET_URL}`,
    balanceNone: `No active packages. Buy: ${CABINET_URL}`,
    balanceLinkHint: `Client portal: ${CABINET_URL}`,
  },
} as const
