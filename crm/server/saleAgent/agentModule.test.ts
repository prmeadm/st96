// Юнит-тесты чистых частей модуля Sale AI-агента: настройки, промпт, санитайзинг, ошибки рантайма.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chargeCredits } from './balance.js'
import { chat } from './chat.js'
import { sanitizeMeta } from './errors.js'
import { buildChips, buildSystemPrompt, buildTranscript } from './knowledge.js'
import {
  embedSnippet,
  installInstructions,
  maskKey,
  maskTail,
  normalizeConfig,
  normalizeDelivery,
  normalizeLimits,
  normalizeSiteUrl,
  platformOptions,
  productStatus,
  readiness,
} from './settings.js'

const db0 = {} as never

test('normalizeConfig: дефолты, валидация тона, внешнего вида и языка', () => {
  const cfg = normalizeConfig(null)
  assert.equal(cfg.name, 'AI-агент')
  assert.equal(cfg.tone, 'friendly')
  assert.equal(cfg.lang, 'ru')
  assert.equal(cfg.position, 'right')
  assert.equal(cfg.appearance.mascot, 'acid')
  assert.deepEqual(cfg.appearance.accessories, [])
  assert.equal(cfg.accent, '#d8ff3f')

  const bad = normalizeConfig({ tone: 'hacker', accent: 'red', lang: 'de', position: 'top' })
  assert.equal(bad.tone, 'friendly')
  assert.equal(bad.accent, cfg.accent)
  assert.equal(bad.lang, 'ru')
  assert.equal(bad.position, 'right')

  const ok = normalizeConfig({ name: '  Помощник  ', tone: 'sales', accent: '#123ABC', lang: 'en', position: 'left', greeting: 'Привет' })
  assert.equal(ok.name, 'Помощник')
  assert.equal(ok.tone, 'sales')
  // произвольный цвет больше не хранится: неизвестный акцент → тема acid
  assert.equal(ok.accent, '#d8ff3f')
  assert.equal(ok.lang, 'en')
  assert.equal(ok.position, 'left')
  assert.equal(ok.greeting, 'Привет')

  // старый accent из палитры конвертируется в тему чата
  const legacy = normalizeConfig({ accent: '#FF5FA8' })
  assert.equal(legacy.appearance.chat, 'pink')
  assert.equal(legacy.accent, '#ff5fa8')

  // новый формат: тема чата задаёт акцент, наборы продукта ограничивают выбор
  const themed = normalizeConfig(
    { appearance: { mascot: 'violet', accessories: ['scarf', 'glasses', 'scarf'], accessory_color: 'ink', chat: 'violet', position: 'left' } },
    null,
    { mascot: ['acid', 'violet'], accessories: ['scarf'], accessory_colors: ['pink', 'ink'], chat: ['acid', 'violet'], positions: ['right', 'left'] },
  )
  assert.equal(themed.appearance.mascot, 'violet')
  assert.deepEqual(themed.appearance.accessories, ['scarf'])
  assert.equal(themed.appearance.accessory_color, 'ink')
  assert.equal(themed.appearance.chat, 'violet')
  assert.equal(themed.accent, '#8b6bff')
  assert.equal(themed.position, 'left')

  // значение вне предложенного набора отбрасывается в первый допустимый
  const clamped = normalizeConfig(
    { appearance: { mascot: 'ink', accessories: ['earrings'], accessory_color: 'paper', chat: 'pink', position: 'left' } },
    null,
    { mascot: ['acid'], accessories: ['scarf'], accessory_colors: ['pink'], chat: ['acid'], positions: ['right'] },
  )
  assert.equal(clamped.appearance.mascot, 'acid')
  assert.deepEqual(clamped.appearance.accessories, [])
  assert.equal(clamped.appearance.accessory_color, 'pink')
  assert.equal(clamped.appearance.chat, 'acid')
  assert.equal(clamped.position, 'right')
})

test('normalizeConfig: предыдущие значения сохраняются, пустые строки — нет', () => {
  const prev = { name: 'Старый', greeting: 'Здравствуйте!' }
  const next = normalizeConfig({ name: '   ' }, prev)
  assert.equal(next.name, 'AI-агент')
  assert.equal(next.greeting, 'Здравствуйте!')
})

