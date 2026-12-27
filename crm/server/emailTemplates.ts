// Шаблоны писем ST96: единый каталог для админки, воркера почты и синхронизации Supabase Auth.
// Правки админа хранятся в crm.email_templates (переопределение); если строки нет — берётся дефолт отсюда.

export type EmailGroup = 'orders' | 'auth' | 'staff'

export type EmailTemplateDef = {
  key: string
  group: EmailGroup
  title: string
  hint: string
  variables: string[]
  subject: string
  html: string
  /** Поля Management API для auth-писем. */
  mgmt?: { subject: string; content: string }
}

const INK = '#09090b'
const PAPER = '#f5f4ef'
const LINE = '#e4e2da'
const MUTE = '#6b6b73'
const ACID = '#d8ff3f'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const p = (t: string) => '<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:' + INK + ';">' + t + '</p>'
const codeBox = (t: string) =>
  '<div style="margin:0 0 16px;display:inline-block;padding:14px 22px;border-radius:12px;background:' + ACID + ';font-size:28px;letter-spacing:0.24em;font-weight:700;color:' + INK + ';">' + t + '</div>'

const button = (href: string, label: string) =>
  '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;"><tr><td style="border-radius:999px;background:' + ACID + ';">' +
  '<a href="' + href + '" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:' + INK + ';text-decoration:none;border-radius:999px;">' + label + '</a>' +
  '</td></tr></table>'

/** Каркас письма в стиле ST96: светлый фон, белая карточка, acid-кнопка, тёмный текст. */
export const st96Email = (o: { heading: string; content: string; preheader?: string; buttonHref?: string; buttonLabel?: string }) =>
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ST96</title></head>' +
  '<body style="margin:0;padding:0;background:' + PAPER + ';font-family:Arial,Helvetica,sans-serif;color:' + INK + ';">' +
  (o.preheader ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + esc(o.preheader) + '</div>' : '') +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + PAPER + ';padding:32px 12px;"><tr><td align="center">' +
  '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ' + LINE + ';border-radius:16px;overflow:hidden;">' +
  '<tr><td style="height:4px;background:' + ACID + ';font-size:0;line-height:0;">&nbsp;</td></tr>' +
  '<tr><td style="padding:24px 32px 6px;"><div style="font-size:17px;font-weight:800;letter-spacing:0.12em;color:' + INK + ';">ST96</div></td></tr>' +
  '<tr><td style="padding:10px 32px 0;"><h1 style="margin:0 0 14px;font-size:24px;line-height:1.28;color:' + INK + ';">' + esc(o.heading) + '</h1>' + o.content + '</td></tr>' +
  (o.buttonHref && o.buttonLabel ? '<tr><td style="padding:2px 32px 6px;">' + button(o.buttonHref, o.buttonLabel) + '</td></tr>' : '') +
  '<tr><td style="padding:22px 32px 26px;border-top:1px solid ' + LINE + ';">' +
  '<p style="margin:0 0 6px;font-size:12px;color:' + MUTE + ';">ST96 — креативная студия полного цикла</p>' +
  '<p style="margin:0;font-size:12px;color:' + MUTE + ';"><a href="https://st96.by" style="color:' + MUTE + ';">st96.by</a> · <a href="https://st96.by/privacy" style="color:' + MUTE + ';">политика конфиденциальности</a></p>' +
  '</td></tr></table></td></tr></table></body></html>'

const outbox = (key: string, title: string, hint: string, variables: string[], subject: string, heading: string, paragraphs: string[], cta?: string): EmailTemplateDef => ({
  key, group: 'orders', title, hint, variables, subject,
  html: st96Email({ heading, content: paragraphs.map(p).join(''), preheader: paragraphs[0], buttonHref: cta ? '{{cabinet_url}}' : undefined, buttonLabel: cta }),
})

const staff = (key: string, title: string, hint: string, variables: string[], subject: string, heading: string, paragraphs: string[], buttonLabel: string, buttonHref: string = '{{admin_url}}'): EmailTemplateDef => ({
  key, group: 'staff', title, hint, variables, subject,
  html: st96Email({ heading, content: paragraphs.map(p).join(''), preheader: paragraphs[0], buttonHref, buttonLabel }),
})

