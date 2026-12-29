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

test('зависшая первая модель не съедает весь срок: запасная успевает ответить', async () => {
  const real = globalThis.fetch
  const seen: string[] = []
  globalThis.fetch = ((_: unknown, init?: RequestInit) => {
    const model = String((JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '')
    seen.push(model)
    if (model === 'a') return new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', models: ['a', 'b'], deadlineMs: 2500 })
    const t0 = Date.now()
    assert.equal(await llm({ system: 's', user: 'u' }), 'ok')
    assert.deepEqual(seen, ['a', 'b'], 'после таймаута первой модели пробуется вторая')
    assert.ok(Date.now() - t0 < 2300, 'укладывается в общий срок')
  } finally {
    globalThis.fetch = real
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

test('последней модели хватает срока: фолбэк не умирает на 1.5 секунде (29.12)', async () => {
  const real = globalThis.fetch
  const seen: string[] = []
  globalThis.fetch = ((_: unknown, init?: RequestInit) => {
    const model = String((JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '')
    seen.push(model)
    if (model === 'c') return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    return new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))
  }) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', models: ['a', 'b', 'c'], deadlineMs: 4500 })
    assert.equal(await llm({ system: 's', user: 'u' }), 'ok')
    assert.deepEqual(seen, ['a', 'b', 'c'], 'доходим до последней модели')
  } finally {
    globalThis.fetch = real
  }
})

test('429 на одной модели не обрывает цепочку: пробуем следующую', async () => {
  const real = globalThis.fetch
  const seen: string[] = []
  globalThis.fetch = ((_: unknown, init?: RequestInit) => {
    const model = String((JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '')
    seen.push(model)
    if (model === 'a') return Promise.resolve(new Response('{"error":{"message":"quota"}}', { status: 429, headers: { 'Content-Type': 'application/json' } }))
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }) as typeof fetch
  try {
    const llm = openAiCompatible({ apiKey: 'k', models: ['a', 'b'], deadlineMs: 10_000 })
    assert.equal(await llm({ system: 's', user: 'u' }), 'ok')
    assert.deepEqual(seen, ['a', 'b'])
  } finally {
    globalThis.fetch = real
  }
})