test('normalizeConfig: технология продаж (платформа, методика, персона, настойчивость, глубина, запреты)', () => {
  const d = normalizeConfig(null)
  assert.equal(d.platform, 'custom')
  assert.equal(d.methodology, 'consultative')
  assert.equal(d.persona, 'friendly')
  assert.equal(d.persistence, 5)
  assert.equal(d.depth, 'balanced')
  assert.deepEqual(d.forbidden, [])
  assert.equal(d.custom_prompt, null)

  const ok = normalizeConfig({
    platform: 'wordpress',
    methodology: 'spin',
    persona: 'business',
    persistence: 9,
    depth: 'deep',
    forbidden: ['не обещать скидку', 'не обещать скидку', 'не упоминать бренды'],
    custom_prompt: '  Веди по шагам.  ',
  })
  assert.equal(ok.platform, 'wordpress')
  assert.equal(ok.methodology, 'spin')
  assert.equal(ok.persona, 'business')
  assert.equal(ok.persistence, 9)
  assert.equal(ok.depth, 'deep')
  assert.deepEqual(ok.forbidden, ['не обещать скидку', 'не упоминать бренды'])
  assert.equal(ok.custom_prompt, 'Веди по шагам.')

  const bad = normalizeConfig({
    platform: 'wix',
    methodology: 'hypnosis',
    persona: 'robot',
    persistence: 999,
    depth: 'infinite',
    forbidden: 'not-array',
    custom_prompt: 'x'.repeat(5000),
  })
  assert.equal(bad.platform, 'custom')
  assert.equal(bad.methodology, 'consultative')
  assert.equal(bad.persona, 'friendly')
  assert.equal(bad.persistence, 10)
  assert.equal(bad.depth, 'balanced')
  assert.deepEqual(bad.forbidden, [])
  assert.ok((bad.custom_prompt ?? '').length <= 2000)
})

test('platformOptions и installInstructions: инструкция подстраивается под платформу и язык', () => {
  const ru = platformOptions('ru')
  assert.equal(ru.length, 4)
  assert.equal(ru[0].key, 'custom')
  assert.ok(ru.some((p) => p.key === 'tilda'))

  const custom = installInstructions('custom', 'ru')
  const tilda = installInstructions('tilda', 'ru')
  const en = installInstructions('wordpress', 'en')
  assert.ok(custom.length > 0)
  assert.ok(tilda.some((s) => s.includes('T123')))
  assert.ok(en.some((s) => /wordpress|plugin/i.test(s)))
})

test('normalizeSiteUrl: только http(s), без мусора', () => {
  assert.equal(normalizeSiteUrl('client.by'), 'https://client.by')
  assert.equal(normalizeSiteUrl(' https://client.by/path '), 'https://client.by/path')
  assert.equal(normalizeSiteUrl('javascript:alert(1)'), null)
  assert.equal(normalizeSiteUrl(''), null)
  assert.equal(normalizeSiteUrl(null), null)
})

test('normalizeDelivery: адреса фильтруются, лимит 5, канал без адреса выключается', () => {
  const d = normalizeDelivery({
    email: { enabled: true, addresses: ['a@b.by', 'bad', 'a@b.by', 'c@d.com', 'e@f.ru', 'g@h.by', 'i@j.by', 'k@l.by'] },
  })
  assert.equal(d.email.addresses.length, 5)
  assert.ok(d.email.addresses.includes('a@b.by'))
  assert.ok(!d.email.addresses.includes('bad'))
  assert.equal(d.email.enabled, true)

  const empty = normalizeDelivery({ email: { enabled: true, addresses: ['bad'] } })
  assert.equal(empty.email.enabled, false)

  const tg = normalizeDelivery({ telegram: { enabled: true, chat_id: '-1001234567890', thread_id: '42' } })
  assert.equal(tg.telegram.chat_id, '-1001234567890')
  assert.equal(tg.telegram.thread_id, '42')

  const badTg = normalizeDelivery({ telegram: { enabled: true, chat_id: 'hello' } })
  assert.equal(badTg.telegram.chat_id, null)

  const hook = normalizeDelivery({ webhook: { enabled: true, url: 'http://insecure.example/hook' } })
  assert.equal(hook.webhook.enabled, false)
})

