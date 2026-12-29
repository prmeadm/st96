// Proof-of-work челлендж для новых (IP, visitor_id) и pass-токен на 24 часа.
// Токены самодостаточны: payload + HMAC-SHA256 (Web Crypto — работает и в edge, и в Node).
// Формат токена: base64url(JSON).base64url(HMAC).
// Зачем: перед первым сообщением с нового IP/нового visitor_id атакующий должен потратить
// CPU на поиск nonce; человек проходит незаметно. После решения — pass на 24 часа.

export type ChallengeInfo = {
  algorithm: 'sha256'
  salt: string
  difficulty: number
  expires: number
  token: string
}

export type ChallengeGateInput = {
  agentId: string
  visitorId: string
  ip: string
  pass?: string | null
  pow?: { token?: unknown; nonce?: unknown } | null
  nowMs?: number
  difficulty?: number
}

export type ChallengeGateResult =
  | { ok: true; passToken?: string }
  | { ok: false; challenge: ChallengeInfo }

export const PASS_TTL_MS = 24 * 60 * 60 * 1000
export const CHALLENGE_TTL_MS = 5 * 60 * 1000
export const DEFAULT_POW_DIFFICULTY = 4

const enc = new TextEncoder()

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unb64url(s: string): Uint8Array | null {
  try {
    const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return b64url(new Uint8Array(sig))
}

export async function sha256Hex(data: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(data))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function signToken(secret: string, payload: Record<string, unknown>): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)))
  return body + '.' + (await hmac(secret, body))
}

export async function verifyToken(secret: string, token: string): Promise<Record<string, unknown> | null> {
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  if (sig !== (await hmac(secret, body))) return null
  const bytes = unb64url(body)
  if (!bytes) return null
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function randomSalt(): string {
  const a = new Uint8Array(16)
  crypto.getRandomValues(a)
  return Array.from(a).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function issueChallenge(
  secret: string,
  agentId: string,
  visitorId: string,
  ip: string,
  nowMs = Date.now(),
  difficulty = DEFAULT_POW_DIFFICULTY,
): Promise<ChallengeInfo> {
  const salt = randomSalt()
  const expires = nowMs + CHALLENGE_TTL_MS
  const d = Math.max(1, Math.min(6, Math.round(difficulty)))
  const token = await signToken(secret, { t: 'ch', a: agentId, v: visitorId, i: ip, s: salt, d, x: expires })
  return { algorithm: 'sha256', salt, difficulty: d, expires, token }
}

/** Пропустить по действующему pass или решению PoW; иначе — новый челлендж. */
export async function challengeGate(secret: string, input: ChallengeGateInput): Promise<ChallengeGateResult> {
  const now = input.nowMs ?? Date.now()
  const { agentId, visitorId, ip } = input
  // Без секрета или IP не блокируем (dev/тесты/нестандартная среда).
  if (!secret || !ip) return { ok: true }

  // 1. Действующий 24-часовой pass (из cookie или тела запроса).
  if (input.pass) {
    const p = await verifyToken(secret, input.pass)
    if (p && p.t === 'pass' && p.a === agentId && p.v === visitorId && p.i === ip && Number(p.x) > now) {
      return { ok: true }
    }
  }

  // 2. Решение PoW-челленджа → выдаём pass на 24 часа.
  const pow = input.pow
  if (pow && typeof pow.token === 'string') {
    const nonce = typeof pow.nonce === 'number' ? String(pow.nonce) : typeof pow.nonce === 'string' ? pow.nonce : ''
    if (/^\d{1,12}$/.test(nonce)) {
      const c = await verifyToken(secret, pow.token)
      if (c && c.t === 'ch' && c.a === agentId && c.v === visitorId && c.i === ip && Number(c.x) > now) {
        const hex = await sha256Hex(String(c.s) + ':' + nonce)
        const need = Math.max(1, Math.min(6, Number(c.d) || DEFAULT_POW_DIFFICULTY))
        if (hex.slice(0, need) === '0'.repeat(need)) {
          const passToken = await signToken(secret, { t: 'pass', a: agentId, v: visitorId, i: ip, x: now + PASS_TTL_MS })
          return { ok: true, passToken }
        }
      }
    }
  }

  // 3. Не прошёл — выдаём новый челлендж.
  return { ok: false, challenge: await issueChallenge(secret, agentId, visitorId, ip, now, input.difficulty) }
}
