// Разрешение домена для публичного API виджета (/api/sa).
//
// Зачем: ключ `sa_…` лежит в открытом HTML клиента, скрыть его нельзя. Единственный барьер
// против установки виджета на чужой сайт (чаты за счёт кредитов клиента) — заголовок Origin,
// который браузер выставляет сам и подделать из JS не может.
// Строгий режим: без адреса сайта в карточке продукта виджет не работает вовсе.

const hostOf = (raw: string | null | undefined): string => {
  const s = (raw ?? '').trim()
  if (!s || s === 'null') return ''
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s)
    return u.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Свой домен всегда разрешён: /embed/demo.html и проверка установки идут с него. */
const SELF = 'st96.by'

/** Домен клиента из карточки продукта — для подсказки в ошибке. */
export function siteHost(siteUrl: string | null): string {
  return hostOf(siteUrl)
}

export function originAllowed(siteUrl: string | null, origin: string | null): boolean {
  const site = hostOf(siteUrl)
  if (!site) return false
  const o = hostOf(origin)
  if (!o) return false
  if (o === SELF) return true
  // Поддомены клиента (shop., www., лендинги) — его же инфраструктура.
  return o === site || o.endsWith('.' + site)
}