test('normalizeDelivery: prev сохраняется, точечное обновление не сбрасывает остальное', () => {
  const prev = normalizeDelivery({ email: { enabled: true, addresses: ['a@b.by'] }, telegram: { enabled: true, chat_id: '123456' } })
  const next = normalizeDelivery({ email: { addresses: ['new@b.by'] } }, prev)
  assert.deepEqual(next.email.addresses, ['new@b.by'])
  assert.equal(next.email.enabled, true)
  assert.equal(next.telegram.chat_id, '123456')
})

test('normalizeLimits: в допустимых границах', () => {
  assert.deepEqual(normalizeLimits(null), { messages_per_min: 20, credits_per_message: 1, ip_messages_per_min: 15, ip_messages_per_day: 200 })
  assert.deepEqual(normalizeLimits({ messages_per_min: 0, credits_per_message: 0 }), { messages_per_min: 1, credits_per_message: 1, ip_messages_per_min: 15, ip_messages_per_day: 200 })
  assert.deepEqual(normalizeLimits({ messages_per_min: 999, credits_per_message: 99 }), { messages_per_min: 120, credits_per_message: 10, ip_messages_per_min: 15, ip_messages_per_day: 200 })
  assert.deepEqual(normalizeLimits({ ip_messages_per_min: 0, ip_messages_per_day: 0 }), { messages_per_min: 20, credits_per_message: 1, ip_messages_per_min: 1, ip_messages_per_day: 1 })
  assert.deepEqual(normalizeLimits({ ip_messages_per_min: 999, ip_messages_per_day: 999999 }), { messages_per_min: 20, credits_per_message: 1, ip_messages_per_min: 120, ip_messages_per_day: 10000 })
})

test('embedSnippet и maskKey: без утечки полного ключа', () => {
  const key = 'sa_' + 'a'.repeat(32)
  const snippet = embedSnippet(key, 'ru')
  assert.ok(snippet.includes('https://st96.by/embed/sale-agent.js'))
  assert.ok(snippet.includes('data-agent-key="' + key + '"'))
  assert.ok(snippet.includes('data-lang="ru"'))
  assert.ok(snippet.endsWith('defer></script>'))
  assert.ok(!maskKey(key).includes(key))
  assert.ok(maskKey(key).startsWith('sa_aaa'))
  assert.equal(maskKey(null), '—')
})

test('readiness: установка, доставка, база знаний', () => {
  assert.deepEqual(readiness({}), { install: false, delivery: false, knowledge: false })
  assert.equal(readiness({ last_seen_at: new Date().toISOString() }).install, true)
  assert.equal(readiness({ delivery: { email: { enabled: true, addresses: ['a@b.by'] } } }).delivery, true)
  assert.equal(readiness({ delivery: { email: { enabled: false, addresses: ['a@b.by'] } } }).delivery, false)
  assert.equal(readiness({ delivery: { telegram: { enabled: true, chat_id: '123' } } }).delivery, true)
  assert.equal(readiness({ knowledge_text: 'x'.repeat(200) }).knowledge, true)
  assert.equal(readiness({ knowledge_text: 'x'.repeat(199) }).knowledge, false)
  assert.equal(readiness({}, 3).knowledge, true)
})

test('productStatus: пауза важнее периода, без периода — expired', () => {
  assert.equal(productStatus({ status: 'paused' }, true), 'paused')
  assert.equal(productStatus({ status: 'paused' }, false), 'paused')
  assert.equal(productStatus({ status: 'active' }, false), 'expired')
  assert.equal(productStatus({ status: 'active' }, true), 'active')
  assert.equal(productStatus({ status: 'draft' }, true, false), 'draft')
})

