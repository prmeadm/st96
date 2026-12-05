import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LayoutDashboard, ListChecks, FolderKanban, ReceiptText, FileText, UserRound, LogOut } from 'lucide-react'
import { getSession, onAuthChange, refreshSession, signOut as authSignOut, type AuthUser } from '../lib/auth'
import { localePath } from '../lib/i18n'
import type { CabinetBootstrap, CabinetSummary } from '../../../crm/shared/cabinet'

type ApiError = { error?: { code?: string; message?: string } }
type Lang = 'ru' | 'en'

type CartItem = {
  id: string
  kind: 'package' | 'topup' | 'service'
  title: string
  /** Английское название позиции (crm.packages.title_en / crm.catalog_items.title_en). */
  title_en?: string | null
  credits: number | null
  /** период пакета: 1 — месяц, 12 — год (−20%) */
  months?: number
  catalog_item_id: string | null
  amount: number
  quantity: number
  project_title: string | null
}
type CartView = { items: CartItem[]; total: number; currency: string }
type OrderResult = { id: string; number: string; amount: number; currency: string; status: string; expires_at: string }
type TaskItem = { id: string; request_text: string; status: string; st_credits: number; created_at: string; project_title: string | null }
type ProjectItem = { id: string; title: string | null; domain: string | null; package_title: string | null; package_title_en?: string | null; period_end: string | null; credits_left: number; auto_renew: boolean; status: string }
type PaymentRef = { id: string; status: string; amount_minor: number; currency: string; provider: string; paid_at: string | null; created_at: string; md_order_id: string | null; bank_status: number | null }
type OrderItem = { id: string; number: string; kind: string; status: string; amount: number; payer_type: string; created_at: string; documents_count: number; items: string[]; items_en?: (string | null)[]; receipt_id: string | null; payment: PaymentRef | null }
type DocItem = { id: string; kind: string; number: string; status: string; amount: number; issued_at: string | null; order_number: string | null; file_available: boolean }
type Tab = 'overview' | 'tasks' | 'projects' | 'orders' | 'documents' | 'profile'

