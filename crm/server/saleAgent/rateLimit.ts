// Лимит публичного API Sale AI-агента по IP (минутный и суточный).
// Счётчики — в crm.sale_agent_rate, инкремент атомарный через RPC sale_agent_rate_bump.
// Зачем: один скрипт с одного адреса не должен жечь кредиты клиента; лимит на IP
// блокирует только этот адрес, остальные посетители не страдают.

export type IpLimits = { ip_messages_per_min: number; ip_messages_per_day: number }

export type IpRateResult =
  | { ok: true }
  | { ok: false; code: 'rate_limited' | 'daily_limit'; retryAfter: number }

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

/** Нормализация IP: IPv4 как есть, IPv6 → подсеть /64, мусор → ''. */
export function normalizeIp(raw: string | null | undefined): string {
  let s = (raw ?? '').trim().replace(/^"+|"+$/g, '')
  if (!s) return ''
  // Прокси-цепочка вида "1.2.3.4, 5.6.7.8": берём последний элемент (его дописал наш nginx).
  if (s.includes(',')) s = s.split(',').pop()!.trim()
  const mapped = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i)
  if (mapped) s = mapped[1]
  const v4 = s.match(IPV4_RE)
  if (v4) {
    const octets = v4.slice(1).map(Number)
    return octets.every((n) => n >= 0 && n <= 255) ? octets.join('.') : ''
  }
  if (!s.includes(':')) return ''
  // IPv6: для лимита достаточно подсети /64 (у одного абонента 2^64 адресов).
  const zone = s.split('%')[0].toLowerCase()
  const parts = zone.split('::')
  if (parts.length > 2) return ''
  const head = parts[0] ? parts[0].split(':') : []
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : []
  if (parts.length === 1 && head.length !== 8) return ''
  if (parts.length === 2 && head.length + tail.length >= 8) return ''
  const hextets = [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail]
  if (hextets.length !== 8 || !hextets.every((h) => /^[0-9a-f]{1,4}$/.test(h))) return ''
  const norm = hextets.map((h) => parseInt(h, 16).toString(16))
  return norm.slice(0, 4).join(':') + '::/64'
}

/** IP клиента из заголовков: доверяем x-real-ip (его ставит наш nginx), иначе последний XFF. */
export function clientIpFromHeaders(get: (name: string) => string | null): string {
  const real = normalizeIp(get('x-real-ip'))
  if (real) return real
  return normalizeIp(get('x-forwarded-for'))
}

export function minuteBucket(nowMs: number): string {
  return new Date(Math.floor(nowMs / 60_000) * 60_000).toISOString()
}

export function dayBucket(nowMs: number): string {
  const d = new Date(nowMs)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString()
}

export function retryAfterMinute(nowMs: number): number {
  return Math.max(1, Math.ceil((Math.floor(nowMs / 60_000) * 60_000 + 60_000 - nowMs) / 1000))
}

export function retryAfterDay(nowMs: number): number {
  return Math.max(1, Math.ceil((Date.parse(dayBucket(nowMs)) + 86_400_000 - nowMs) / 1000))
}

type RateDb = { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> }

/** Проверка лимитов IP: сначала минута, затем сутки. Счётчик недоступен → не блокируем. */
export async function checkIpRate(
  db: RateDb,
  agentId: string,
  ip: string,
  limits: IpLimits,
  nowMs = Date.now(),
): Promise<IpRateResult> {
  if (!ip) return { ok: true }
  const bump = async (bucket: string): Promise<number | null> => {
    try {
      const { data, error } = await db.rpc('sale_agent_rate_bump', {
        p_agent_id: agentId, p_scope: 'ip', p_key: ip, p_bucket: bucket,
      })
      if (error) return null
      const n = Array.isArray(data) ? Number(data[0]) : Number(data)
      return Number.isFinite(n) ? n : null
    } catch {
      return null
    }
  }
  const byMinute = await bump(minuteBucket(nowMs))
  if (byMinute === null) return { ok: true }
  if (byMinute > limits.ip_messages_per_min) {
    return { ok: false, code: 'rate_limited', retryAfter: retryAfterMinute(nowMs) }
  }
  const byDay = await bump(dayBucket(nowMs))
  if (byDay === null) return { ok: true }
  if (byDay > limits.ip_messages_per_day) {
    return { ok: false, code: 'daily_limit', retryAfter: retryAfterDay(nowMs) }
  }
  return { ok: true }
}