test('productStatus: активен = есть период и продукт готов, без ручной активации админом', () => {
  // status в БД хранит только паузу: «черновик» после оплаты сам становится активным, когда готов
  assert.equal(productStatus({ status: 'draft' }, true, true), 'active')
  assert.equal(productStatus({ status: 'draft' }, true, false), 'draft')
  assert.equal(productStatus({ status: 'draft' }, false, true), 'expired')
  assert.equal(productStatus({ status: 'paused' }, true, true), 'paused')
})

test('buildSystemPrompt: правила, компания и база знаний', () => {
  const prompt = buildSystemPrompt(
    { name: 'AI-агент', site_url: 'https://client.by', config: { tone: 'expert', lang: 'ru' }, client_name: 'ООО Ромашка' },
    [{ kind: 'product', title: 'Стол', description: 'Дубовый стол', price: '500', currency: 'BYN', url: null, availability: 'в наличии', category: 'Мебель' }],
  )
  assert.ok(prompt.includes('ООО Ромашка'))
  assert.ok(prompt.includes('expert') === false)
  assert.ok(prompt.includes('эксперт'))
  assert.ok(prompt.includes('База знаний'))
  assert.ok(prompt.includes('Стол'))
  assert.ok(prompt.includes('не ST96') || prompt.includes('Не упоминай ST96'))
  assert.ok(prompt.length < 12000)
})

test('buildSystemPrompt: пустая база знаний даёт запрет на цены', () => {
  const prompt = buildSystemPrompt({ name: 'Агент' }, [])
  assert.ok(prompt.includes('База знаний пока пуста'))
  assert.ok(prompt.includes('не называй конкретные цены'))
})

test('buildSystemPrompt: технология продаж попадает в промпт (методика, персона, запреты, свой промпт)', () => {
  const prompt = buildSystemPrompt(
    {
      name: 'Помощник',
      config: {
        methodology: 'spin',
        persona: 'premium',
        persistence: 8,
        depth: 'quick_lead',
        forbidden: ['не обещать скидку'],
        custom_prompt: 'Всегда здоровайся по имени.',
      },
    },
    [],
  )
  assert.ok(prompt.includes('SPIN'))
  assert.ok(prompt.includes('премиальный'))
  assert.ok(prompt.includes('8 из 10'))
  assert.ok(prompt.includes('быстрый лид'))
  assert.ok(prompt.includes('не обещать скидку'))
  assert.ok(prompt.includes('Всегда здоровайся по имени.'))
})

test('buildTranscript: только последние 12 реплик, с ролями, обрезка', () => {
  const msgs = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: 'm' + i }))
  const t = buildTranscript([...msgs, { role: 'system', content: 'секрет' }])
  const lines = t.split('\n')
  assert.equal(lines.length, 12)
  assert.ok(!t.includes('секрет'))
  assert.ok(t.startsWith('Клиент: m8'))
  assert.ok(buildTranscript([{ role: 'user', content: 'x'.repeat(5000) }]).length <= 1220)
})

test('buildChips: не больше четырёх, язык переключается', () => {
  const rows = [{ kind: 'product', title: 'Стол', description: null, price: null, currency: null, url: null, availability: null, category: null }]
  const ru = buildChips(rows, 'ru')
  const en = buildChips(rows, 'en')
  assert.ok(ru.length <= 4)
  assert.ok(en.length <= 4)
  assert.notDeepEqual(ru, en)
})

test('sanitizeMeta: ограничивает ключи, длины и убирает секреты из строк', () => {
  const meta = sanitizeMeta({
    a: 'x'.repeat(1000),
    b: 'https://api.telegram.org/bot123456:AAHsecretTokenValue1234567890/sendMessage',
    c: 5,
    d: null,
    e: ['x', 'y'],
  })
  assert.ok(String(meta.a).length <= 500)
  assert.ok(!String(meta.b).includes('AAHsecret'))
  assert.equal(meta.c, 5)
  assert.equal(meta.d, null)
  assert.deepEqual(meta.e, ['x', 'y'])
})

test('chat: приостановленный агент не вызывает БД и не тратит кредиты', async () => {
  const res = await chat(db0, { id: 'a', client_id: 'c', project_id: null, status: 'paused' } as never, {
    visitor_id: 'v1', conversation_id: null, page: null, messages: [{ role: 'user', content: 'привет' }],
  })
  assert.ok('code' in res)
  assert.equal(res.code, 'agent_paused')
})