const fmtMoney = (n: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n) + ' BYN'
const fmtCredits = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n)
const fmtDate = (s: string | null, locale: string) => (s ? new Date(s).toLocaleDateString(locale, locale === 'ru-RU' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
// Старые снимки названий (в заказах/корзине хранится русский текст) — карта для EN.
const PKG_EN: Record<string, string> = {
  Базовый: 'Basic',
  Стандартный: 'Standard',
  Профессиональный: 'Professional',
  Ультимейт: 'Ultimate',
  'Sale AI-агент — Старт': 'Sale AI Agent — Start',
  'Sale AI-агент — Базовый': 'Sale AI Agent — Basic',
  'Sale AI-агент — Профессиональный': 'Sale AI Agent — Professional',
  'Sale AI-агент — Бизнес': 'Sale AI Agent — Business',
}

// Коды ошибок /api/cabinet и клиентских действий → человекочитаемый текст.
const ERR_MSG: Record<string, { ru: string; en: string }> = {
  request_failed: { ru: 'Не удалось выполнить запрос. Попробуйте ещё раз.', en: 'The request failed. Please try again.' },
  internal_error: { ru: 'Внутренняя ошибка сервера. Попробуйте позже.', en: 'Internal server error. Please try again later.' },
  not_found: { ru: 'Не найдено.', en: 'Not found.' },
  not_configured: { ru: 'Сервис пока не настроен.', en: 'The service is not configured yet.' },
  auth_required: { ru: 'Нужно войти в аккаунт.', en: 'Please sign in.' },
  bad_request: { ru: 'Некорректный запрос.', en: 'Invalid request.' },
  bad_token: { ru: 'Сессия устарела. Обновите страницу.', en: 'Your session has expired. Please reload the page.' },
  cart_empty: { ru: 'Корзина пуста.', en: 'The cart is empty.' },
  cart_failed: { ru: 'Не удалось изменить корзину.', en: "Couldn't update the cart." },
  file_pending: { ru: 'Файл ещё обрабатывается — попробуйте через минуту.', en: 'The file is still processing — try again in a minute.' },
  invalid_unp: { ru: 'Некорректный УНП.', en: 'Invalid tax ID (UNP).' },
  legal_requisites_required: { ru: 'Укажите реквизиты юридического лица.', en: 'Please provide your legal entity details.' },
  lookup_failed: { ru: 'Не удалось проверить данные.', en: "Couldn't verify the data." },
  method_not_allowed: { ru: 'Недопустимый метод запроса.', en: 'Method not allowed.' },
  not_registered: { ru: 'Аккаунт не найден.', en: 'Account not found.' },
  order_exists: { ru: 'Заявка уже создана.', en: 'An order already exists.' },
  order_failed: { ru: 'Не удалось оформить заявку.', en: "Couldn't place the order." },
  price_changed: { ru: 'Цена изменилась — проверьте корзину.', en: 'The price has changed — please review your cart.' },
  price_missing: { ru: 'Не удалось определить цену.', en: "Couldn't determine the price." },
  profile_save_failed: { ru: 'Не удалось сохранить профиль.', en: "Couldn't save the profile." },
  project_forbidden: { ru: 'Нет доступа к этому проекту.', en: 'No access to this project.' },
  project_mismatch: { ru: 'Проект не совпадает с заявкой.', en: 'The project does not match the order.' },
  project_required: { ru: 'Сначала выберите проект.', en: 'Please select a project first.' },
  save_failed: { ru: 'Не удалось сохранить.', en: "Couldn't save." },
  storage_failed: { ru: 'Не удалось сохранить файл.', en: "Couldn't save the file." },
  token_failed: { ru: 'Не удалось обновить сессию. Войдите снова.', en: "Couldn't refresh your session. Please sign in again." },
  too_many_items: { ru: 'Слишком много позиций в корзине.', en: 'Too many items in the cart.' },
  unknown_action: { ru: 'Неизвестное действие.', en: 'Unknown action.' },
  renewal_failed: { ru: 'Не удалось изменить автопродление.', en: "Couldn't update auto-renewal." },
  telegram_failed: { ru: 'Не удалось связать Telegram.', en: "Couldn't link Telegram." },
  payment_failed: { ru: 'Оплата не прошла.', en: 'Payment failed.' },
  provider_not_configured: { ru: 'Онлайн-оплата пока недоступна. Напишите нам.', en: 'Online payment is not available yet. Please contact us.' },
  checkout_failed: { ru: 'Не удалось оформить заказ.', en: "Couldn't place the order." },
}

/** Код ошибки или уже готовую фразу превращает в человекочитаемое сообщение на языке страницы. */
const errText = (e: string | null | undefined, lang: Lang): string => {
  if (!e) return ''
  if (/\s/.test(e)) return e
  const m = ERR_MSG[e]
  if (m) return lang === 'en' ? m.en : m.ru
  return lang === 'en' ? 'Something went wrong. Please try again.' : 'Что-то пошло не так. Попробуйте ещё раз.'
}

const localizeTitle = (title: string | null | undefined, lang: Lang) => {
  if (!title) return title ?? null
  if (lang === 'en') {
    if (PKG_EN[title]) return PKG_EN[title]
    const topup = title.match(/^Докупка (\d+) кредитов$/)
    if (topup) return 'Top-up ' + topup[1] + ' credits'
    if (title === 'Покупка пакета') return 'Package purchase'
    if (title === 'Докупка кредитов') return 'Credit top-up'
    if (title === 'Покупка пакета и кредитов') return 'Package and credits'
  }
  return title
}

const T = {
  ru: {
    notConnectedTitle: 'Личный кабинет',
    notConnectedText: 'Кабинет ещё не подключён к этому окружению: не заданы настройки подключения.',
    clientKicker: 'Кабинет клиента',
    signInTitle: 'Вход в личный кабинет',
    signInText: 'Здесь ваши пакет и кредиты, задачи, проекты, заявки и закрывающие документы. Войдите через Google — это займёт несколько секунд.',
    errorLabel: 'Ошибка',
    signInGoogle: 'Войти через Google',
    signInConsent: 'Продолжая, вы принимаете оферту и политику обработки персональных данных.',
    redirecting: 'Перенаправляем на страницу входа…',
    cabinetKicker: 'Личный кабинет',
    client: 'Клиент',
    signOut: 'Выйти',
    tabs: { overview: 'Обзор', tasks: 'Задачи', projects: 'Проекты', orders: 'Заявки', documents: 'Документы', profile: 'Профиль' },
    tabsLabel: 'Разделы кабинета',
    pendingAddTitle: 'К какому проекту добавить?',
    pendingAddText: 'Кредиты и пакет будут привязаны к выбранному проекту.',
    project: 'Проект',
    noProject: 'Без проекта',
    loading: 'Загружаем данные кабинета…',
    loadError: 'Не удалось загрузить кабинет',
    onboardingTitle: 'Вопросы по решению? Напишите нашему ИИ-агенту',
    onboardingText:
      'В Telegram ИИ-агент ответит подробнее, при необходимости подключит специалиста поддержки или сопровождения и поможет оплатить выбранное решение удобным способом. При первом переходе Telegram привяжется к профилю автоматически — без кодов и подтверждений.',
    waitingConfirm: 'Ждём привязки Telegram…',
    openBot: 'Перейти в Telegram',
    checkAgain: 'Проверить ещё раз',
    requestWord: 'Заявка',
    createdWord: 'создана',
    amountWord: 'Сумма',
    invoiceNote: 'Счёт появится в разделе «Документы»; оплата — по счёту, менеджер подтвердит её и активирует пакет.',
    cart: 'Корзина',
    packageMonthly: 'Пакет на месяц',
    packageYearly: 'Пакет на год',
    creditTopup: 'Докупка кредитов',
    serviceLabel: 'Услуга',
    byRequest: 'по запросу',
    withoutProject: 'без проекта',
    remove: 'Удалить',
    payer: 'Плательщик',
    individual: 'Физлицо',
    legalEntity: 'Юрлицо',
    legalName: 'Название организации',
    unpLabel: 'УНП (9 цифр)',
    legalAddress: 'Юридический адрес',
    bankDetails: 'Банковские реквизиты',
    autoRenewLabel: 'Продлевать пакет автоматически (заявка и счёт за 7 дней до конца)',
    checkingOut: 'Оформляем…',
    submitRequest: 'Оформить заявку',
    invoiceActNote: 'Счёт и акт появятся в кабинете автоматически.',
    offerConsent: 'Принимаю оферту и политику обработки персональных данных.',
    offerDoc: 'оферта',
    policyDoc: 'политика',
    creditsLeft: 'Осталось кредитов',
    inPackage: 'В пакете',
    topUp: 'докуплено',
    packageWord: 'Пакет',
    noPackage: 'Нет пакета',
    until: 'до',
    projectsWord: 'Проекты',
    activeProjects: 'Активные проекты на поддержке',
    projectsEmptyOverview: 'Проектов пока нет. Подключим после первой покупки пакета.',
    remainingCredits: (n: number) => 'осталось ' + n + ' кр.',
    credAbbr: 'кр.',
    noPackageShort: 'Без пакета',
    recentTasks: 'Последние задачи',
    tasksEmptyOverview: 'Задач пока нет — напишите боту, и они появятся здесь.',
    requestsWord: 'Заявки',
    purchasesEmpty: 'Покупок пока нет.',
    legalShort: 'юрлицо',
    individualShort: 'физлицо',
    documentsWord: 'Документы',
    documentsEmpty: 'Документов пока нет.',
    ready: 'готов',
    voided: 'аннулирован',
    preparing: 'готовится',
    allTasks: 'Все задачи',
    tasksEmpty: 'Задач пока нет.',
    myProjects: 'Мои проекты',
    projectsEmptyTab: 'Проектов пока нет.',
    autoRenewStatus: 'Автопродление',
    on: 'включено',
    off: 'выключено',
    enable: 'Включить',
    disable: 'Выключить',
    myRequests: 'Мои заявки',
    requestsEmpty: 'Заявок пока нет.',
    paidStatus: 'Оплачено',
    activationPending: 'Ожидает активации',
    activationHint: 'Заявка оплачена. Активируется администратором в ближайшее рабочее время.',
    documentsCount: 'документов',
    payNow: 'Оплатить',
    payStarting: 'Готовим оплату…',
    payUnavailable: 'Онлайн-оплата пока не подключена — напишите нам, и мы пришлём счёт.',
    documentsNote: 'Счета, акты и чеки. Ссылка на файл действует 60 секунд.',
    invoice: 'Счёт',
    act: 'Акт',
    receipt: 'Чек',
    requestNumber: 'заявка',
    openPdf: 'Открыть PDF',
    preparingFile: 'Готовится',
    profile: 'Профиль',
    nameLabel: 'Имя',
    emailLabel: 'Email',
    phoneLabel: 'Телефон',
    companyLabel: 'Компания',
    telegramLabel: 'Telegram',
    notLinked: 'не привязан',
    linkedNoUsername: 'привязан',
    languageLabel: 'Язык',
    languageRussian: 'Русский',
    languageEnglish: 'English',
    profileNote: 'Редактирование профиля и реквизитов — в следующей итерации.',
    priceChanged: 'Цены обновились — проверьте корзину и оформите заявку ещё раз.',
    errProjectRequired: 'Выберите проект для пакета.',
    errLegalRequisites: 'Заполните название, УНП, адрес и банковские реквизиты.',
    errInvalidUnp: 'УНП должен состоять из 9 цифр.',
    errCartEmpty: 'Корзина пуста.',
  },
  en: {
    notConnectedTitle: 'Personal cabinet',
    notConnectedText: 'The cabinet is not connected to this environment yet: connection settings are not set.',
    clientKicker: 'Client cabinet',
    signInTitle: 'Sign in to your cabinet',
    signInText: 'Here are your package and credits, tasks, projects, requests and closing documents. Sign in with Google — it takes a few seconds.',
    errorLabel: 'Error',
    signInGoogle: 'Sign in with Google',
    signInConsent: 'By continuing, you accept the offer and the personal data processing policy.',
    redirecting: 'Redirecting to the sign-in page…',
    cabinetKicker: 'Personal cabinet',
    client: 'Client',
    signOut: 'Sign out',
    tabs: { overview: 'Overview', tasks: 'Tasks', projects: 'Projects', orders: 'Requests', documents: 'Documents', profile: 'Profile' },
    tabsLabel: 'Cabinet sections',
    pendingAddTitle: 'Which project to add to?',
    pendingAddText: 'Credits and the package will be linked to the selected project.',
    project: 'Project',
    noProject: 'Without a project',
    loading: 'Loading cabinet data…',
    loadError: 'Failed to load the cabinet',
    onboardingTitle: 'Questions about the solution? Ask our AI agent',
    onboardingText:
      'In Telegram the AI agent will answer in more detail, bring in a support or account specialist if needed, and help you pay for the chosen solution in a convenient way. On the first visit Telegram links to your profile automatically — no codes or confirmations.',
    waitingConfirm: 'Waiting for the Telegram link…',
    openBot: 'Open Telegram',
    checkAgain: 'Check again',
    requestWord: 'Request',
    createdWord: 'created',
    amountWord: 'Amount',
    invoiceNote: 'The invoice will appear in the "Documents" section; payment is by invoice, a manager will confirm it and activate the package.',
    cart: 'Cart',
    packageMonthly: 'Monthly package',
    packageYearly: 'Annual package',
    creditTopup: 'Credit top-up',
    serviceLabel: 'Service',
    byRequest: 'by request',
    withoutProject: 'without a project',
    remove: 'Remove',
    payer: 'Payer',
    individual: 'Individual',
    legalEntity: 'Legal entity',
    legalName: 'Company name',
    unpLabel: 'UNP (9 digits)',
    legalAddress: 'Legal address',
    bankDetails: 'Bank details',
    autoRenewLabel: 'Auto-renew the package (request and invoice 7 days before the end)',
    checkingOut: 'Submitting…',
    submitRequest: 'Submit request',
    invoiceActNote: 'The invoice and act will appear in your cabinet automatically.',
    offerConsent: 'I accept the offer and the personal data processing policy.',
    offerDoc: 'offer',
    policyDoc: 'policy',
    creditsLeft: 'Credits left',
    inPackage: 'In package',
    topUp: 'top-up',
    packageWord: 'Package',
    noPackage: 'No package',
    until: 'until',
    projectsWord: 'Projects',
    activeProjects: 'Active projects under support',
    projectsEmptyOverview: 'No projects yet. We will connect one after your first package purchase.',
    remainingCredits: (n: number) => n + ' cred. left',
    credAbbr: 'cred.',
    noPackageShort: 'No package',
    recentTasks: 'Recent tasks',
    tasksEmptyOverview: 'No tasks yet — message the bot and they will appear here.',
    requestsWord: 'Requests',
    purchasesEmpty: 'No purchases yet.',
    legalShort: 'legal entity',
    individualShort: 'individual',
    documentsWord: 'Documents',
    documentsEmpty: 'No documents yet.',
    ready: 'ready',
    voided: 'voided',
    preparing: 'preparing',
    allTasks: 'All tasks',
    tasksEmpty: 'No tasks yet.',
    myProjects: 'My projects',
    projectsEmptyTab: 'No projects yet.',
    autoRenewStatus: 'Auto-renewal',
    on: 'on',
    off: 'off',
    enable: 'Enable',
    disable: 'Disable',
    myRequests: 'My requests',
    requestsEmpty: 'No requests yet.',
    paidStatus: 'Paid',
    activationPending: 'Awaiting activation',
    activationHint: 'Payment received. It is activated by an administrator during the next business hours.',
    documentsCount: 'documents',
    payNow: 'Pay now',
    payStarting: 'Preparing payment…',
    payUnavailable: 'Online payment is not connected yet — contact us and we will send an invoice.',
    documentsNote: 'Invoices, acts and receipts. The file link is valid for 60 seconds.',
    invoice: 'Invoice',
    act: 'Act',
    receipt: 'Receipt',
    requestNumber: 'request',
    openPdf: 'Open PDF',
    preparingFile: 'Preparing',
    profile: 'Profile',
    nameLabel: 'Name',
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    companyLabel: 'Company',
    telegramLabel: 'Telegram',
    notLinked: 'not linked',
    linkedNoUsername: 'linked',
    languageLabel: 'Language',
    languageRussian: 'Russian',
    languageEnglish: 'English',
    profileNote: 'Editing your profile and details — coming in the next iteration.',
    priceChanged: 'Prices have changed — review your cart and submit the request again.',
    errProjectRequired: 'Select a project for the package.',
    errLegalRequisites: 'Fill in the name, UNP, address and bank details.',
    errInvalidUnp: 'UNP must consist of 9 digits.',
    errCartEmpty: 'The cart is empty.',
  },
}

class CabinetApiError extends Error {
  code: string
  data: Record<string, unknown>
  constructor(code: string, data: Record<string, unknown>) {
    super(code)
    this.code = code
    this.data = data
  }
}

async function api<T>(action: string, init?: RequestInit): Promise<T> {
  const doFetch = () =>
    fetch('/api/cabinet?action=' + encodeURIComponent(action), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    })
  let res = await doFetch()
  if (res.status === 401) {
    // Токен истёк — продлеваем сессию (cookie обновится на сервере) и повторяем один раз.
    await refreshSession()
    res = await doFetch()
  }
  const data = (await res.json().catch(() => ({}))) as T & ApiError
  if (!res.ok) throw new CabinetApiError(data.error?.code || 'request_failed', (data.error || {}) as Record<string, unknown>)
  return data
}

export default function Cabinet({ lang = 'ru' }: { lang?: Lang }) {
  const t = T[lang]
  const locale = lang === 'en' ? 'en-GB' : 'ru-RU'
  const money = (n: number) => fmtMoney(n, locale)
  const credits = (n: number) => fmtCredits(n, locale)
  const date = (s: string | null) => fmtDate(s, locale)
  const orderStatusLabel = (status: string) =>
    (lang === 'ru'
      ? { pending_payment: 'Ждёт оплаты', paid: 'Оплачено', fulfilled: 'Выполнен', cancelled: 'Отменён', expired: 'Истёк' }
      : { pending_payment: 'Awaiting payment', paid: 'Paid', fulfilled: 'Fulfilled', cancelled: 'Cancelled', expired: 'Expired' })[status] ?? status
  // Статусы задач поддержки (crm.support_jobs.status) — коды в БД, подписи на языке страницы.
  const jobStatusLabel = (status: string) =>
    (lang === 'ru'
      ? { out_of_scope: 'вне задачи', failed: 'ошибка', awaiting_confirmation: 'ждёт подтверждения', deployed: 'выполнено', clarify: 'уточнение', thanks: 'без доработок', awaiting_payment: 'ждёт оплаты' }
      : { out_of_scope: 'out of scope', failed: 'failed', awaiting_confirmation: 'awaiting confirmation', deployed: 'deployed', clarify: 'needs clarification', thanks: 'no action needed', awaiting_payment: 'awaiting payment' })[status] ?? status
  // Номера документов: префиксы СЧ/АКТ/ЧЕК/АРХ — часть русской нумерации, на EN показываем
  // транслит (INV/ACT/RCPT/ARC). БД и PDF не меняются: в счёте/акте остаётся исходный номер.
  const docNo = (n: string) =>
    lang === 'en'
      ? n.replace(/^СЧ-/, 'INV-').replace(/^АКТ-/, 'ACT-').replace(/^ЧЕК-/, 'RCPT-').replace(/^АРХ-/, 'ARC-')
      : n
  // Позиции заказа: для EN — актуальные английские названия из БД, иначе снимок/карта.
  const localizedItems = (o: OrderItem) => {
    if (lang !== 'en' || !o.items?.length) return o.items.join(', ')
    return o.items.map((title, i) => o.items_en?.[i] || localizeTitle(title, lang) || title).join(', ')
  }
  const paymentInfo = (p: PaymentRef | null | undefined) =>
    p && p.status === 'paid'
      ? (lang === 'ru' ? 'Оплачено картой' : 'Paid by card') + ' · ' + money(p.amount_minor / 100) + ' · ' + date(p.paid_at)
      : null
  // Заявка оплачена, но активация ещё не выполнена: показываем «Оплачено · Ожидает активации»
  // с подсказкой. Проверка payment.status — страховка, если заказ ещё не перевели в paid на сервере.
  const isOrderPaid = (o: { status: string; payment: PaymentRef | null }) =>
    o.status === 'paid' || o.status === 'fulfilled' || o.payment?.status === 'paid'
  const orderStatusNode = (o: { status: string; payment: PaymentRef | null }) => {
    const awaitingActivation = o.status === 'paid' || (o.status === 'pending_payment' && o.payment?.status === 'paid')
    if (!awaitingActivation) return <span className="text-xs text-paper-dim">{orderStatusLabel(o.status)}</span>
    return (
      <span
        tabIndex={0}
        title={t.activationHint}
        className="group relative inline-flex cursor-help items-center rounded text-xs text-paper-dim focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acid"
      >
        <span>
          {t.paidStatus} ·{' '}
          <span className="border-b border-dotted border-paper-dim/60 pb-px">{t.activationPending}</span>
        </span>
        <span
          role="tooltip"
          className="pointer-events-none absolute right-0 top-full z-30 mt-2 w-[min(260px,calc(100vw-2rem))] rounded-xl border border-ink-line bg-ink-soft px-3 py-2 text-left text-xs font-normal leading-relaxed text-paper opacity-0 shadow-2xl transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:hidden"
        >
          {t.activationHint}
        </span>
      </span>
    )
  }
  const [session, setSession] = useState<AuthUser | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const navigate = useNavigate()
  const [boot, setBoot] = useState<CabinetBootstrap | null>(null)
  const [summary, setSummary] = useState<CabinetSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tgBusy, setTgBusy] = useState(false)
  const [cart, setCart] = useState<CartView | null>(null)
  const [payer, setPayer] = useState<'individual' | 'legal'>('individual')
  const [legal, setLegal] = useState({ legal_name: '', unp: '', legal_address: '', bank_details: '' })
  const [autoRenew, setAutoRenew] = useState(true)
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const checkoutKeyRef = useRef('cab-' + Date.now() + '-' + Math.random().toString(16).slice(2))
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null)
  const [pendingAdd, setPendingAdd] = useState<{ kind: string; value: string; months?: number } | null>(null)
  const [payNotice, setPayNotice] = useState<'checking' | 'paid' | 'pending' | 'failed' | null>(null)
  const [payBusyId, setPayBusyId] = useState<string | null>(null)

  // Кнопка «Оплатить»: сервер регистрирует платёж в банке и отдаёт ссылку на платёжную страницу.
  const startPayment = async (o: { id: string; amount: number; number: string }) => {
    setPayBusyId(o.id)
    setError(null)
    try {
      const res = await fetch('/api/pay?action=start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: o.amount, orderId: o.id, description: (lang === 'en' ? 'Payment for order ' : 'Оплата по заявке ') + o.number, idempotencyKey: 'order-' + o.id }),
      })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error === 'provider_not_configured' ? 'pay_unavailable' : data.error || 'payment_failed')
      window.location.href = data.url
    } catch (e) {
      const code = e instanceof Error ? e.message : 'payment_failed'
      setError(code === 'pay_unavailable' ? t.payUnavailable : code)
      setPayBusyId(null)
    }
  }
  const [tab, setTab] = useState<Tab>('overview')
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [projectsList, setProjectsList] = useState<ProjectItem[]>([])
  const [ordersList, setOrdersList] = useState<OrderItem[]>([])
  const [docsList, setDocsList] = useState<DocItem[]>([])
  const pollRef = useRef<number | null>(null)
  const payHandledRef = useRef(false)
  const addRef = useRef(false)

  const load = useCallback(async (_s: AuthUser) => {
    setBusy(true)
    setError(null)
    try {
      const b = await api<CabinetBootstrap>('bootstrap', { method: 'POST' })
      setBoot(b)
      const sum = await api<CabinetSummary>('summary')
      setSummary(sum)

      // Возврат после Google OAuth: запрос со страницы /auth (?add=…), чтобы не потерять товар из /support.
      try {
        const pendingQuery = sessionStorage.getItem('st96-auth-query')
        if (pendingQuery) {
          sessionStorage.removeItem('st96-auth-query')
          if (!window.location.search) {
            window.history.replaceState({}, '', window.location.pathname + pendingQuery)
          }
        }
      } catch {
        /* приватный режим */
      }

      // Переход с /support: ?add=package:code или ?add=topup:500 — кладём в корзину один раз.
      const params = new URLSearchParams(window.location.search)
      const add = params.get('add')
      if (add && !addRef.current) {
        addRef.current = true
        const [kind, value] = add.split(':')
        const months = Number(params.get('months')) === 12 ? 12 : 1
        window.history.replaceState({}, '', window.location.pathname)
        if (kind === 'service' && value) {
          await api('cart_add', {
            method: 'POST',
            body: JSON.stringify({ kind: 'service', slug: value, title: params.get('title') || undefined }),
          })
        } else if (sum.projects.length > 1) {
          if (kind === 'package' || kind === 'topup') setPendingAdd({ kind, value, months })
        } else {
          const projectId = sum.projects[0]?.id || null
          if (kind === 'package' && value) {
            await api('cart_add', {
              method: 'POST',
              body: JSON.stringify({ kind: 'package', package_code: value, project_id: projectId, months }),
            })
          } else if (kind === 'topup' && value) {
            await api('cart_add', {
              method: 'POST',
              body: JSON.stringify({ kind: 'topup', credits: Number(value), project_id: projectId }),
            })
          }
        }
      }
      setCart(await api<CartView>('cart'))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'request_failed')
    } finally {
      setBusy(false)
    }
  }, [])

  // Открытие раздела по ссылке: #cabinet-documents и т.п. (агент может вести сразу в нужный раздел).
  useEffect(() => {
    if (!summary) return
    const readHash = (): Tab | null => {
      const m = /^#cabinet-(overview|tasks|projects|orders|documents|profile)$/.exec(window.location.hash)
      return m ? (m[1] as Tab) : null
    }
    const apply = (next: Tab | null) => {
      if (!next) return
      void openTab(next)
      const el = document.getElementById('cabinet-' + next)
      if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    }
    apply(readHash())
    const onHash = () => apply(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
    // openTab намеренно не в зависимостях: эффект должен срабатывать на появление сводки и на hashchange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary])

  // Вернулись с платёжной страницы банка: спрашиваем у сервера статус (он перепроверяет его в банке).
  // summary перезагружается опросом: без этой защиты эффект перезапускался бы и сбрасывал баннер в «проверяем».
  useEffect(() => {
    if (!summary || payHandledRef.current) return
    const params = new URLSearchParams(window.location.search)
    const payId = params.get('payment')
    if (!payId) return
    const failed = params.get('payment_failed') === '1'
    payHandledRef.current = true
    setPayNotice('checking')
    void (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const res = await fetch('/api/pay?action=status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: payId }),
          })
          const data = (await res.json().catch(() => ({}))) as { status?: string }
          if (data.status === 'paid') {
            setPayNotice('paid')
            // Обновляем сводку и список заявок сразу, чтобы появился статус «Оплачен» и скрылась кнопка «Оплатить».
            try { setSummary(await api<CabinetSummary>('summary')) } catch { /* noop */ }
            try { setOrdersList((await api<{ items: OrderItem[] }>('orders')).items) } catch { /* noop */ }
            break
          }
          if (data.status === 'failed') {
            setPayNotice('failed')
            break
          }
        } catch {
          /* сеть моргнула — попробуем ещё раз */
        }
        await new Promise((r) => window.setTimeout(r, 2000))
      }
      setPayNotice((prev) => (prev === 'paid' || prev === 'failed' ? prev : failed ? 'failed' : 'pending'))
    })()
    window.history.replaceState({}, '', window.location.pathname)
  }, [summary])

  useEffect(() => {
    getSession().then((u) => {
      setSession(u)
      setSessionReady(true)
      if (u) void load(u)
    })
    return onAuthChange((next) => {
      setSession(next)
      if (next) void load(next)
      else {
        setBoot(null)
        setSummary(null)
      }
    })
  }, [load])

  // Вход — отдельная страница /auth. Отсюда уводим туда, сохраняя ?add=… с /support.
  useEffect(() => {
    if (!sessionReady || session) return
    const nextUrl = window.location.pathname + window.location.search
    navigate(localePath(lang, '/auth') + '?next=' + encodeURIComponent(nextUrl), { replace: true })
  }, [session, sessionReady, navigate, lang])

  const signOut = async () => {
    if (pollRef.current) window.clearInterval(pollRef.current)
    await authSignOut()
  }

  const displayName = summary?.profile.name || boot?.profile.full_name || summary?.profile.email || ''
  const initials =
    displayName
      .split(/[\s@]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() || '')
      .join('') || 'ST'

  const openTab = async (next: Tab) => {
    setTab(next)
    setError(null)
    // раздел можно открыть ссылкой: /cabinet#cabinet-documents (агент ведёт клиента сразу туда)
    try {
      window.history.replaceState({}, '', window.location.pathname + window.location.search + '#cabinet-' + next)
    } catch {
      /* приватный режим */
    }
    if (!session || next === 'overview' || next === 'profile') return
    try {
      if (next === 'tasks') {
        const d = await api<{ items: TaskItem[] }>('tasks')
        setTasks(d.items)
      } else if (next === 'projects') {
        const d = await api<{ items: ProjectItem[] }>('projects')
        setProjectsList(d.items)
      } else if (next === 'orders') {
        const d = await api<{ items: OrderItem[] }>('orders')
        setOrdersList(d.items)
      } else if (next === 'documents') {
        const d = await api<{ items: DocItem[] }>('documents')
        setDocsList(d.items)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'request_failed')
    }
  }

  const openDocument = async (id: string) => {
    if (!session) return
    setError(null)
    try {
      let res = await fetch('/api/cabinet-pdf?id=' + encodeURIComponent(id) + '&lang=' + lang)
      if (res.status === 401) {
        await refreshSession()
        res = await fetch('/api/cabinet-pdf?id=' + encodeURIComponent(id) + '&lang=' + lang)
      }
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error || 'file_pending')
      window.open(data.url, '_blank', 'noopener')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'file_pending')
    }
  }

  const confirmPendingAdd = async (projectId: string | null) => {
    if (!session || !pendingAdd) return
    try {
      const body = pendingAdd.kind === 'package'
        ? { kind: 'package', package_code: pendingAdd.value, project_id: projectId, months: pendingAdd.months ?? 1 }
        : { kind: 'topup', credits: Number(pendingAdd.value), project_id: projectId }
      setCart(await api<CartView>('cart_add', { method: 'POST', body: JSON.stringify(body) }))
      setPendingAdd(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'cart_failed')
    }
  }

  const toggleAutoRenew = async (p: ProjectItem) => {
    if (!session) return
    try {
      await api('project_auto_renew', {
        method: 'POST',
        body: JSON.stringify({ project_id: p.id, enabled: !p.auto_renew }),
      })
      setProjectsList((list) => list.map((x) => (x.id === p.id ? { ...x, auto_renew: !p.auto_renew } : x)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'renewal_failed')
    }
  }

  const removeCartItem = async (id: string) => {
    if (!session) return
    try {
      setCart(await api<CartView>('cart_remove', { method: 'POST', body: JSON.stringify({ id }) }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'cart_failed')
    }
  }

  const checkout = async () => {
    if (!session || !cart?.items.length) return
    setCheckoutBusy(true)
    setError(null)
    try {
      const buyer = payer === 'legal' ? { ...legal } : {}
      const data = await api<{ order: OrderResult }>('checkout', {
        method: 'POST',
        body: JSON.stringify({
          payer_type: payer,
          buyer,
          auto_renew: autoRenew,
          idempotency_key: checkoutKeyRef.current,
        }),
      })
      setOrderResult(data.order)
      checkoutKeyRef.current = 'cab-' + Date.now() + '-' + Math.random().toString(16).slice(2)
      setCart({ items: [], total: 0, currency: 'BYN' })
      const sum = await api<CabinetSummary>('summary')
      setSummary(sum)
      // Физлицо платит сразу: регистрируем платёж в банке и уводим на платёжную страницу.
      // Юрлицо — по счёту (без онлайн-оплаты). Если не успел — кнопка «Оплатить» в заявке.
      // Банк принимает от 1 BYN (MIN_MINOR в pay.ts) — меньшие суммы в онлайн-оплату не уводим.
      if (payer === 'individual' && data.order.amount >= 1) {
        await startPayment(data.order)
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : 'checkout_failed'
      if (code === 'price_changed') {
        try {
          setCart(await api<CartView>('cart'))
        } catch {
          // оставляем старую корзину, ниже покажем ошибку
        }
        setError(t.priceChanged)
        setCheckoutBusy(false)
        return
      }
      const map: Record<string, string> = {
        project_required: t.errProjectRequired,
        legal_requisites_required: t.errLegalRequisites,
        invalid_unp: t.errInvalidUnp,
        cart_empty: t.errCartEmpty,
      }
      setError(map[code] || code)
    } finally {
      setCheckoutBusy(false)
    }
  }

  const startTelegram = async () => {
    if (!session) return
    setTgBusy(true)
    setError(null)
    try {
      const data = await api<{ deep_link: string }>('telegram_start', { method: 'POST' })
      window.open(data.deep_link, '_blank', 'noopener')
      if (pollRef.current) window.clearInterval(pollRef.current)
      let tries = 0
      pollRef.current = window.setInterval(async () => {
        tries += 1
        if (!session || tries > 40) {
          if (pollRef.current) window.clearInterval(pollRef.current)
          setTgBusy(false)
          return
        }
        try {
          const st = await api<{ linked: boolean }>('telegram_status', { method: 'POST' })
          if (st.linked) {
            if (pollRef.current) window.clearInterval(pollRef.current)
            setTgBusy(false)
            await load(session)
          }
        } catch {
          /* повторим на следующем тике */
        }
      }, 3000)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'telegram_failed')
      setTgBusy(false)
    }
  }

  if (!session) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-5 pt-32 pb-20 sm:px-8">
        <span className="mb-4 inline-flex items-center gap-2 font-display text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-acid" />
          {t.clientKicker}
        </span>
        <p className="text-paper-dim">{t.redirecting}</p>
      </main>
    )
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 pt-32 pb-20 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div
            aria-hidden="true"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-ink-line bg-ink-soft font-display text-base font-semibold text-acid"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <span className="mb-2 inline-flex items-center gap-2 font-display text-xs font-semibold tracking-[0.2em] text-paper-dim uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-acid" />
              {t.cabinetKicker}
            </span>
            <h1 className="truncate font-display text-2xl font-semibold sm:text-4xl">
              {summary?.profile.name || boot?.profile.full_name || summary?.profile.email || t.client}
            </h1>
            <p className="mt-1 truncate text-sm text-paper-dim">{summary?.profile.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink-line px-4 text-sm text-paper-dim transition-colors hover:border-paper-dim/40 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {t.signOut}
        </button>
      </div>

      {busy && <p className="mt-8 text-sm text-paper-dim">{t.loading}</p>}
      {error && <p className="mt-8 text-sm text-[#ff8a3d]">{errText(error, lang)}</p>}

      {payNotice && (
        <div
          role="status"
          className={
            'mt-6 flex items-start gap-3 rounded-2xl border p-4 text-sm ' +
            (payNotice === 'paid'
              ? 'border-acid/50 bg-acid/10 text-paper'
              : payNotice === 'failed'
                ? 'border-[#ff8a3d]/50 bg-[#ff8a3d]/10 text-paper'
                : 'border-ink-line bg-ink-soft text-paper-dim')
          }
        >
          <span aria-hidden="true" className="mt-0.5">
            {payNotice === 'paid' ? '✓' : payNotice === 'failed' ? '!' : '…'}
          </span>
          <span>
            {payNotice === 'paid'
              ? lang === 'ru'
                ? 'Оплата подтверждена банком. Заявка отмечена оплаченной.'
                : 'The bank confirmed the payment. Your order is marked as paid.'
              : payNotice === 'failed'
                ? lang === 'ru'
                  ? 'Платёж не прошёл. Деньги не списаны — попробуйте ещё раз или напишите нам.'
                  : 'The payment did not go through. No money was taken — try again or contact us.'
                : payNotice === 'checking'
                  ? lang === 'ru'
                    ? 'Проверяем оплату в банке…'
                    : 'Checking the payment with the bank…'
                  : lang === 'ru'
                    ? 'Платёж принят, но банк ещё не подтвердил его. Статус обновится автоматически — обновите страницу через минуту.'
                    : 'Payment received, but the bank has not confirmed it yet. The status will update automatically — refresh in a minute.'}
          </span>
        </div>
      )}

      {summary && (
        <div className="mt-8 lg:grid lg:grid-cols-[216px_minmax(0,1fr)] lg:items-start lg:gap-10">
          <nav
            aria-label={t.tabsLabel}
            className="-mx-5 overflow-x-auto px-5 pb-1 lg:sticky lg:top-24 lg:mx-0 lg:overflow-visible lg:px-0 lg:pb-0"
          >
            <ul className="flex gap-1.5 lg:flex-col lg:gap-1">
              {([
                ['overview', t.tabs.overview, LayoutDashboard],
                ['tasks', t.tabs.tasks, ListChecks],
                ['projects', t.tabs.projects, FolderKanban],
                ['orders', t.tabs.orders, ReceiptText],
                ['documents', t.tabs.documents, FileText],
                ['profile', t.tabs.profile, UserRound],
              ] as const).map(([key, label, Icon]) => {
                const active = tab === key
                return (
                  <li key={key} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => void openTab(key)}
                      aria-current={active ? 'page' : undefined}
                      className={
                        'inline-flex min-h-11 w-full items-center gap-2.5 whitespace-nowrap rounded-xl border px-3.5 text-sm transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid ' +
                        (active
                          ? 'border-acid/60 bg-acid/10 text-paper'
                          : 'border-ink-line text-paper-dim hover:border-paper-dim/40 hover:text-paper')
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
          <div id={'cabinet-' + tab} className="min-w-0 scroll-mt-24">


      {pendingAdd && (
        <section className="mt-6 rounded-3xl border border-acid/40 bg-acid/5 p-5">
          <p className="font-display text-sm font-semibold text-paper">{t.pendingAddTitle}</p>
          <p className="mt-1 text-sm text-paper-dim">{t.pendingAddText}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {summary.projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void confirmPendingAdd(p.id)}
                className="rounded-full border border-ink-line px-4 py-2 text-sm text-paper transition hover:border-acid/60"
              >
                {p.title || p.domain || t.project}
              </button>
            ))}
            {pendingAdd.kind === 'topup' && (
              <button
                type="button"
                onClick={() => void confirmPendingAdd(null)}
                className="rounded-full border border-ink-line px-4 py-2 text-sm text-paper-dim transition hover:text-paper"
              >
                {t.noProject}
              </button>
            )}
          </div>
        </section>
      )}


      {summary && tab === 'overview' && (
        <>
          {!summary.profile.telegram_linked_at && (
            <div className="mt-8 rounded-3xl border border-acid/40 bg-acid/5 p-5">
              <p className="font-display text-sm font-semibold text-paper">{t.onboardingTitle}</p>
              <p className="mt-1 text-sm text-paper-dim">{t.onboardingText}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void startTelegram()}
                  disabled={tgBusy}
                  className="rounded-full bg-acid px-5 py-2.5 font-display text-sm font-semibold text-ink transition hover:bg-acid/90 disabled:opacity-60"
                >
                  {tgBusy ? t.waitingConfirm : t.openBot}
                </button>
                <button
                  type="button"
                  onClick={() => void load(session)}
                  className="rounded-full border border-ink-line px-4 py-2.5 text-sm text-paper-dim transition hover:text-paper"
                >
                  {t.checkAgain}
                </button>
              </div>
            </div>
          )}

          {orderResult && (
            <div className="mt-8 rounded-3xl border border-acid/50 bg-ink-soft p-5">
              <p className="font-display text-sm font-semibold text-acid">{t.requestWord} {orderResult.number} {t.createdWord}</p>
              <p className="mt-1 text-sm text-paper-dim">
                {t.amountWord} {money(orderResult.amount)}. {t.invoiceNote}
              </p>
            </div>
          )}

          {cart && cart.items.length > 0 && (
            <section className="mt-8 rounded-3xl border border-ink-line bg-ink-soft p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold">{t.cart}</h2>
                <p className="font-display text-lg font-semibold text-acid">{money(cart.total)}</p>
              </div>
              <div className="mt-4 divide-y divide-ink-line">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-4 py-3">
                    <div>
                      <p className="text-sm text-paper">{lang === 'en' && item.title_en ? item.title_en : localizeTitle(item.title, lang) ?? item.title}</p>
                      <p className="mt-1 text-xs text-paper-dim">
                        {item.kind === 'package' ? (item.months === 12 ? t.packageYearly : t.packageMonthly) : item.kind === 'service' ? t.serviceLabel : t.creditTopup}
                        {item.project_title ? ' · ' + item.project_title : ' · ' + t.withoutProject}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-semibold">{item.kind === 'service' && item.amount === 0 ? t.byRequest : money(item.amount)}</span>
                      <button
                        type="button"
                        onClick={() => void removeCartItem(item.id)}
                        className="text-xs text-paper-dim underline-offset-4 hover:text-paper hover:underline"
                      >
                        {t.remove}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <div>
                  <p className="text-xs tracking-[0.16em] text-paper-dim uppercase">{t.payer}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPayer('individual')}
                      className={'rounded-full border px-4 py-2 text-sm ' + (payer === 'individual' ? 'border-acid bg-acid/10 text-paper' : 'border-ink-line text-paper-dim')}
                    >
                      {t.individual}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayer('legal')}
                      className={'rounded-full border px-4 py-2 text-sm ' + (payer === 'legal' ? 'border-acid bg-acid/10 text-paper' : 'border-ink-line text-paper-dim')}
                    >
                      {t.legalEntity}
                    </button>
                  </div>

                  {payer === 'legal' && (
                    <div className="mt-3 space-y-2">
                      {([
                        ['legal_name', t.legalName],
                        ['unp', t.unpLabel],
                        ['legal_address', t.legalAddress],
                        ['bank_details', t.bankDetails],
                      ] as const).map(([key, label]) => (
                        <input
                          key={key}
                          value={legal[key]}
                          onChange={(e) => setLegal((v) => ({ ...v, [key]: e.target.value }))}
                          placeholder={label}
                          className="w-full rounded-xl border border-ink-line bg-ink px-3 py-2 text-sm text-paper outline-none placeholder:text-paper-dim/60 focus:border-acid/60"
                        />
                      ))}
                    </div>
                  )}

                  {cart.items.some((i) => i.kind === 'package') && (
                    <label className="mt-4 flex items-center gap-2 text-sm text-paper-dim">
                      <input
                        type="checkbox"
                        checked={autoRenew}
                        onChange={(e) => setAutoRenew(e.target.checked)}
                        className="h-4 w-4 accent-[#d8ff3f]"
                      />
                      {t.autoRenewLabel}
                    </label>
                  )}
                </div>

                <div className="flex flex-col justify-end">
                  <label className="mb-3 flex items-start gap-2 text-xs text-paper-dim">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#d8ff3f]"
                    />
                    <span>{t.offerConsent} (<a className="text-acid underline" href={lang === 'en' ? '/en/offer' : '/offer'} target="_blank" rel="noreferrer">{t.offerDoc}</a>, <a className="text-acid underline" href={lang === 'en' ? '/en/privacy' : '/privacy'} target="_blank" rel="noreferrer">{t.policyDoc}</a>)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void checkout()}
                    disabled={checkoutBusy || !accepted}
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-acid px-6 font-display text-sm font-semibold text-ink transition-colors hover:bg-acid/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acid disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {checkoutBusy ? t.checkingOut : t.submitRequest}
                  </button>
                  <p className="mt-2 text-xs text-paper-dim">{t.invoiceActNote}</p>
                </div>
              </div>
            </section>
          )}

          <section className="mt-10 grid gap-4 sm:grid-cols-3">
            <div className="rounded-3xl border border-ink-line bg-ink-soft p-6">
              <p className="text-xs tracking-[0.16em] text-paper-dim uppercase">{t.creditsLeft}</p>
              <p className="mt-3 font-display text-4xl font-semibold text-acid">{credits(summary.credits.total_left)}</p>
              <p className="mt-2 text-xs text-paper-dim">
                {t.inPackage} {credits(summary.credits.period_left)} · {t.topUp} {credits(summary.credits.topup_left)}
              </p>
            </div>
            <div className="rounded-3xl border border-ink-line bg-ink-soft p-6">
              <p className="text-xs tracking-[0.16em] text-paper-dim uppercase">{t.packageWord}</p>
              <p className="mt-3 font-display text-2xl font-semibold">
                {(() => {
                  const p = summary.projects.find((x) => x.package_title)
                  const en = p && lang === 'en' ? p.package_title_en : null
                  return en || localizeTitle(p?.package_title, lang) || t.noPackage
                })()}
              </p>
              <p className="mt-2 text-xs text-paper-dim">{t.until} {date(summary.credits.period_end)}</p>
            </div>
            <div className="rounded-3xl border border-ink-line bg-ink-soft p-6">
              <p className="text-xs tracking-[0.16em] text-paper-dim uppercase">{t.projectsWord}</p>
              <p className="mt-3 font-display text-4xl font-semibold">{summary.projects.length}</p>
              <p className="mt-2 text-xs text-paper-dim">{t.activeProjects}</p>
            </div>
          </section>

          <section className="mt-10">
            <h2 className="font-display text-xl font-semibold">{t.projectsWord}</h2>
            {summary.projects.length === 0 ? (
              <p className="mt-3 text-sm text-paper-dim">{t.projectsEmptyOverview}</p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {summary.projects.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-ink-line bg-ink-soft p-5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-display font-semibold">{p.title || p.domain || t.project}</p>
                      <span className="rounded-full border border-ink-line px-2 py-0.5 text-xs text-paper-dim">
                        {p.credits_left} {t.credAbbr}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-paper-dim">{p.domain || p.public_url || '—'}</p>
                    <p className="mt-1 text-xs text-paper-dim">
                      {(lang === 'en' && p.package_title_en ? p.package_title_en : localizeTitle(p.package_title, lang)) || t.noPackageShort} · {t.until} {date(p.period_end)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="font-display text-xl font-semibold">{t.recentTasks}</h2>
            {summary.tasks_recent.length === 0 ? (
              <p className="mt-3 text-sm text-paper-dim">{t.tasksEmptyOverview}</p>
            ) : (
              <div className="mt-4 divide-y divide-ink-line rounded-2xl border border-ink-line bg-ink-soft">
                {summary.tasks_recent.map((task) => (
                  <div key={task.id} className="flex items-start justify-between gap-4 p-4">
                    <div>
                      <p className="text-sm text-paper">{task.request_text}</p>
                      <p className="mt-1 text-xs text-paper-dim">
                        {task.project_title || t.noProject} · {date(task.created_at)} · {jobStatusLabel(task.status)}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-sm font-semibold text-acid">−{task.st_credits}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-10 grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-xl font-semibold">{t.requestsWord}</h2>
              {summary.orders_recent.length === 0 ? (
                <p className="mt-3 text-sm text-paper-dim">{t.purchasesEmpty}</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {summary.orders_recent.map((o) => (
                    <div key={o.id} className="rounded-2xl border border-ink-line bg-ink-soft p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-display text-sm font-semibold">{o.number}</p>
                        {orderStatusNode(o)}
                      </div>
                      <p className="mt-1 text-sm text-paper-dim">
                        {money(o.amount)} · {o.payer_type === 'legal' ? t.legalShort : t.individualShort}
                      </p>
                      {o.payment?.status === 'paid' && (
                        <p className="mt-1 text-xs font-medium text-acid">{paymentInfo(o.payment)}</p>
                      )}
                      {o.items?.length > 0 && (
                        <p className="mt-1 text-xs text-paper-dim">{localizedItems(o)}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold">{t.documentsWord}</h2>
              {summary.documents_recent.length === 0 ? (
                <p className="mt-3 text-sm text-paper-dim">{t.documentsEmpty}</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {summary.documents_recent.map((d) => (
                    <div key={d.id} className="rounded-2xl border border-ink-line bg-ink-soft p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-display text-sm font-semibold">{docNo(d.number)}</p>
                        <span className="text-xs text-paper-dim">{d.kind === 'invoice' ? t.invoice : d.kind === 'act' ? t.act : t.receipt}</span>
                      </div>
                      <p className="mt-1 text-sm text-paper-dim">
                        {money(d.amount)} ·{' '}
                        {d.status === 'issued' ? t.ready : d.status === 'void' ? t.voided : t.preparing}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {summary && tab === 'tasks' && (
        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold">{t.allTasks}</h2>
          {tasks.length === 0 ? (
            <p className="mt-3 text-sm text-paper-dim">{t.tasksEmpty}</p>
          ) : (
            <div className="mt-4 divide-y divide-ink-line rounded-2xl border border-ink-line bg-ink-soft">
              {tasks.map((task) => (
                <div key={task.id} className="flex items-start justify-between gap-4 p-4">
                  <div>
                    <p className="text-sm text-paper">{task.request_text}</p>
                    <p className="mt-1 text-xs text-paper-dim">{task.project_title || t.noProject} · {date(task.created_at)} · {jobStatusLabel(task.status)}</p>
                  </div>
                  <span className="whitespace-nowrap text-sm font-semibold text-acid">−{task.st_credits} {t.credAbbr}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {summary && tab === 'projects' && (
        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold">{t.myProjects}</h2>
          {projectsList.length === 0 ? (
            <p className="mt-3 text-sm text-paper-dim">{t.projectsEmptyTab}</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {projectsList.map((p) => (
                <div key={p.id} className="rounded-2xl border border-ink-line bg-ink-soft p-5">
                  <p className="font-display font-semibold">{p.title || p.domain || t.project}</p>
                  <p className="mt-1 text-sm text-paper-dim">{p.domain || '—'}</p>
                  <p className="mt-2 text-xs text-paper-dim">
                    {(lang === 'en' && p.package_title_en ? p.package_title_en : localizeTitle(p.package_title, lang)) || t.noPackageShort} · {t.remainingCredits(p.credits_left)} · {t.until} {date(p.period_end)}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-xs text-paper-dim">{t.autoRenewStatus}: {p.auto_renew ? t.on : t.off}</p>
                    <button
                      type="button"
                      onClick={() => void toggleAutoRenew(p)}
                      className="rounded-full border border-ink-line px-3 py-1 text-xs text-paper-dim transition hover:text-paper"
                    >
                      {p.auto_renew ? t.disable : t.enable}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {summary && tab === 'orders' && (
        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold">{t.myRequests}</h2>
          {ordersList.length === 0 ? (
            <p className="mt-3 text-sm text-paper-dim">{t.requestsEmpty}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {ordersList.map((o) => (
                <div key={o.id} className="rounded-2xl border border-ink-line bg-ink-soft p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-sm font-semibold">{o.number}</p>
                    <span className="text-right text-xs text-paper-dim">{orderStatusNode(o)} · {date(o.created_at)}</span>
                  </div>
                  <p className="mt-1 text-sm text-paper-dim">
                    {money(o.amount)} · {o.payer_type === 'legal' ? t.legalShort : t.individualShort} · {t.documentsCount}: {o.documents_count}
                  </p>
                  {o.payment?.status === 'paid' && (
                    <p className="mt-1 text-xs font-medium text-acid">{paymentInfo(o.payment)}</p>
                  )}
                  {o.items.length > 0 && (
                    <p className="mt-1 text-sm text-paper-dim">{localizedItems(o)}</p>
                  )}
                  {o.receipt_id && (o.status === 'paid' || o.status === 'fulfilled') && (
                    <button
                      type="button"
                      onClick={() => void openDocument(o.receipt_id!)}
                      className="mt-3 inline-flex items-center gap-2 rounded-full border border-ink-line px-4 py-2 text-sm text-paper-dim transition hover:text-paper"
                    >
                      {lang === 'ru' ? 'Скачать чек' : 'Download receipt'}
                    </button>
                  )}
                  {o.amount >= 1 && !isOrderPaid(o) && o.status === 'pending_payment' && o.payer_type === 'individual' && (
                    <button
                      type="button"
                      className="mt-3 inline-flex items-center gap-2 rounded-full bg-acid px-4 py-2 text-sm font-semibold text-ink transition hover:bg-acid-hover disabled:opacity-60"
                      onClick={() => void startPayment(o)}
                      disabled={payBusyId === o.id}
                    >
                      {payBusyId === o.id ? t.payStarting : t.payNow}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {summary && tab === 'documents' && (
        <section className="mt-8">
          <h2 className="font-display text-2xl font-semibold">{t.documentsWord}</h2>
          <p className="mt-2 text-sm text-paper-dim">{t.documentsNote}</p>
          {docsList.length === 0 ? (
            <p className="mt-3 text-sm text-paper-dim">{t.documentsEmpty}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {docsList.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-line bg-ink-soft p-4">
                  <div>
                    <p className="font-display text-sm font-semibold">{docNo(d.number)}</p>
                    <p className="mt-1 text-xs text-paper-dim">
                      {d.kind === 'invoice' ? t.invoice : d.kind === 'act' ? t.act : t.receipt} · {money(d.amount)} ·{' '}
                      {d.status === 'issued' ? t.ready : d.status === 'void' ? t.voided : t.preparing}
                      {d.order_number ? ' · ' + t.requestNumber + ' ' + d.order_number : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openDocument(d.id)}
                    disabled={!d.file_available}
                    className="rounded-full border border-ink-line px-4 py-2 text-sm text-paper-dim transition hover:text-paper disabled:opacity-40"
                  >
                    {d.file_available ? t.openPdf : t.preparingFile}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {summary && tab === 'profile' && (
        <section className="mt-8 max-w-2xl">
          <h2 className="font-display text-2xl font-semibold">{t.profile}</h2>
          <div className="mt-4 space-y-2 rounded-2xl border border-ink-line bg-ink-soft p-5 text-sm">
            <p><span className="text-paper-dim">{t.nameLabel}:</span> {summary.profile.name || '—'}</p>
            <p><span className="text-paper-dim">{t.emailLabel}:</span> {summary.profile.email || '—'}</p>
            <p><span className="text-paper-dim">{t.phoneLabel}:</span> {summary.profile.phone || '—'}</p>
            <p><span className="text-paper-dim">{t.companyLabel}:</span> {summary.profile.company || '—'}</p>
            <p><span className="text-paper-dim">{t.telegramLabel}:</span>{' '}
              {summary.profile.telegram_linked_at
                ? summary.profile.telegram_username
                  ? '@' + summary.profile.telegram_username
                  : t.linkedNoUsername
                : t.notLinked}
            </p>
            <p><span className="text-paper-dim">{t.languageLabel}:</span> {summary.profile.language === 'en' ? t.languageEnglish : t.languageRussian}</p>
          </div>
          <p className="mt-3 text-xs text-paper-dim">{t.profileNote}</p>
        </section>
      )}
          </div>
        </div>
      )}

    </main>
  )
}