const auth = (key: string, title: string, hint: string, subject: string, heading: string, paragraphs: string[], buttonHref?: string, buttonLabel?: string, extraVars: string[] = []): EmailTemplateDef => ({
  key, group: 'auth', title, hint,
  variables: [...(buttonHref ? ['.ConfirmationURL'] : []), ...extraVars],
  subject,
  html: st96Email({ heading, content: paragraphs.map(p).join(''), preheader: paragraphs[0], buttonHref, buttonLabel }),
  mgmt: { subject: 'mailer_subjects_' + key, content: 'mailer_templates_' + key + '_content' },
})

export const EMAIL_TEMPLATES: EmailTemplateDef[] = [
  // ── Заявки, счета и документы (очередь crm.email_outbox) ──
  outbox('order_created', 'Заявка создана', 'Клиенту после оформления заявки в кабинете.', ['order_number', 'amount', 'currency', 'cabinet_url', 'items_html'],
    'Заявка {{order_number}} создана — ST96', 'Заявка создана',
    ['Заявка {{order_number}} на сумму {{amount}} {{currency}} создана.', '{{items_html}}', 'Счёт и документы появятся в личном кабинете, в разделе «Документы».'], 'Открыть кабинет'),
  outbox('invoice_ready', 'Счёт готов', 'Клиенту, когда счёт по заявке сформирован.', ['order_number', 'amount', 'currency', 'cabinet_url'],
    'Счёт по заявке {{order_number}} готов — ST96', 'Счёт готов',
    ['Счёт по заявке {{order_number}} на сумму {{amount}} {{currency}} готов.', 'Откройте личный кабинет → «Документы», чтобы скачать счёт.'], 'Открыть кабинет'),
  outbox('paid', 'Оплата подтверждена', 'Клиенту после подтверждения оплаты.', ['order_number', 'amount', 'currency', 'cabinet_url'],
    'Оплата по заявке {{order_number}} подтверждена — ST96', 'Оплата подтверждена',
    ['Оплата по заявке {{order_number}} на сумму {{amount}} {{currency}} подтверждена, пакет активирован.', 'Задачи и документы доступны в личном кабинете.'], 'Открыть кабинет'),
  outbox('docs_ready', 'Документы готовы', 'Клиенту, когда готовы акт и закрывающие документы.', ['order_number', 'cabinet_url'],
    'Документы по заявке {{order_number}} готовы — ST96', 'Документы готовы',
    ['Акт и закрывающие документы по заявке {{order_number}} готовы.', 'Скачать их можно в личном кабинете → «Документы».'], 'Открыть кабинет'),
  outbox('agent_lead', 'Заявка с AI-агента', 'Клиенту, когда посетитель его сайта оставил заявку в виджете Sale AI-агента.', ['agent_name', 'site_url', 'lead_name', 'contact', 'context', 'page'],
    'Новая заявка с сайта — {{agent_name}}', 'Новая заявка с сайта',
    ['Посетитель сайта {{site_url}} оставил заявку через AI-агента.', 'Имя: {{lead_name}}', 'Контакт: {{contact}}', 'Контекст диалога: {{context}}', 'Страница: {{page}}']),
  outbox('agent_summary', 'Сводка работы AI-агента', 'Клиенту — периодическая сводка работы его Sale AI-агента.', ['agent_name', 'site_url', 'summary_text'],
    'Сводка работы AI-агента — {{agent_name}}', 'Сводка работы AI-агента',
    ['Сводка работы агента «{{agent_name}}» на сайте {{site_url}}:', '{{summary_text}}']),
  outbox('renewal_soon', 'Пакет продлится', 'Клиенту за 7 дней до автопродления.', ['amount', 'currency', 'cabinet_url'],
    'Пакет продлится автоматически — ST96', 'Пакет продлится автоматически',
    ['Пакет на сумму {{amount}} {{currency}} продлится автоматически. Заявка и счёт уже в личном кабинете.', 'Если продление не нужно — напишите нам до даты списания.'], 'Открыть кабинет'),
  outbox('expired', 'Заявка отменена', 'Клиенту, если срок оплаты истёк.', ['order_number', 'cabinet_url'],
    'Заявка {{order_number}} отменена — ST96', 'Заявка отменена',
    ['Заявка {{order_number}} отменена: срок оплаты истёк.', 'Пакет не продлён, документы аннулированы. Если это ошибка — напишите в поддержку.'], 'Открыть кабинет'),

  // ── Авторизация (Supabase Auth) ──
  auth('confirmation', 'Подтверждение email', 'После регистрации по email/паролю.', 'Подтвердите email — ST96', 'Подтвердите email',
    ['Нажмите кнопку, чтобы подтвердить {{ .Email }} и открыть личный кабинет ST96.', 'Если вы не регистрировались — просто проигнорируйте письмо.'],
    '{{ .ConfirmationURL }}', 'Подтвердить email', ['.Email']),
  auth('recovery', 'Сброс пароля', 'Ссылка восстановления пароля.', 'Сброс пароля — ST96', 'Сброс пароля',
    ['Мы получили запрос на сброс пароля для {{ .Email }}.', 'Нажмите кнопку ниже, чтобы задать новый пароль. Ссылка действует ограниченное время.'],
    '{{ .ConfirmationURL }}', 'Сбросить пароль', ['.Email']),
  auth('magic_link', 'Ссылка для входа', 'Вход по ссылке без пароля.', 'Ссылка для входа — ST96', 'Ссылка для входа',
    ['Нажмите кнопку, чтобы войти в аккаунт {{ .Email }}.', 'Если вы не запрашивали вход — проигнорируйте письмо.'],
    '{{ .ConfirmationURL }}', 'Войти', ['.Email']),
  auth('invite', 'Приглашение', 'Приглашение создать аккаунт.', 'Приглашение в ST96', 'Вас пригласили в ST96',
    ['Вас пригласили создать аккаунт в ST96.', 'Нажмите кнопку, чтобы завершить регистрацию.'],
    '{{ .ConfirmationURL }}', 'Создать аккаунт'),
  auth('email_change', 'Смена email', 'Подтверждение нового адреса почты.', 'Подтвердите новый email — ST96', 'Подтвердите новый email',
    ['Подтвердите новый адрес {{ .NewEmail }} для аккаунта {{ .Email }}.', 'После подтверждения вход будет выполняться с нового адреса.'],
    '{{ .ConfirmationURL }}', 'Подтвердить email', ['.NewEmail', '.Email']),
  {
    key: 'reauthentication', group: 'auth', title: 'Код подтверждения', hint: 'Код для повторной аутентификации.', variables: ['.Token'],
    subject: 'Код подтверждения — ST96',
    html: st96Email({ heading: 'Код подтверждения', preheader: 'Ваш код подтверждения ST96', content: p('Ваш код для подтверждения действия:') + codeBox('{{ .Token }}') + p('Никому не сообщайте этот код.') }),
    mgmt: { subject: 'mailer_subjects_reauthentication', content: 'mailer_templates_reauthentication_content' },
  },
  auth('password_changed_notification', 'Пароль изменён', 'Уведомление после смены пароля.', 'Пароль изменён — ST96', 'Пароль изменён',
    ['Пароль для аккаунта {{ .Email }} был изменён.', 'Если это были не вы — срочно сбросьте пароль и напишите в поддержку.'], undefined, undefined, ['.Email']),
  auth('email_changed_notification', 'Email изменён', 'Уведомление после смены email.', 'Email изменён — ST96', 'Email изменён',
    ['Адрес почты аккаунта был изменён на {{ .NewEmail }}.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.NewEmail']),
  auth('phone_changed_notification', 'Телефон изменён', 'Уведомление после смены телефона.', 'Номер телефона изменён — ST96', 'Номер телефона изменён',
    ['Номер телефона аккаунта {{ .Email }} был изменён.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.Email']),
  auth('mfa_factor_enrolled_notification', 'Добавлен способ проверки', 'Уведомление о новом MFA-факторе.', 'Добавлен способ проверки — ST96', 'Добавлен способ проверки',
    ['К аккаунту добавлен способ проверки {{ .FactorType }}.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.FactorType']),
  auth('mfa_factor_unenrolled_notification', 'Удалён способ проверки', 'Уведомление об удалении MFA-фактора.', 'Удалён способ проверки — ST96', 'Удалён способ проверки',
    ['Способ проверки {{ .FactorType }} удалён из аккаунта.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.FactorType']),
  auth('identity_linked_notification', 'Добавлен способ входа', 'Уведомление о привязке провайдера.', 'Добавлен способ входа — ST96', 'Добавлен способ входа',
    ['Аккаунт {{ .Provider }} привязан как способ входа.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.Provider']),
  auth('identity_unlinked_notification', 'Удалён способ входа', 'Уведомление об отвязке провайдера.', 'Удалён способ входа — ST96', 'Удалён способ входа',
    ['Аккаунт {{ .Provider }} отвязан как способ входа.', 'Если это были не вы — напишите в поддержку.'], undefined, undefined, ['.Provider']),

  // ── Персонал: приглашения и уведомления админам (очередь crm.email_outbox) ──
  staff('staff_invite', 'Приглашение в админ-панель', 'Сотруднику при выдаче доступа (одноразовая ссылка установки пароля).',
    ['email', 'setup_url'],
    'Доступ в админ-панель ST96', 'Доступ в админ-панель ST96',
    ['Здравствуйте! Вам выдан доступ в админ-панель ST96.', 'Логин: {{email}}', 'Кнопка ниже открывает одноразовую ссылку для установки пароля. Ссылка действует ограниченное время; если она истекла — попросите владельца выслать новую.', 'После установки пароля вход в панель: логин и пароль.'],
    'Установить пароль и открыть панель', '{{setup_url}}'),
  staff('admin_order_created', 'Новая заявка', 'Админам при создании новой заявки.',
    ['order_number', 'client', 'service', 'amount', 'currency', 'payer_type', 'next_step', 'admin_url'],
    'Новая заявка {{order_number}} — ST96', 'Новая заявка {{order_number}}',
    ['Создана новая заявка.', 'Клиент: {{client}}', 'Услуга: {{service}}', 'Сумма: {{amount}} {{currency}}', 'Плательщик: {{payer_type}}', 'Дальше: {{next_step}}'],
    'Открыть заявку'),
  staff('admin_payment_received', 'Поступила оплата', 'Админам при поступлении оплаты.',
    ['order_number', 'client', 'service', 'amount', 'currency', 'paid_at', 'next_step', 'admin_url', 'warning', 'amount_mismatch'],
    'Поступила оплата по заявке {{order_number}} — ST96', 'Поступила оплата',
    ['Поступила оплата по заявке {{order_number}}.', 'Клиент: {{client}}', 'Услуга: {{service}}', 'Сумма: {{amount}} {{currency}}', 'Время: {{paid_at}}', '{{warning}}', '{{amount_mismatch}}', 'Дальше: {{next_step}}'],
    'Открыть оплату'),
]