test('chat: без активного периода — insufficient_credits, LLM не вызывается', async () => {
  const res = await chat(db0, { id: 'a', client_id: 'c', project_id: null, status: 'active' } as never, {
    visitor_id: 'v1', conversation_id: null, page: null, messages: [{ role: 'user', content: 'привет' }],
  })
  assert.ok('code' in res)
  assert.equal(res.code, 'insufficient_credits')
  assert.equal(res.status, 402)
})

test('chargeCredits: ошибка RPC не бросает исключение', async () => {
  const res = await chargeCredits({ rpc: async () => ({ data: null, error: { message: 'boom' } }) } as never, 'a', 1)
  assert.equal(res.ok, false)
  assert.equal(res.ok === false ? res.error : '', 'rpc_failed')
})

test('normalizeConfig: llm_model — auto/каталог Google/custom сохраняются, неизвестные → auto', () => {
  assert.equal(normalizeConfig({}).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'auto' }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'gemini-3.6-flash' }).llm_model, 'gemini-3.6-flash')
  assert.equal(normalizeConfig({ llm_model: 'custom:abc123' }).llm_model, 'custom:abc123')
  assert.equal(normalizeConfig({ llm_model: 'hack-model' }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: '' }).llm_model, 'auto')
  // пустое значение не стирает прежний выбор при сохранении других полей
  assert.equal(normalizeConfig({ tone: 'sales' }, normalizeConfig({ llm_model: 'gemini-3.8-flash' })).llm_model, 'gemini-3.8-flash')
  assert.equal(normalizeConfig({ llm_model: undefined }, normalizeConfig({ llm_model: 'gemini-3.8-flash' })).llm_model, 'gemini-3.8-flash')
})

/** db-заглушка: только чтение app_settings по ключу. */
const dbSettings = (rows: Record<string, unknown>) => ({
  from: (table: string) => ({
    select: () => ({
      eq: (_col: string, key: string) => ({
        maybeSingle: async () => ({ data: table === 'app_settings' && key in rows ? { value: rows[key] } : null }),
      }),
    }),
  }),
}) as never

test('resolveChatLlm: без LLM_API_KEY — ошибка; свой выбор (custom) строго сам по себе; удалённая своя модель → фолбэк на Google', async () => {
  const { resolveChatLlm } = await import('./chat.js')
  const realKey = process.env.LLM_API_KEY
  const realX = process.env.LLM_KEY_TESTX
  delete process.env.LLM_API_KEY
  delete process.env.LLM_KEY_TESTX
  try {
    const noKey = await resolveChatLlm(dbSettings({}), 'auto', () => {})
    assert.ok('error' in noKey)

    // custom выбран и есть в списке, но ключ не задан → фолбэк с пояснением (ключ Google есть)
    process.env.LLM_API_KEY = 'k'
    const noCustomKey = await resolveChatLlm(dbSettings({ llm_custom_models: JSON.stringify([{ id: 'custom:x1', name: 'X', baseUrl: 'https://x.api/v1', model: 'm', keyEnv: 'LLM_KEY_TESTX' }]) }), 'custom:x1', () => {})
    assert.ok('note' in noCustomKey && !!noCustomKey.note)
    assert.ok('llm' in noCustomKey)

    // custom выбран, но удалён из списка → фолбэк с пояснением
    const removed = await resolveChatLlm(dbSettings({}), 'custom:gone', () => {})
    assert.ok('note' in removed && /удалена/.test(removed.note!))

    // custom выбран, ключ задан → строгая модель без фолбэка
    process.env.LLM_KEY_TESTX = 'k2'
    const strict = await resolveChatLlm(dbSettings({ llm_custom_models: JSON.stringify([{ id: 'custom:x1', name: 'X', baseUrl: 'https://x.api/v1', model: 'm', keyEnv: 'LLM_KEY_TESTX' }]) }), 'custom:x1', () => {})
    assert.ok('llm' in strict && !('note' in strict))
  } finally {
    if (realKey === undefined) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = realKey
    if (realX === undefined) delete process.env.LLM_KEY_TESTX; else process.env.LLM_KEY_TESTX = realX
  }
})

