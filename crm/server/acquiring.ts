// Интернет-эквайринг Альфа-Банка (RBS/bePaid): регистрация платежа и статус.
// Работает и с тестовым контуром (abby.rbsuat.com), и с боевым — адрес и доступы
// приходят из настроек админки (crm.payment_settings), а не из переменных окружения.

export type AcquiringConfig = { baseUrl: string; userName: string; password: string; mode: 'test' | 'live' }

export type RegisterInput = {
  orderNumber: string
  amountMinor: number
  currency?: string
  returnUrl: string
  failUrl?: string
  description?: string
  language?: 'ru' | 'en'
}

export type RegisterResult =
  | { ok: true; mdOrder: string; formUrl: string }
  | { ok: false; errorCode: string; errorMessage: string }

export type BankStatus = {
  ok: boolean
  bankStatus: number | null
  amountMinor: number | null
  currency: string | null
  errorCode: string | null
  errorMessage: string | null
  raw: Record<string, unknown>
}

const CURRENCY_CODES: Record<string, number> = { BYN: 933, RUB: 643, USD: 840, EUR: 978 }

/** Банк принимает сумму в минорных единицах и числовой код валюты. */
export function currencyCode(currency = 'BYN'): number {
  return CURRENCY_CODES[currency.toUpperCase()] ?? CURRENCY_CODES.BYN
}

/** «149,00» / 149 / «149.9» → 14900 копеек. Возвращает null, если это не сумма. */
export function toMinor(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const minor = Math.round(value * 100)
    return minor > 0 ? minor : null
  }
  if (typeof value !== 'string') return null
  const clean = value.replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  const [rub, cents = ''] = clean.split('.')
  const minor = Number(rub) * 100 + Number((cents + '00').slice(0, 2))
  return minor > 0 ? minor : null
}

export function formatMinor(minor: number, currency = 'BYN'): string {
  return (minor / 100).toFixed(2) + ' ' + currency.toUpperCase()
}

const trim = (v: string, n: number) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n)

/** Хост платёжной ссылки должен совпадать с хостом банка из настроек (или быть его поддоменом). */
function isBankHost(formUrl: string, baseUrl: string): boolean {
  try {
    const f = new URL(formUrl)
    const b = new URL(baseUrl)
    if (f.protocol !== 'https:') return false
    const host = f.hostname.toLowerCase()
    const bank = b.hostname.toLowerCase()
    return host === bank || host.endsWith('.' + bank)
  } catch {
    return false
  }
}

/** Регистрация заказа: возвращает ссылку на платёжную страницу банка. */
export async function registerPayment(
  cfg: AcquiringConfig,
  input: RegisterInput,
  fetchImpl: typeof fetch = fetch,
): Promise<RegisterResult> {
  const body = new URLSearchParams({
    userName: cfg.userName,
    password: cfg.password,
    orderNumber: trim(input.orderNumber, 40),
    amount: String(Math.round(input.amountMinor)),
    currency: String(currencyCode(input.currency)),
    returnUrl: input.returnUrl,
    language: input.language === 'en' ? 'en' : 'ru',
  })
  if (input.failUrl) body.set('failUrl', input.failUrl)
  if (input.description) body.set('description', trim(input.description, 200))

  let data: Record<string, unknown> = {}
  try {
    const res = await fetchImpl(cfg.baseUrl.replace(/\/+$/, '') + '/register.do', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  } catch (e) {
    return { ok: false, errorCode: 'network', errorMessage: e instanceof Error ? e.message : 'network error' }
  }
  const mdOrder = typeof data.orderId === 'string' ? data.orderId : ''
  const formUrl = typeof data.formUrl === 'string' ? data.formUrl : ''
  if (mdOrder && formUrl) {
    // Ссылку отдаём только на домен банка (тот же хост, что в настройках) — её показывает клиенту.
    if (!isBankHost(formUrl, cfg.baseUrl)) {
      return { ok: false, errorCode: 'bad_form_url', errorMessage: 'bank returned unexpected payment url' }
    }
    return { ok: true, mdOrder, formUrl }
  }
  return {
    ok: false,
    errorCode: typeof data.errorCode === 'string' || typeof data.errorCode === 'number' ? String(data.errorCode) : 'unknown',
    errorMessage: typeof data.errorMessage === 'string' ? trim(data.errorMessage, 200) : 'bank rejected the order',
  }
}

/** Статус заказа в банке. Используется и кабинетом, и колбэком банка (проверка на своей стороне). */
export async function paymentStatus(
  cfg: AcquiringConfig,
  mdOrder: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BankStatus> {
  const body = new URLSearchParams({ userName: cfg.userName, password: cfg.password, orderId: mdOrder })
  let data: Record<string, unknown> = {}
  try {
    const res = await fetchImpl(cfg.baseUrl.replace(/\/+$/, '') + '/getOrderStatusExtended.do', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  } catch (e) {
    return { ok: false, bankStatus: null, amountMinor: null, currency: null, errorCode: 'network', errorMessage: e instanceof Error ? e.message : 'network error', raw: {} }
  }
  const code = typeof data.errorCode === 'string' ? data.errorCode : data.errorCode ? String(data.errorCode) : null
  if (code && code !== '0') {
    return { ok: false, bankStatus: null, amountMinor: null, currency: null, errorCode: code, errorMessage: typeof data.errorMessage === 'string' ? trim(data.errorMessage, 200) : '', raw: data }
  }
  const status = Number(data.orderStatus)
  const amount = Number(data.amount)
  return {
    ok: true,
    bankStatus: Number.isFinite(status) ? status : null,
    amountMinor: Number.isFinite(amount) ? amount : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    errorCode: null,
    errorMessage: null,
    raw: data,
  }
}

/** Статус банка → наш статус платежа. 2 = успешно оплачен. */
export function mapBankStatus(bankStatus: number | null): 'registered' | 'paid' | 'failed' {
  if (bankStatus === 2) return 'paid'
  if (bankStatus === 3 || bankStatus === 6) return 'failed'
  return 'registered'
}

/**
 * Банк подтвердил оплату: сумма и валюта в ответе банка должны совпадать с нашим платежом.
 * Без этой проверки устаревший/подменённый mdOrder мог бы закрыть заказ другой суммой.
 */
export function bankPaymentMatches(
  payment: { amount_minor: number | string; currency?: string | null },
  st: Pick<BankStatus, 'ok' | 'amountMinor' | 'currency'>,
): boolean {
  if (!st.ok || st.amountMinor === null || !Number.isFinite(st.amountMinor)) return false
  if (st.amountMinor !== Number(payment.amount_minor)) return false
  if (st.currency === null || st.currency === undefined || st.currency === '') return true
  const bankCurrency = /^\d+$/.test(String(st.currency))
    ? Number(st.currency)
    : String(st.currency).toUpperCase()
  const expected = (payment.currency || 'BYN').toUpperCase()
  return typeof bankCurrency === 'number' ? bankCurrency === currencyCode(expected) : bankCurrency === expected
}