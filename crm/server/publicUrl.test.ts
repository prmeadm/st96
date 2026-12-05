import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicOrigin, publicUrl } from './publicUrl.js'

const reqWith = (headers: Record<string, string> = {}) => new Request('https://st96.vercel.app/api/pay?action=start', { headers })

test('publicOrigin: служебный *.vercel.app не используется', () => {
  // За nginx/Vercel req.url приходит со служебным хостом — публичной ссылки с него быть не должно
  assert.equal(publicOrigin(reqWith()), 'https://st96.by')
})

test('publicOrigin: настоящий Host используется как есть', () => {
  assert.equal(publicOrigin(reqWith({ host: 'st96.by' })), 'https://st96.by')
  assert.equal(publicOrigin(reqWith({ 'x-forwarded-host': 'st96.by' })), 'https://st96.by')
})

test('publicOrigin: PUBLIC_SITE_URL важнее заголовков', () => {
  const prev = process.env.PUBLIC_SITE_URL
  process.env.PUBLIC_SITE_URL = 'https://st96.by/'
  try {
    assert.equal(publicOrigin(reqWith({ host: 'evil.example' })), 'https://st96.by')
  } finally {
    if (prev === undefined) delete process.env.PUBLIC_SITE_URL
    else process.env.PUBLIC_SITE_URL = prev
  }
})

test('publicUrl: абсолютная ссылка на боевом домене', () => {
  assert.equal(publicUrl(reqWith(), '/api/pay?action=return&id=1'), 'https://st96.by/api/pay?action=return&id=1')
})