test('normalizeConfig: OpenCode-модели, «client» и llm_client сохраняются, мусор отбрасывается', () => {
  assert.equal(normalizeConfig({ llm_model: 'opencode:glm-5.3' }).llm_model, 'opencode:glm-5.3')
  assert.equal(normalizeConfig({ llm_model: 'opencode:deepseek-v4.1-flash' }).llm_model, 'opencode:deepseek-v4.1-flash')
  assert.equal(normalizeConfig({ llm_model: 'client' }).llm_model, 'client')
  assert.equal(normalizeConfig({ llm_model: 'opencode:' }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'opencode:модель' }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'opencode:' + 'x'.repeat(120) }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'client-other' }).llm_model, 'auto')
  assert.equal(normalizeConfig({ llm_model: 'Client' }).llm_model, 'auto')

  const client = normalizeConfig({ llm_model: 'client', llm_client: { baseUrl: 'https://api.example.com/v1/', model: 'gpt-4o-mini' } })
  assert.deepEqual(client.llm_client, { baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini' })
  assert.equal(normalizeConfig({ llm_client: { baseUrl: 'http://api.example.com/v1', model: 'm' } }).llm_client, null)
  assert.equal(normalizeConfig({ llm_client: { baseUrl: 'https://user:pass@api.example.com/v1', model: 'm' } }).llm_client, null)
  assert.equal(normalizeConfig({ llm_client: { baseUrl: 'https://localhost/v1', model: 'm' } }).llm_client, null)
  assert.equal(normalizeConfig({ llm_client: { baseUrl: 'https://api.example.com/v1', model: 'плохая модель' } }).llm_client, null)

  // невалидное значение не стирает прежний валидный llm_client
  const prev = normalizeConfig({ llm_model: 'client', llm_client: { baseUrl: 'https://api.example.com/v1', model: 'm1' } })
  assert.deepEqual(normalizeConfig({ llm_client: { baseUrl: 'http://insecure/v1', model: 'm2' } }, prev).llm_client, { baseUrl: 'https://api.example.com/v1', model: 'm1' })
  // поле не передано — прежние адрес и модель сохраняются
  assert.deepEqual(normalizeConfig({ tone: 'sales' }, prev).llm_client, { baseUrl: 'https://api.example.com/v1', model: 'm1' })
})

test('maskTail: наружу отдаются только последние 4 знака ключа', () => {
  assert.equal(maskTail('sk-client-1234567890abcd'), '***abcd')
  assert.equal(maskTail('abcd'), '***abcd')
  assert.ok(!maskTail('supersecretkey12345678').includes('supersecret'))
})

