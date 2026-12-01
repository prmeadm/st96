// Шифрование доступов платёжного провайдера. Боевые логины/пароли в открытом виде
// не хранятся и не покидают сервер: в ответах API только список заполненных ключей.
const LIMITS = { maxKeys: 12, maxKeyLen: 32, maxValueLen: 400 } as const

export type PaymentConfig = Record<string, string>

const KEY_RE = /^[a-z][a-z0-9_]{0,31}$/

/** Чистит присланный из формы объект: только строковые пары, без мусора и переполнения. */
export function sanitizeConfig(raw: unknown): PaymentConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: PaymentConfig = {}
  let n = 0
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= LIMITS.maxKeys) break
    if (!KEY_RE.test(k)) continue
    if (typeof v !== 'string') continue
    const val = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, LIMITS.maxValueLen)
    if (!val) continue
    out[k] = val
    n += 1
  }
  return out
}

/** Только имена заполненных ключей — то, что можно безопасно вернуть в браузер. */
export function configKeys(cfg: PaymentConfig): string[] {
  return Object.keys(cfg).sort()
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function deriveKey(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret))
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

/** AES-GCM: результат — base64(iv).base64(ciphertext), iv 12 байт на каждое сохранение. */
export async function sealConfig(cfg: PaymentConfig, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(secret)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(cfg)))
  return toBase64(iv) + '.' + toBase64(new Uint8Array(ct))
}

/** Расшифровка; null — если ключ не тот или данные повреждены (тогда просто «не настроено»). */
export async function openConfig(payload: string | null, secret: string): Promise<PaymentConfig | null> {
  if (!payload || !payload.includes('.')) return null
  const [ivB64, ctB64] = payload.split('.')
  try {
    const key = await deriveKey(secret)
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(ivB64) },
      key,
      fromBase64(ctB64),
    )
    const parsed = JSON.parse(decoder.decode(plain)) as unknown
    return sanitizeConfig(parsed)
  } catch {
    return null
  }
}