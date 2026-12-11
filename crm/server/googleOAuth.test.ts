import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  OAUTH_COOKIE,
  OAUTH_CALLBACK_PATH,
  buildGoogleAuthUrl,
  constantTimeEqual,
  decodeJwtPayload,
  googleCallback,
  googleConfig,
  pkcePair,
  safeRedirect,
  sha256Hex,
  startGoogleOAuth,
  type OAuthState,
} from './googleOAuth.js'
import { openJson, sealJson, parseCookies } from './authSession.js'

const b64u = (obj: unknown): string => Buffer.from(JSON.stringify(obj)).toString('base64url')

const idTokenWith = (claims: Record<string, unknown>): string =>
  `${b64u({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${b64u({ iss: 'https://accounts.google.com', aud: 'cid', exp: 9999999999, email: 'a@b.by', ...claims })}.sig`

const payload = {
  access_token: 'acc',
  refresh_token: 'ref',
  expires_at: 123,
  user: { id: 'u1', email: 'a@b.by' },
}

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void): Promise<void> {
  return (async () => {
    const prev = new Map<string, string | undefined>()
    for (const [k, v] of Object.entries(vars)) {
      prev.set(k, process.env[k])
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    try {
      await fn()
    } finally {
      for (const [k, v] of prev) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    }
  })()
}

const OAuthEnv = {
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'csec',
  GOOGLE_REDIRECT_URI: 'https://st96.by' + OAUTH_CALLBACK_PATH,
  SESSION_SECRET: 'test-secret',
  PUBLIC_SITE_URL: undefined,
}

test('safeRedirect: только относительный путь сайта', () => {
  assert.equal(safeRedirect('/cabinet?x=1'), '/cabinet?x=1')
  assert.equal(safeRedirect('/en/succes'), '/en/succes')
  assert.equal(safeRedirect(null), '/succes')
  assert.equal(safeRedirect(''), '/succes')
  assert.equal(safeRedirect('//evil.com'), '/succes')
  assert.equal(safeRedirect('https://evil.com'), '/succes')
  assert.equal(safeRedirect('/\\evil.com'), '/succes')
  assert.equal(safeRedirect('/path\r\nSet-Cookie: x=1'), '/succes')
  assert.equal(safeRedirect('/' + 'a'.repeat(600)), '/succes')
})

test('pkce: verifier 43 символа, challenge = S256', async () => {
  const { verifier, challenge } = await pkcePair()
  assert.equal(verifier.length, 43)
  assert.equal(challenge, b64uRaw(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
})

function b64uRaw(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString('base64url')
}

test('buildGoogleAuthUrl: корректные параметры авторизации', () => {
  const url = buildGoogleAuthUrl(
    { clientId: 'cid', clientSecret: 'csec', redirectUri: 'https://st96.by' + OAUTH_CALLBACK_PATH },
    { state: 'st', hashedNonce: 'ab12', challenge: 'ch' },
  )
  const u = new URL(url)
  assert.equal(u.origin, 'https://accounts.google.com')
  assert.equal(u.searchParams.get('client_id'), 'cid')
  assert.equal(u.searchParams.get('redirect_uri'), 'https://st96.by' + OAUTH_CALLBACK_PATH)
  assert.equal(u.searchParams.get('response_type'), 'code')
  assert.equal(u.searchParams.get('scope'), 'openid email profile')
  assert.equal(u.searchParams.get('state'), 'st')
  assert.equal(u.searchParams.get('nonce'), 'ab12')
  assert.equal(u.searchParams.get('code_challenge'), 'ch')
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(u.searchParams.get('prompt'), 'select_account')
})

test('startGoogleOAuth: редирект на Google + зашифрованная cookie состояния', async () => {
  await withEnv(OAuthEnv, async () => {
    const req = new Request('https://st96.by/api/auth?action=google&redirect=%2Fcabinet%3Fx%3D1')
    const res = await startGoogleOAuth(req, '/cabinet?x=1')
    assert.ok(res)
    assert.equal(res.status, 302)
    const loc = new URL(res.headers.get('Location')!)
    assert.equal(loc.origin, 'https://accounts.google.com')
    assert.equal(loc.searchParams.get('nonce')!.length, 64) // hex(sha256) = 64 символа
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith(OAUTH_COOKIE + '='))
    assert.ok(cookie)
    assert.match(cookie!, /HttpOnly/)
    assert.match(cookie!, /SameSite=Lax/)
    assert.match(cookie!, /Secure/)
    assert.match(cookie!, /Max-Age=600/)
    const value = parseCookies(cookie!.split(';')[0])[OAUTH_COOKIE]
    const st = await openJson<OAuthState>(decodeURIComponent(value))
    assert.ok(st)
    assert.equal(st.redirect, '/cabinet?x=1')
    assert.equal(st.verifier.length, 43)
  })
})

test('startGoogleOAuth: без GOOGLE_CLIENT_ID — fallback (null)', async () => {
  await withEnv({ ...OAuthEnv, GOOGLE_CLIENT_ID: undefined }, async () => {
    const req = new Request('https://st96.by/api/auth?action=google')
    assert.equal(await startGoogleOAuth(req, null), null)
  })
})

test('startGoogleOAuth: с www редиректит на канонический origin', async () => {
  await withEnv(OAuthEnv, async () => {
    const req = new Request('https://www.st96.by/api/auth?action=google&redirect=%2Fsucces', {
      headers: { host: 'www.st96.by' },
    })
    const res = await startGoogleOAuth(req, '/succes')
    assert.ok(res)
    assert.equal(res.headers.get('Location'), 'https://st96.by/api/auth?action=google&redirect=%2Fsucces')
  })
})

test('startGoogleOAuth: PUBLIC_SITE_URL не маскирует www → редирект на apex', async () => {
  await withEnv({ ...OAuthEnv, PUBLIC_SITE_URL: 'https://st96.by' }, async () => {
    const req = new Request('https://www.st96.by/api/auth?action=google&redirect=%2Fsucces', {
      headers: { host: 'www.st96.by' },
    })
    const res = await startGoogleOAuth(req, '/succes')
    assert.ok(res)
    assert.equal(res.headers.get('Location'), 'https://st96.by/api/auth?action=google&redirect=%2Fsucces')
  })
})

test('googleCallback: без cookie состояния → на страницу входа, cookie гасится', async () => {
  await withEnv(OAuthEnv, async () => {
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=x&state=y')
    const res = await googleCallback(req)
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('Location'), '/auth?error=google')
    assert.match(res.headers.getSetCookie().join('\n'), /Max-Age=0/)
  })
})

test('googleCallback: несовпадение state → отказ', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '/succes', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=x&state=WRONG', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req)
    assert.equal(res.headers.get('Location'), '/auth?error=google')
  })
})