test('resolveChatLlm: OpenCode Go на ключе владельца, своя модель клиента на ключе клиента, ошибки без ключей', async () => {
  const { resolveChatLlm } = await import('./chat.js')
  const { sealConfig } = await import('../paymentSecrets.js')
  const names = ['LLM_API_KEY', 'LLM_MODEL', 'OPENCODE_API_KEY', 'LLM_KEY_OPENCODE', 'AGENT_SECRET', 'PAYMENTS_SECRET']
  const saved = Object.fromEntries(names.map((n) => [n, process.env[n]]))
  for (const n of names) delete process.env[n]
  try {
    // opencode: без ключей — честная ошибка
    const noKey = await resolveChatLlm(dbSettings({}), 'opencode:glm-5.3', () => {})
    assert.ok('error' in noKey && /OPENCODE_API_KEY/.test(noKey.error))

    // opencode: ключ владельца из окружения — без фолбэков
    process.env.OPENCODE_API_KEY = 'oc-test-owner-key'
    const ownerKey = await resolveChatLlm(dbSettings({}), 'opencode:glm-5.3', () => {})
    assert.ok('llm' in ownerKey && !('note' in ownerKey))
    delete process.env.OPENCODE_API_KEY

    // 'client' без llm_client и без ключа — понятные ошибки
    process.env.AGENT_SECRET = 'agent-secret-for-tests'
    const sealed = await sealConfig({ value: 'sk-client-1234567890abcdef' }, process.env.AGENT_SECRET)
    const noClientCfg = await resolveChatLlm(dbSettings({}), 'client', () => {})
    assert.ok('error' in noClientCfg && /не настроена/.test(noClientCfg.error))
    const noClientKey = await resolveChatLlm(dbSettings({}), 'client', () => {}, null, { baseUrl: 'https://api.example.com/v1', model: 'm1' })
    assert.ok('error' in noClientKey && /Ключ клиента/.test(noClientKey.error))

    // 'client' с запечатанным ключом клиента — работает на ключе клиента
    const clientLlm = await resolveChatLlm(dbSettings({}), 'client', () => {}, { llm_api_key: sealed }, { baseUrl: 'https://api.example.com/v1', model: 'm1' })
    assert.ok('llm' in clientLlm && !('note' in clientLlm))

    // opencode: с ключом клиента работает на его аккаунте даже без ключа владельца
    const opencodeClient = await resolveChatLlm(dbSettings({}), 'opencode:glm-5.3', () => {}, { llm_api_key: sealed })
    assert.ok('llm' in opencodeClient && !('note' in opencodeClient))

    // custom: с ключом клиента — строгая модель на ключе клиента
    const customDb = dbSettings({ llm_custom_models: JSON.stringify([{ id: 'custom:x1', name: 'X', baseUrl: 'https://x.api/v1', model: 'm', keyEnv: 'LLM_KEY_TESTX' }]) })
    const customClient = await resolveChatLlm(customDb, 'custom:x1', () => {}, { llm_api_key: sealed })
    assert.ok('llm' in customClient && !('note' in customClient))
  } finally {
    for (const n of names) {
      if (saved[n] === undefined) delete process.env[n]
      else process.env[n] = saved[n]
    }
  }
})

test('resolveChatLlm: по умолчанию DeepSeek V4.1 Flash (OpenCode Go, reasoning_effort=low, заголовок сессии)', async () => {
  const { resolveChatLlm } = await import('./chat.js')
  const names = ['LLM_API_KEY', 'LLM_MODEL', 'OPENCODE_API_KEY', 'LLM_KEY_OPENCODE']
  const saved = Object.fromEntries(names.map((n) => [n, process.env[n]]))
  const realFetch = globalThis.fetch
  const seen: { url: string; model?: string; effort?: string; session?: string }[] = []
  for (const n of names) delete process.env[n]
  process.env.OPENCODE_API_KEY = 'oc-test-default'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string; reasoning_effort?: string }
    const h = init?.headers as Record<string, string> | undefined
    seen.push({ url: String(url), model: body.model, effort: body.reasoning_effort, session: h?.['x-opencode-session'] })
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  try {
    for (const m of [undefined, 'auto']) {
      const r = await resolveChatLlm(dbSettings({}), m, () => {}, null, null, 'conv-test-1')
      assert.ok('llm' in r && !('note' in r), 'модель по умолчанию доступна')
      assert.equal(await (r as { llm: (a: { system: string; user: string }) => Promise<string> }).llm({ system: 's', user: 'u' }), 'ok')
    }
    assert.equal(seen.length, 2)
    for (const s of seen) {
      assert.match(s.url, /opencode\.ai\/inference\/go\/openai\/v1\/chat\/completions/)
      assert.equal(s.model, 'deepseek-v4.1-flash')
      assert.equal(s.effort, 'low')
      assert.equal(s.session, 'conv-test-1')
    }
    // без ключа OpenCode, но с ключом Google — тихий фолбэк на каталог Google
    delete process.env.OPENCODE_API_KEY
    process.env.LLM_API_KEY = 'g-test'
    const g = await resolveChatLlm(dbSettings({}), 'auto', () => {})
    assert.ok('llm' in g && !('note' in g))
  } finally {
    globalThis.fetch = realFetch
    for (const n of names) {
      if (saved[n] === undefined) delete process.env[n]
      else process.env[n] = saved[n]
    }
  }
})