export const EMAIL_GROUP_TITLES: Record<EmailGroup, string> = {
  orders: 'Заявки, счета и документы',
  auth: 'Авторизация и аккаунт',
  staff: 'Персонал и уведомления админам',
}

export const byKey = (key: string) => EMAIL_TEMPLATES.find((t) => t.key === key)

/** Подстановка переменных вида {{key}} или {{ .Key }}. Неизвестные оставляем как есть. */
export const replaceVars = (text: string, vars: Record<string, string>) =>
  text.replace(/\{\{\s*\.?([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k]! : m))

/** Убирает оставшиеся подстановки, чтобы в письмо не ушёл литерал {{…}}. */
export const stripVars = (text: string) => text.replace(/\{\{\s*[^}]*\}\}/g, '')

/** Переменные письма заказа из payload очереди. */
export const outboxVars = (payload: Record<string, unknown>) => {
  const vars: Record<string, string> = { cabinet_url: 'https://st96.by/cabinet' }
  for (const [k, v] of Object.entries(payload)) {
    if (v != null && (typeof v === 'string' || typeof v === 'number')) vars[k] = String(v)
  }
  vars.currency = vars.currency || 'BYN'
  return vars
}

/** Примеры для предпросмотра: и обычные переменные, и Go-переменные Supabase. */
export const PREVIEW_VARS: Record<string, string> = {
  order_number: 'ST-2026-000124',
  amount: '1 500',
  currency: 'BYN',
  cabinet_url: 'https://st96.by/cabinet',
  ConfirmationURL: 'https://st96.by/succes',
  SiteURL: 'https://st96.by',
  Email: 'client@example.com',
  NewEmail: 'new@example.com',
  Token: '482913',
  Provider: 'Google',
  FactorType: 'TOTP',
}

/** Значения по умолчанию, если строки-переопределения в БД нет. */
export const defaultTemplate = (key: string) => byKey(key)
