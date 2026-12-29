/// <reference types="node" />
import { createClient } from '@supabase/supabase-js'
import { requireAdmin, json } from '../../crm/server/adminAuth.js'
import { dbSchema } from '../../crm/server/env.js'
import { MODEL_SETTING } from '../../st96_leads_bot/Consalt-agent/deps.js'
import { testModel } from '../../st96_leads_bot/Consalt-agent/llm.js'
import {
  AUTO_MODEL,
  CLIENT_MODEL,
  CUSTOM_PREFIX,
  CUSTOM_SETTING,
  MAX_CUSTOM_MODELS,
  OPENCODE_GO_BASE_URL,
  OPENCODE_GO_SNAPSHOT,
  OPENCODE_MODELS_URL,
  OPENCODE_PREFIX,
  DEFAULT_OPENCODE_MODEL,
  isKnownModel,
  parseCustom,
  validateCustom,
  type OcModel,
} from '../../st96_leads_bot/Consalt-agent/models.js'
import { readLlmKey } from '../../crm/server/saleAgent/delivery.js'
import { normalizeConfig } from '../../crm/server/saleAgent/settings.js'
import { supabaseRepo } from '../../crm/server/repo.js'
import { isErr } from '../../crm/server/result.js'

export const config = { runtime: 'edge' }

// Список моделей подписки OpenCode Go: кэш на 10 минут, при сбое — прежний кэш или статический снапшот.
let opencodeCache: { at: number; list: OcModel[] } | null = null
const OPENCODE_CACHE_MS = 10 * 60_000

const opencodeKey = (): string | undefined => process.env.OPENCODE_API_KEY || process.env.LLM_KEY_OPENCODE

type AgentLlm = { model: string; client: { baseUrl: string; model: string } | null; key: string | null }

// Настройки ИИ агента (config.llm_client) и ключ клиента нужны для проверки модели на ключе клиента;
// supabaseRepo для этого не подходит — читаем sale_agents прямым запросом.
async function readAgentLlm(url: string, key: string, agentId: string): Promise<AgentLlm | null> {
  if (!/^[0-9a-f-]{36}$/i.test(agentId)) return null
  try {
    const db = createClient(url, key, {
      db: { schema: dbSchema() },
      auth: { persistSession: false, autoRefreshToken: false },
    } as any)
    const { data } = await db.from('sale_agents').select('config, secrets_enc').eq('id', agentId).maybeSingle()
    if (!data) return null
    const row = data as { config?: unknown; secrets_enc?: Record<string, unknown> | null }
    const cfg = normalizeConfig(row.config, null)
    return { model: cfg.llm_model, client: cfg.llm_client, key: await readLlmKey(row.secrets_enc ?? null) }
  } catch {
    return null
  }
}