test('виджет: облик маскота (очки) применяется до показа лаунчера', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile('site/public/embed/sale-agent.js', 'utf8')
  const bootIdx = src.lastIndexOf('if (demoMock()) {')
  assert.ok(bootIdx > 0, 'блок запуска виджета на месте')
  const histIdx = src.lastIndexOf('messages = loadHistory()')
  assert.ok(histIdx > 0 && histIdx < bootIdx, 'история загружается до применения конфига')
  const boot = src.slice(bootIdx)
  const applyIdx = boot.indexOf('if (d && d.ok) applyConfig(d)')
  assert.ok(applyIdx >= 0, 'конфиг применяется сразу по ответу при запуске')
  assert.ok(applyIdx < boot.indexOf('mount();', applyIdx), 'applyConfig вызывается раньше mount — лаунчер появляется уже с очками')
})

test('виджет: приветствие не задваивается при повторном applyConfig и после сброса чата', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile('site/public/embed/sale-agent.js', 'utf8')
  assert.match(src, /var greetingShown = false;/, 'есть флаг показа приветствия')
  assert.match(src, /if \(!messages\.length && !greetingShown\) \{ addMessage\('bot', greeting\); greetingShown = true; \}/, 'приветствие показывается один раз')
  const resetIdx = src.indexOf('function resetChat() {')
  assert.ok(resetIdx > 0)
  const resetBlock = src.slice(resetIdx, src.indexOf('function mount()', resetIdx))
  assert.match(resetBlock, /greetingShown = false;/, 'сброс чата разрешает показать приветствие заново')
})

test('виджет: лимит по IP — пауза отправки на retry_after и понятное сообщение', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile('site/public/embed/sale-agent.js', 'utf8')
  assert.match(src, /rateDay: 'Слишком много сообщений с вашего адреса на сегодня/, 'есть текст суточного лимита')
  assert.match(src, /code === 'rate_limited' \|\| code === 'daily_limit'/, 'виджет обрабатывает оба кода лимита')
  assert.match(src, /handleChatError\(code, d\.message, d\.retry_after\)/, 'retry_after передаётся в обработку ошибки')
  assert.match(src, /sendBtn\.disabled = true;\n\s*rateWaitTimer = setTimeout/, 'кнопка отправки блокируется на время паузы')
})

test('виджет: PoW-челлендж — SHA-256 корректен, решение проверяется, pass сохраняется', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile('site/public/embed/sale-agent.js', 'utf8')
  const start = src.indexOf('  function sha256Hex(str) {')
  const solveStart = src.indexOf('  function solvePow(ch) {')
  const solveEnd = src.indexOf('  // ── диалог', solveStart)
  assert.ok(start > 0 && solveStart > start && solveEnd > solveStart, 'функции PoW на месте')
  const fnSrc = src.slice(start, solveEnd)
  const sha256Hex = new Function(fnSrc + '; return sha256Hex;')() as (s: string) => string
  const solvePow = new Function(fnSrc + '; return solvePow;')() as (ch: { salt: string; difficulty: number }) => number
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  const salt = 'abcdef0123456789abcdef0123456789'
  const nonce = solvePow({ salt, difficulty: 2 })
  assert.ok(nonce >= 0)
  assert.ok(sha256Hex(salt + ':' + nonce).startsWith('00'))
  assert.match(src, /code === 'challenge_required' && d\.challenge/, 'виджет решает челлендж')
  assert.match(src, /if \(savedPass\) payload\.pass = savedPass/, 'pass отправляется с запросом')
  assert.match(src, /store\('local', passKey\(\), d\.pass\)/, 'pass сохраняется на 24 часа (сервер проверяет срок)')
})

test('API /api/sa: челлендж проверяется до chat, pass ставится cookie на 24 часа', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile('API-ST96/handlers/sa.ts', 'utf8')
  const gateIdx = src.indexOf('challengeGate(secret')
  const chatIdx = src.indexOf('const res = await chat(db, agent')
  assert.ok(gateIdx > 0 && chatIdx > gateIdx, 'челлендж проверяется до вызова chat')
  assert.match(src, /challenge_required/)
  assert.match(src, /Max-Age=86400/)
  assert.match(src, /clientIpFromHeaders/)
})
