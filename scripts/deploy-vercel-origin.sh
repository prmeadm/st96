#!/usr/bin/env bash
# Синхронизирует серверный origin-сниппет nginx для /api:
# стабильный Vercel-origin (st96.vercel.app) + bypass-секрет.
# По деплою запускать НЕ обязательно (origin стабилен). Нужен при смене секрета
# или пересоздании VPS. Запуск: bash scripts/deploy-vercel-origin.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
set -a; . ./.env.hoster; set +a
: "${HOSTER_SSH_HOST:?нет HOSTER_SSH_HOST}" "${HOSTER_SSH_USER:?нет HOSTER_SSH_USER}" \
  "${HOSTER_SSH_PORT:?нет HOSTER_SSH_PORT}" "${HOSTER_ORIGIN_SECRET:?нет HOSTER_ORIGIN_SECRET}"

printf 'proxy_pass https://st96.vercel.app;\nproxy_set_header x-vercel-protection-bypass "%s";\n' \
  "$HOSTER_ORIGIN_SECRET" \
  | SSHPASS="$HOSTER_SSH_PASSWORD" sshpass -e ssh -p "$HOSTER_SSH_PORT" \
      -o StrictHostKeyChecking=accept-new "$HOSTER_SSH_USER@$HOSTER_SSH_HOST" \
      'cat > /etc/nginx/snippets/st96-origin.conf && chmod 600 /etc/nginx/snippets/st96-origin.conf && nginx -t && systemctl reload nginx && echo OK'
