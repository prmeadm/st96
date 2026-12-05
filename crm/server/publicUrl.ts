// Публичный origin сайта для ссылок, которые увидит человек (возврат с оплаты банка, OAuth).
// Нельзя брать new URL(req.url).origin: за nginx/Vercel-прокси туда попадает служебный
// *.vercel.app, и клиент после оплаты оказывается на служебном домене.
// Приоритет: PUBLIC_SITE_URL/SITE_URL → x-forwarded-host/host (кроме *.vercel.app) → st96.by.
const SERVICE_HOST = /(^|\.)vercel\.app$/i
const HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i

function asHttpsOrigin(value: string | null | undefined): string | null {
  if (!value) return null
  const raw = value.trim()
  if (!raw) return null
  try {
    const u = new URL(raw.includes('://') ? raw : 'https://' + raw)
    if (u.protocol !== 'https:') return null
    if (SERVICE_HOST.test(u.hostname)) return null
    if (!HOST_RE.test(u.hostname)) return null
    return u.origin
  } catch {
    return null
  }
}

/** Origin для публичных ссылок: всегда боевой домен, никогда не служебный *.vercel.app. */
export function publicOrigin(req: Request): string {
  const fromEnv = asHttpsOrigin(process.env.PUBLIC_SITE_URL) || asHttpsOrigin(process.env.SITE_URL)
  if (fromEnv) return fromEnv
  const forwarded = (req.headers.get('x-forwarded-host') || '').split(',')[0].trim()
  const hostHeader = forwarded || (req.headers.get('host') || '').trim()
  if (hostHeader) {
    const host = hostHeader.split(':')[0].toLowerCase()
    if (!SERVICE_HOST.test(host) && HOST_RE.test(host)) return 'https://' + host
  }
  return 'https://st96.by'
}

/** Абсолютная публичная ссылка из относительного пути (без двойных слэшей). */
export function publicUrl(req: Request, path: string): string {
  const p = path.startsWith('/') ? path : '/' + path
  return publicOrigin(req) + p
}
