// Нагрузочный тест кабинета ST96 (рекомендация №4 аудита).
// Гоняет read-эндпоинты /api/cabinet с cookie-сессией тестового клиента.
//
// Подготовка (однократно):
//   1. Создать тестового клиента и сессию:
//      EMAIL="loadtest-$(date +%s)@st96.by"
//      curl -s -X POST "https://st96.by/api/auth?action=signup" \
//        -H 'Content-Type: application/json' -c cookies.txt \
//        -d "{\"email\":\"$EMAIL\",\"password\":\"Lt-Test-2026!x\"}"
//   2. Подтвердить email (Management API: update auth.users set email_confirmed_at=now())
//      и перелогиниться ?action=signin в тот же cookies.txt.
//   3. Вытащить cookie-строку: grep -o 'sb-[^=]*=[^;]*' cookies.txt (значение из Set-Cookie).
//
// Запуск:
//   k6 run scripts/load-cabinet.js -e COOKIE='<sb-...=...>' [-e BASE=https://st96.by] [-e VUS=20] [-e DUR=30s]
//
// Пороги (Vercel Hobby: ~100 одновременных, справедливо 20 VU):
//   p95 любого эндпоинта < 1500 мс, http_req_failed < 1%.
// Если порог пробит — смотреть Vercel logs + Supabase (pg_stat_statements), не код.

import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE = __ENV.BASE || 'https://st96.by'
const COOKIE = __ENV.COOKIE || ''
if (!COOKIE) {
  console.error('Нужен -e COOKIE=<sb-cookie=value> (см. шапку файла)')
  sleep(100)
}

const params = { headers: { Cookie: COOKIE } }

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DUR || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{action:bootstrap}': ['p(95)<1500'],
    'http_req_duration{action:summary}': ['p(95)<1500'],
    'http_req_duration{action:orders}': ['p(95)<1500'],
    'http_req_duration{action:documents}': ['p(95)<1500'],
  },
}

export default function () {
  check(http.get(`${BASE}/api/cabinet?action=bootstrap`, { tags: { action: 'bootstrap' }, ...params }), {
    'bootstrap 200': (r) => r.status === 200,
  })
  check(http.get(`${BASE}/api/cabinet?action=summary`, { tags: { action: 'summary' }, ...params }), {
    'summary 200': (r) => r.status === 200,
  })
  check(http.get(`${BASE}/api/cabinet?action=orders`, { tags: { action: 'orders' }, ...params }), {
    'orders 200': (r) => r.status === 200,
  })
  check(http.get(`${BASE}/api/cabinet?action=documents`, { tags: { action: 'documents' }, ...params }), {
    'documents 200': (r) => r.status === 200,
  })
  sleep(0.5)
}
