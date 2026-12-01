import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CABINET_TABS, parseActions } from '../../API-ST96/handlers/sale-agent'

test('кабинет: ссылка на раздел проходит валидацию', () => {
  for (const tab of CABINET_TABS) {
    const acts = parseActions([{ type: 'navigate', path: '/cabinet#cabinet-' + tab }], '/')
    assert.deepEqual(acts, [{ type: 'navigate', path: '/cabinet#cabinet-' + tab }])
  }
  const en = parseActions([{ type: 'navigate', path: '/en/cabinet#cabinet-documents' }], '/en')
  assert.deepEqual(en[0], { type: 'navigate', path: '/en/cabinet#cabinet-documents' })
})

test('кабинет: чужие якоря и мусор не проходят', () => {
  for (const bad of [
    '/cabinet#cabinet-hacks',
    '/cabinet#documents',
    '/cabinet#cabinet-documents?x=1',
    '/cabinet#cabinet-',
    '/admin#cabinet-documents',
    '/cabinet#cabinet-documents/extra',
  ]) {
    assert.deepEqual(parseActions([{ type: 'navigate', path: bad }], '/'), [], bad)
  }
})

test('кабинет: список разделов совпадает в Rust-ядре и TS-прокси', () => {
  const rust = readFileSync(new URL('../../api/agent-core.rs', import.meta.url), 'utf8')
  const line = rust.split('\n').find((l) => l.includes('const CABINET_TABS'))
  assert.ok(line, 'CABINET_TABS не найден в api/agent-core.rs')
  const tabs = [...line.matchAll(/"([a-z]+)"/g)].map((m) => m[1])
  assert.deepEqual([...CABINET_TABS], tabs)
})