test('googleCallback: истёкшее состояние → отказ', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '/succes', exp: Date.now() - 1000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=x&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req)
    assert.equal(res.headers.get('Location'), '/auth?error=google')
  })
})

test('googleCallback: error от Google → на страницу входа (это не сбой)', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '/en/succes', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?error=access_denied&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req)
    assert.equal(res.headers.get('Location'), '/en/auth?error=google')
  })
})

test('googleCallback: успех — сессия в cookie и возврат на сохранённый путь', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'rawnonce', verifier: 'verifier', redirect: '/cabinet?x=1', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=good&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const got: {
      exchanged?: { code: string; verifier: string }
      signedIn?: { token: string; nonce: string }
    } = {}
    const res = await googleCallback(req, {
      exchangeCode: async (a) => {
        got.exchanged = { code: a.code, verifier: a.verifier }
        return { idToken: idTokenWith({ email_verified: true }) }
      },
      signIn: async (token, nonce) => {
        got.signedIn = { token, nonce }
        return payload
      },
    })
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('Location'), '/cabinet?x=1')
    assert.deepEqual(got.exchanged, { code: 'good', verifier: 'verifier' })
    assert.equal(got.signedIn?.nonce, 'rawnonce')
    const setCookies = res.headers.getSetCookie()
    assert.ok(setCookies.some((c) => c.startsWith('st96_sid=')))
    assert.ok(setCookies.some((c) => c.startsWith(OAUTH_COOKIE + '=') && c.includes('Max-Age=0')))
  })
})

test('googleCallback: email_verified=false → отказ', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '/succes', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=good&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req, {
      exchangeCode: async () => ({ idToken: idTokenWith({ email_verified: false }) }),
      signIn: async () => payload,
    })
    assert.equal(res.headers.get('Location'), '/auth?error=google')
  })
})

test('googleCallback: чужой audience → отказ', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '/succes', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=good&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req, {
      exchangeCode: async () => ({ idToken: idTokenWith({ email_verified: true, aud: 'other-client' }) }),
      signIn: async () => payload,
    })
    assert.equal(res.headers.get('Location'), '/auth?error=google')
  })
})

test('googleCallback: открытый редирект из состояния → дефолт', async () => {
  await withEnv(OAuthEnv, async () => {
    const cookieVal = await sealJson({ state: 'abc', nonce: 'n', verifier: 'v', redirect: '//evil.com', exp: Date.now() + 60_000 } satisfies OAuthState)
    const req = new Request('https://st96.by' + OAUTH_CALLBACK_PATH + '?code=good&state=abc', {
      headers: { cookie: `${OAUTH_COOKIE}=${cookieVal}` },
    })
    const res = await googleCallback(req, {
      exchangeCode: async () => ({ idToken: idTokenWith({ email_verified: true }) }),
      signIn: async () => payload,
    })
    assert.equal(res.headers.get('Location'), '/succes')
  })
})

test('decodeJwtPayload: читает claims, портит мусор в null', () => {
  assert.equal(decodeJwtPayload(idTokenWith({ email: 'a@b.by' }))?.email, 'a@b.by')
  assert.equal(decodeJwtPayload('a.b'), null)
  assert.equal(decodeJwtPayload('notajwt'), null)
})

test('constantTimeEqual', () => {
  assert.ok(constantTimeEqual('abc', 'abc'))
  assert.ok(!constantTimeEqual('abc', 'abd'))
  assert.ok(!constantTimeEqual('abc', 'ab'))
})

test('googleConfig: требует client id/secret и валидный https redirect', async () => {
  await withEnv(OAuthEnv, async () => {
    const cfg = googleConfig()
    assert.equal(cfg?.clientId, 'cid')
    assert.equal(cfg?.redirectUri, 'https://st96.by' + OAUTH_CALLBACK_PATH)
  })
  await withEnv({ ...OAuthEnv, GOOGLE_CLIENT_SECRET: undefined }, async () => {
    assert.equal(googleConfig(), null)
  })
  // Без GOOGLE_REDIRECT_URI — фиксированный st96.by (не из заголовков запроса).
  await withEnv({ ...OAuthEnv, GOOGLE_REDIRECT_URI: undefined }, async () => {
    assert.equal(googleConfig()?.redirectUri, 'https://st96.by' + OAUTH_CALLBACK_PATH)
  })
})

test('sha256Hex: 64 hex символа', async () => {
  assert.match(await sha256Hex('x'), /^[0-9a-f]{64}$/)
})
