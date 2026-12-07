#!/usr/bin/env node
// Смоук-проверка панели на локальном запуске (PANEL_DEV_OPEN=1, 127.0.0.1:8091).
//
// Что делает:
//   1) создаёт временные client/project/agent с префиксом panel-test-*;
//   2) проверяет дашборд и карточку агента через HTTP;
//   3) переключает статус active ↔ paused через форму (как браузер);
//   4) сохраняет глобальные настройки продукта и читает их обратно из БД;
//   5) всегда удаляет временные строки и проверяет, что агент остался ровно один.
//
// Реальные данные не изменяются. Требуется запущенный сервис с PANEL_DEV_OPEN=1.

import fs from 'node:fs'
import pg from 'pg'

const BASE = (process.env.PANEL_URL || 'http://127.0.0.1:8091').replace(/\/$/, '')

function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const envPath = `${process.env.HOME}/.dsh/supabase.env`
  const raw = fs.readFileSync(envPath, 'utf8')
  const m = raw.match(/^SUPABASE_DB_URL=(.*)$/m)
  if (!m) throw new Error('DATABASE_URL не задан и SUPABASE_DB_URL не найден в ~/.dsh/supabase.env')
  return m[1].trim().replace(/^["']|["']$/g, '')
}

const client = new pg.Client({
  connectionString: dbUrl(),
  ssl: /localhost|127\.0\.0\.1/.test(dbUrl()) ? false : { rejectUnauthorized: false },
})

let failed = 0
function ok(name) { console.log(`PASS  ${name}`) }
function fail(name, extra = '') {
  failed += 1
  console.error(`FAIL  ${name}${extra ? ': ' + extra : ''}`)
}
function check(name, cond, extra = '') {
  if (cond) ok(name)
  else fail(name, extra)
}

async function http(path, opts = {}) {
  const res = await fetch(BASE + path, { redirect: 'manual', ...opts })
  const text = await res.text()
  return { status: res.status, location: res.headers.get('location'), text }
}

function formBody(pairs) {
  const p = new URLSearchParams()
  for (const [k, v] of pairs) p.append(k, v)
  return p.toString()
}

function csrfFrom(html) {
  const m = html.match(/name="csrf" value="([^"]+)"/)
  return m ? m[1] : null
}

const ids = { client: null, project: null, agent: null }

async function cleanup() {
  try {
    if (ids.agent) await client.query('DELETE FROM crm.sale_agents WHERE id = $1::uuid', [ids.agent])
    if (ids.project) await client.query('DELETE FROM crm.client_projects WHERE id = $1::uuid', [ids.project])
    if (ids.client) await client.query('DELETE FROM crm.clients WHERE id = $1::uuid', [ids.client])
  } catch (e) {
    console.error('cleanup error:', e.message)
    failed += 1
  }
}

const defaults = {
  appearance: {
    mascot: ['acid', 'pink', 'violet', 'paper', 'ink'],
    accessories: ['scarf', 'glasses', 'earrings'],
    accessory_colors: ['pink', 'acid', 'violet', 'paper', 'ink'],
    chat: ['acid', 'pink', 'violet', 'paper'],
    positions: ['right', 'left'],
  },
  features: { voice: true, lead_form: true, site_actions: true, proactive: false, summary: true },
  defaults: { mascot: 'acid', accessories: [], accessory_color: 'pink', chat: 'acid', position: 'right' },
}

function defaultsForm() {
  const pairs = [['csrf', 'dev-open']]
  for (const v of defaults.appearance.mascot) pairs.push(['mascot', v])
  for (const v of defaults.appearance.accessories) pairs.push(['accessories', v])
  for (const v of defaults.appearance.accessory_colors) pairs.push(['accessory_colors', v])
  for (const v of defaults.appearance.chat) pairs.push(['chat', v])
  for (const v of defaults.appearance.positions) pairs.push(['positions', v])
  pairs.push(['defaults_mascot', defaults.defaults.mascot])
  pairs.push(['defaults_chat', defaults.defaults.chat])
  pairs.push(['defaults_accessory_color', defaults.defaults.accessory_color])
  pairs.push(['defaults_position', defaults.defaults.position])
  for (const k of [
    'voice', 'lead_form', 'site_actions', 'summary',
    'catalog_site', 'catalog_feed', 'catalog_database',
    'action_navigate', 'action_scroll', 'action_highlight', 'action_form',
  ]) pairs.push([`feature_${k}`, 'on'])
  return pairs
}

function canonical(value) {
  return JSON.stringify(value, Object.keys(value).sort())
}

