import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configKeys, openConfig, sanitizeConfig, sealConfig } from './paymentSecrets'

const SECRET = 'test-secret-for-unit-tests-0123456789'

test('paymentSecrets: боевые доступы шифруются и расшифровываются', async () => {
  const cfg = { api_login: 'ST96.BY-api', password: 'p@ss word', api_base_url: 'https://pay.example/payment/rest' }
  const sealed = await sealConfig(cfg, SECRET)
  assert.match(sealed, /^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/)
  assert.equal(sealed.includes('p@ss'), false, 'пароль не должен утекать в открытом виде')
  assert.deepEqual(await openConfig(sealed, SECRET), cfg)
})

test('paymentSecrets: другой ключ или порча данных → null', async () => {
  const sealed = await sealConfig({ api_login: 'a' }, SECRET)
  assert.equal(await openConfig(sealed, 'another-secret-which-is-different'), null)
  assert.equal(await openConfig(sealed.slice(0, -4) + 'AAAA', SECRET), null)
  assert.equal(await openConfig('', SECRET), null)
  assert.equal(await openConfig(null, SECRET), null)
  assert.equal(await openConfig('без точки', SECRET), null)
})

test('paymentSecrets: конфиг чистится от мусора и переполнения', () => {
  const cfg = sanitizeConfig({
    api_login: '  login  ',
    bad_key: 'ok',
    'bad-key': 'x',
    'bad key': 'x',
    'UPPER': 'x',
    '1digit': 'x',
    n: 5,
    nul: 'a\u0000b',
    '': 'x',
    password: 'x'.repeat(900),
  })
  assert.deepEqual(Object.keys(cfg).sort(), ['api_login', 'bad_key', 'nul', 'password'])
  assert.equal(cfg.api_login, 'login')
  assert.equal(cfg.nul, 'ab')
  assert.equal(cfg.password.length, 400)
  assert.deepEqual(sanitizeConfig(null), {})
  assert.deepEqual(sanitizeConfig([]), {})
  assert.deepEqual(sanitizeConfig('строка'), {})
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['k' + i, 'v']))
  assert.equal(Object.keys(sanitizeConfig(many)).length, 12)
  assert.deepEqual(configKeys({ b: 'x', a: 'y' }), ['a', 'b'])
})