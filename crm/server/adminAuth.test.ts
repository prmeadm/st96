import assert from 'node:assert/strict'
import test from 'node:test'
import { aalOfToken } from './adminAuth.js'

const jwt = (payload: Record<string, unknown>) => 'x.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.y'

test('уровень assurance из JWT: aal1/aal2, мусор и пустой токен не ломают проверку', () => {
  assert.equal(aalOfToken(jwt({ aal: 'aal1' })), 'aal1')
  assert.equal(aalOfToken(jwt({ aal: 'aal2' })), 'aal2')
  assert.equal(aalOfToken(jwt({ sub: 'u1' })), null)
  assert.equal(aalOfToken('not-a-jwt'), null)
  assert.equal(aalOfToken(''), null)
})
