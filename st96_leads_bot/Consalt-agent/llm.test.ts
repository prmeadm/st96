import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LlmError, openAiCompatible } from './llm'

test('общий срок обращений к модели: зависший ответ даёт понятную ошибку, а не долгое ожидание', async () => {
  const real = globalThis.fetch
  let calls = 0
  const keepAlive = setInterval(() => undefined, 50) // таймер AbortSignal.timeout не держит цикл событий
  globalThis.fetch = ((_: unknown, init?: RequestInit) => {
    calls++
    return new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))
  }) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', models: ['a', 'b', 'c'], deadlineMs: 1700 })
    const t0 = Date.now()
    await assert.rejects(llm({ system: 's', user: 'u' }), LlmError)
    assert.ok(Date.now() - t0 < 4000, 'должно уложиться в общий срок')
    assert.equal(calls, 1, 'после исчерпания срока новые обращения не начинаются')
  } finally {
    globalThis.fetch = real
    clearInterval(keepAlive)
  }
})

test('ответ с content: null и текстом в reasoning_content не теряется (OpenCode Go)', async () => {
  const real = globalThis.fetch
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: null, reasoning_content: 'текст' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', model: 'm' })
    assert.equal(await llm({ system: 's', user: 'u' }), 'текст')
  } finally {
    globalThis.fetch = real
  }
})

test('обычный content по-прежнему приоритетнее reasoning_content', async () => {
  const real = globalThis.fetch
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: 'ответ', reasoning_content: 'размышление' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', model: 'm' })
    assert.equal(await llm({ system: 's', user: 'u' }), 'ответ')
  } finally {
    globalThis.fetch = real
  }
})