// Выбор модели ИИ (для агента и перевода): select, add, remove, test, opencode_models. Только администраторы.
export default async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'Server not configured' }, 500)
  const denied = await requireAdmin(req, url, key, ['owner','manager'])
  if (denied) return denied

  let b: { action?: string; model?: string; id?: string; name?: string; baseUrl?: string; keyEnv?: string; agentId?: string }
  try {
    b = (await req.json()) as typeof b
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const repo = supabaseRepo(url, key)
  const custom = parseCustom(await repo.getSetting(CUSTOM_SETTING))

  if (b.action === 'opencode_models') {
    const now = Date.now()
    if (opencodeCache && now - opencodeCache.at < OPENCODE_CACHE_MS) return json({ ok: true, models: opencodeCache.list })
    const k = opencodeKey()
    if (!k) return json({ ok: true, models: OPENCODE_GO_SNAPSHOT, stale: true })
    try {
      const res = await fetch(OPENCODE_MODELS_URL, {
        headers: { Authorization: `Bearer ${k}` },
        signal: AbortSignal.timeout(8000),
      })
      if (!res.ok) throw new Error('http ' + res.status)
      const data = (await res.json()) as { data?: unknown }
      const raw = Array.isArray(data?.data) ? (data.data as Record<string, unknown>[]) : []
      const list: OcModel[] = []
      for (const m of raw) {
        if (!m || typeof m.id !== 'string' || !m.id) continue
        const limit = m.limit && typeof m.limit === 'object' ? (m.limit as Record<string, unknown>) : {}
        const caps = m.capabilities && typeof m.capabilities === 'object' ? (m.capabilities as Record<string, unknown>) : {}
        const go = m.go && typeof m.go === 'object' ? (m.go as Record<string, unknown>) : {}
        const monthly = go.monthly_usage && typeof go.monthly_usage === 'object' ? (go.monthly_usage as Record<string, number>) : undefined
        list.push({
          id: m.id,
          name: typeof m.name === 'string' && m.name ? m.name : m.id,
          ...(typeof limit.context === 'number' ? { context: limit.context } : {}),
          structured: !!caps.structured_output,
          ...(monthly ? { monthly } : {}),
        })
      }
      if (!list.length) throw new Error('empty list')
      opencodeCache = { at: now, list }
      return json({ ok: true, models: list })
    } catch {
      return json({ ok: true, models: opencodeCache?.list ?? OPENCODE_GO_SNAPSHOT, stale: true })
    }
  }

  if (b.action === 'select') {
    const isOpencode = typeof b.model === 'string' && /^opencode:[A-Za-z0-9._-]{1,100}$/.test(b.model)
    const ok = isKnownModel(b.model) || isOpencode || (typeof b.model === 'string' && custom.some((m) => m.id === b.model))
    if (!ok) return json({ error: 'Такой модели нет в списке' }, 422)
    await repo.setSetting(MODEL_SETTING, b.model!)
    return json({ ok: true })
  }

  if (b.action === 'add') {
    if (custom.length >= MAX_CUSTOM_MODELS) return json({ error: `Можно добавить не больше ${MAX_CUSTOM_MODELS} моделей` }, 422)
    const v = validateCustom({ name: b.name, baseUrl: b.baseUrl, model: b.model, keyEnv: b.keyEnv })
    if (isErr(v)) return json({ error: v.error }, 422)
    const id = `${CUSTOM_PREFIX}${Math.random().toString(36).slice(2, 9)}`
    await repo.setSetting(CUSTOM_SETTING, JSON.stringify([...custom, { id, ...v.value }]))
    return json({ ok: true, id })
  }

  if (b.action === 'remove') {
    if (!custom.some((m) => m.id === b.id)) return json({ error: 'Модель не найдена' }, 404)
    await repo.setSetting(CUSTOM_SETTING, JSON.stringify(custom.filter((m) => m.id !== b.id)))
    if ((await repo.getSetting(MODEL_SETTING)) === b.id) await repo.setSetting(MODEL_SETTING, AUTO_MODEL)
    return json({ ok: true })
  }

  if (b.action === 'test') {
    const id = typeof b.id === 'string' ? b.id : ''
    // Ключ клиента есть только у конкретного агента (зашифрован в sale_agents.secrets_enc).
    const agent = b.agentId ? await readAgentLlm(url, key, b.agentId) : null
    const clientKey = agent?.key ?? null

    if (id.startsWith(OPENCODE_PREFIX)) {
      const apiKey = clientKey ?? opencodeKey()
      if (!apiKey) return json({ ok: false, error: 'Не задан ключ OPENCODE_API_KEY' })
      const ocModel = id.slice(OPENCODE_PREFIX.length)
      return json(await testModel({
        apiKey,
        baseUrl: OPENCODE_GO_BASE_URL,
        ...(ocModel === DEFAULT_OPENCODE_MODEL ? { reasoningEffort: 'low' } : {}),
        // OpenCode Go требует заголовок сессии: без него отвечает 400 MissingSessionID.
        headers: { 'x-opencode-session': 'st96-model-check' },
      }, ocModel))
    }
    if (id === CLIENT_MODEL) {
      if (!b.agentId) return json({ ok: false, error: 'Не указан агент для проверки своей модели клиента' })
      if (!agent?.client) return json({ ok: false, error: 'Своя модель клиента не настроена' })
      if (!clientKey) return json({ ok: false, error: 'Ключ клиента не задан' })
      return json(await testModel({ apiKey: clientKey, baseUrl: agent.client.baseUrl }, agent.client.model))
    }
    const c = custom.find((m) => m.id === b.id)
    if (c) {
      const k = clientKey ?? process.env[c.keyEnv]
      if (!k) return json({ ok: false, error: `Не задан ключ ${c.keyEnv} в Vercel (после добавления нужен новый деплой)` })
      return json(await testModel({ apiKey: k, baseUrl: c.baseUrl }, c.model))
    }
    if (typeof b.id === 'string' && isKnownModel(b.id) && b.id !== AUTO_MODEL) {
      const k = process.env.LLM_API_KEY
      if (!k) return json({ ok: false, error: 'Не задан ключ LLM_API_KEY в Vercel' })
      return json(await testModel({ apiKey: k, baseUrl: process.env.LLM_BASE_URL }, b.id))
    }
    return json({ error: 'Такой модели нет в списке' }, 422)
  }
  return json({ error: 'Unknown action' }, 400)
}
