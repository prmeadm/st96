#!/usr/bin/env bash
# Мониторинг прода ST96 (рекомендация №8): разовый прогон проверок + алерт в Telegram
# при смене статуса. Вызывать по таймеру каждые 5 минут:
#   */5 * * * *  cd /opt/st96-monitor && ./monitor-prod.sh >> monitor.log 2>&1
#
# Проверяет доступность и скорость ключевых точек:
#   /          — статика (nginx, VPS)
#   /book      — страница записи
#   /api/geo   — Edge API (Vercel за nginx-прокси)
# Порог алерта: HTTP != 200 или время ответа > ALERT_MS (по умолчанию 1500 мс).
# Алерт шлётся только при СМЕНЕ статуса (ок ↔ проблема ↔ ок), состояние — STATE_FILE.
#
# Переменные: SUPABASE_ACCESS_TOKEN (management SQL API — алерты пишутся в
# crm.sale_agent_errors, читает админка в «Тех.журнале»; доставку в Telegram
# делает штатный воркер), опционально ALERT_MS, BASE, STATE_FILE, SUPABASE_PROJECT.

set -uo pipefail
cd "$(dirname "$BASH_SOURCE[0]")"
[ -f monitor.env ] && { set -a; . ./monitor.env; set +a; }

BASE="${BASE:-https://st96.by}"
ALERT_MS="${ALERT_MS:-1500}"
STATE_FILE="${STATE_FILE:-.monitor-state}"
PATHS=("/" "/book" "/api/geo")

ts() { date '+%Y-%m-%d %H:%M:%S%z'; }

problems=() ; slow=()
for p in "${PATHS[@]}"; do
  res="$(curl -sS -o /dev/null -m 10 -w '%{http_code} %{time_total}' \
        -H 'User-Agent: st96-monitor/1.0' "$BASE$p" 2>&1)" || res="000 0"
  http="$(awk '{print $1}' <<<"$res")"
  ms="$(awk -v s="$(awk '{print $2}' <<<"$res")" 'BEGIN {printf "%.0f", s*1000}')"
  if [ "$http" != "200" ]; then
    problems+=("$p → HTTP $res")
  elif [ "$ms" -gt "$ALERT_MS" ]; then
    slow+=("$p → ${ms} мс (порог $ALERT_MS)")
  fi
done

status="ok"
(( ${#problems[@]} )) && status="down"
(( ${#slow[@]} )) && [ "$status" = "ok" ] && status="slow"
prev="$(cat "$STATE_FILE" 2>/dev/null || echo 'unknown')"

send_alert() {
  local level="$1" code="$2" text="$3"
  if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then echo "$(ts) ALERT (нет токена): $text"; return; fi
  SUPABASE_ACCESS_TOKEN="$SUPABASE_ACCESS_TOKEN" \
  SUPABASE_PROJECT="${SUPABASE_PROJECT:-ljatihrxiuouukakbdtb}" \
  python3 - "$level" "$code" "$text" <<'PYEOF'
import json, os, sys, urllib.request
level, code, text = sys.argv[1], sys.argv[2], sys.argv[3]
url = 'https://api.supabase.com/v1/projects/%s/database/query' % os.environ['SUPABASE_PROJECT']
def lit(s):  # SQL-строковый литерал в одинарных кавычках
    return "'" + s.replace("'", "''") + "'"
sql = "insert into crm.sale_agent_errors (level, scope, code, message, meta) values (%s, 'monitoring', %s, %s, jsonb_build_object('source', 'monitor-prod.sh'))" % (
    lit(level), lit(code), lit(' '.join(text.split())[:2000]))
req = urllib.request.Request(url, data=json.dumps({'query': sql}).encode(),
    headers={'Authorization': 'Bearer ' + os.environ['SUPABASE_ACCESS_TOKEN'], 'Content-Type': 'application/json'})
try:
    urllib.request.urlopen(req, timeout=15).read()
except Exception as e:
    print('не удалось записать алерт в БД:', e, file=sys.stderr)
PYEOF
}

if [ "$status" != "$prev" ]; then
  case "$status" in
    ok)   send_alert info up "st96.by работает нормально (было: $prev)" ;;
    slow) send_alert warning slow "st96.by медленно отвечает:
$(printf '%s\n' "${slow[@]}")" ;;
    down) send_alert error down "st96.by недоступен:
$(printf '%s\n' "${problems[@]}")" ;;
  esac
  echo "$status" > "$STATE_FILE"
fi

echo "$(ts) $status ${problems[*]:-}${slow[*]:-}"