async function main() {
  await client.connect()

  const before = await client.query('SELECT count(*)::int AS n FROM crm.sale_agents')
  check('в БД ровно 1 реальный агент до теста', before.rows[0].n === 1, `count=${before.rows[0].n}`)

  const health = await http('/healthz')
  check('GET /healthz → 200', health.status === 200, `status=${health.status}`)

  try {
    const c = await client.query(
      "INSERT INTO crm.clients (name, email) VALUES ('panel-test client', 'panel-test@example.test') RETURNING id::text AS id",
    )
    ids.client = c.rows[0].id
    const p = await client.query(
      "INSERT INTO crm.client_projects (client_id, title, domain) VALUES ($1::uuid, 'panel-test project', 'panel-test.example') RETURNING id::text AS id",
      [ids.client],
    )
    ids.project = p.rows[0].id
    const a = await client.query(
      "INSERT INTO crm.sale_agents (client_id, project_id, name, status, site_url) VALUES ($1::uuid, $2::uuid, 'panel-test agent', 'draft', 'https://panel-test.example') RETURNING id::text AS id",
      [ids.client, ids.project],
    )
    ids.agent = a.rows[0].id
    ok(`создан временный агент ${ids.agent}`)

    const afterInsert = await client.query('SELECT count(*)::int AS n FROM crm.sale_agents')
    check('после вставки агентов 2', afterInsert.rows[0].n === 2, `count=${afterInsert.rows[0].n}`)

    const dash = await http('/')
    check('дашборд содержит panel-test client', dash.text.includes('panel-test client'))
    check('дашборд содержит panel-test project', dash.text.includes('panel-test project'))
    check('дашборд содержит panel-test.example', dash.text.includes('panel-test.example'))

    const card = await http(`/agents/${ids.agent}`)
    check('карточка агента → 200', card.status === 200, `status=${card.status}`)
    check('карточка содержит имя агента', card.text.includes('panel-test agent'))
    check('карточка сообщает об отсутствии периода', card.text.includes('Активного периода пакета агента нет'))

    // toggle: draft → active
    let res = await http(`/agents/${ids.agent}/toggle`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody([['csrf', 'dev-open'], ['back', '/']]),
    })
    check('POST toggle → 303', res.status === 303, `status=${res.status}`)
    let st = await client.query('SELECT status FROM crm.sale_agents WHERE id = $1::uuid', [ids.agent])
    check('toggle: draft → active', st.rows[0].status === 'active', `status=${st.rows[0].status}`)

    // toggle: active → paused
    res = await http(`/agents/${ids.agent}/toggle`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody([['csrf', 'dev-open'], ['back', '/']]),
    })
    st = await client.query('SELECT status FROM crm.sale_agents WHERE id = $1::uuid', [ids.agent])
    check('toggle: active → paused', res.status === 303 && st.rows[0].status === 'paused', `status=${st.rows[0].status}`)

    // toggle: paused → active
    res = await http(`/agents/${ids.agent}/toggle`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody([['csrf', 'dev-open'], ['back', '/']]),
    })
    st = await client.query('SELECT status FROM crm.sale_agents WHERE id = $1::uuid', [ids.agent])
    check('toggle: paused → active', res.status === 303 && st.rows[0].status === 'active', `status=${st.rows[0].status}`)

    const pausedDash = await http('/?filter=paused')
    check('фильтр «На паузе» не показывает активного тестового агента', !pausedDash.text.includes('panel-test client'))

    // CSRF: без токена — 403, статус не меняется
    const badCsrf = await http(`/agents/${ids.agent}/toggle`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody([['csrf', 'wrong'], ['back', '/']]),
    })
    check('toggle без CSRF → 403', badCsrf.status === 403, `status=${badCsrf.status}`)

    // ── сохранение глобальных настроек продукта ─────────────────────────────
    const settingsPage = await http('/settings')
    check('GET /settings → 200', settingsPage.status === 200, `status=${settingsPage.status}`)
    const csrf = csrfFrom(settingsPage.text)
    check('на странице настроек есть CSRF-токен', Boolean(csrf))

    const pairs = defaultsForm()
    if (csrf && csrf !== 'dev-open') pairs[0] = ['csrf', csrf]
    const save = await http('/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody(pairs),
    })
    check('POST /settings → 303', save.status === 303, `status=${save.status}`)
    check('POST /settings ведёт на ?saved=1', (save.location || '').includes('/settings?saved=1'), `location=${save.location}`)

    const row = await client.query("SELECT value FROM crm.app_settings WHERE key = 'sale_agent_product'")
    check('строка app_settings.sale_agent_product создана', row.rowCount === 1, `rows=${row.rowCount}`)
    if (row.rowCount === 1) {
      const stored = row.rows[0].value
      check(
        'сохранённые настройки равны дефолтам settings.ts',
        canonical(stored) === canonical(defaults),
        `stored=${JSON.stringify(stored)}`,
      )
      check('proactive выключен, voice включён', stored.features.proactive === false && stored.features.voice === true)
    }

    const savedPage = await http('/settings?saved=1')
    check('страница после сохранения показывает подтверждение', savedPage.text.includes('Настройки сохранены'))
    check('в форме отмечены все 5 маскотов', (savedPage.text.match(/name="mascot"/g) || []).length === 5)
    check('в форме отмечен proactive=false', !/name="feature_proactive"[^>]*checked/.test(savedPage.text))
  } finally {
    await cleanup()
    const after = await client.query('SELECT count(*)::int AS n FROM crm.sale_agents')
    check('после очистки в БД снова ровно 1 агент', after.rows[0].n === 1, `count=${after.rows[0].n}`)
    const leftoverClients = await client.query("SELECT count(*)::int AS n FROM crm.clients WHERE name LIKE 'panel-test%'")
    check('временный клиент удалён', leftoverClients.rows[0].n === 0, `count=${leftoverClients.rows[0].n}`)
    const leftoverProjects = await client.query("SELECT count(*)::int AS n FROM crm.client_projects WHERE title LIKE 'panel-test%'")
    check('временный проект удалён', leftoverProjects.rows[0].n === 0, `count=${leftoverProjects.rows[0].n}`)
    await client.end()
  }

  if (failed > 0) {
    console.error(`\n${failed} проверок не прошло`)
    process.exit(1)
  }
  console.log('\nВсе проверки пройдены.')
}

main().catch(async (e) => {
  console.error('smoke-test error:', e.message)
  try { await cleanup() } catch { /* ignore */ }
  process.exit(1)
})
