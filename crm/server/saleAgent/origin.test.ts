import assert from 'node:assert/strict'
import { test } from 'node:test'
import { originAllowed } from './origin'

test('домен клиента пускается, чужой — нет', () => {
  assert.equal(originAllowed('https://example.by', 'https://example.by'), true)
  assert.equal(originAllowed('https://www.example.by', 'https://example.by'), true)
  assert.equal(originAllowed('https://example.by', 'https://shop.example.by'), true)
  assert.equal(originAllowed('https://example.by', 'https://evil.com'), false)
  assert.equal(originAllowed('https://example.by', 'https://example.by.evil.com'), false)
  assert.equal(originAllowed('https://example.by', 'https://notexample.by'), false)
})

test('без адреса сайта виджет не работает (строгий режим)', () => {
  assert.equal(originAllowed(null, 'https://example.by'), false)
  assert.equal(originAllowed('', 'https://example.by'), false)
  assert.equal(originAllowed('  ', 'https://example.by'), false)
})

test('без Origin (curl, серверный вызов) — отказ', () => {
  assert.equal(originAllowed('https://example.by', null), false)
  assert.equal(originAllowed('https://example.by', 'null'), false)
  assert.equal(originAllowed('https://example.by', ''), false)
})

test('свой домен st96.by разрешён всегда — демо и проверка установки', () => {
  assert.equal(originAllowed('https://example.by', 'https://st96.by'), true)
  assert.equal(originAllowed(null, 'https://st96.by'), false)
})
