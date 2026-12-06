#!/usr/bin/env bash
# Выкатывает статику сайта на VPS Hoster.by: сборка + rsync dist → /var/www/st96.by.
#
# Зачем: st96.by отдаёт статику из nginx на VPS (не с Vercel), поэтому пуша в main
# недостаточно — нужно обновить файлы на сервере. Vercel остаётся скрытым origin для /api.
#
# Запуск (из любого места):
#   bash scripts/deploy-static.sh              # сборка + выкладка
#   bash scripts/deploy-static.sh --no-build   # выложить уже собранный dist
#   bash scripts/deploy-static.sh --dry-run    # показать, что изменится, без записи
#
# Доступы берутся из .env.hoster (git-ignored, см. scripts/hoster-env.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUILD=1
DRY=""
for arg in "$@"; do
  case "$arg" in
    --no-build) BUILD=0 ;;
    --dry-run) DRY="-n" ;;
    -h|--help)
      sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Неизвестный аргумент: $arg (см. --help)" >&2
      exit 2
      ;;
  esac
done

# ───────── 1. Доступы ─────────
if [ ! -f .env.hoster ]; then
  echo "Ошибка: нет .env.hoster. Создайте: bash scripts/hoster-env.sh" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
. ./.env.hoster
set +a
: "${HOSTER_SSH_HOST:?нет HOSTER_SSH_HOST в .env.hoster}"
: "${HOSTER_SSH_USER:?нет HOSTER_SSH_USER в .env.hoster}"
: "${HOSTER_SSH_PORT:?нет HOSTER_SSH_PORT в .env.hoster}"
: "${HOSTER_SSH_PASSWORD:?нет HOSTER_SSH_PASSWORD в .env.hoster}"

REMOTE_DIR="${HOSTER_STATIC_DIR:-/var/www/st96.by}"
SITE_URL="${SITE_URL:-https://st96.by}"

# ───────── 2. Инструменты ─────────
for bin in rsync sshpass curl; do
  command -v "$bin" >/dev/null 2>&1 || {
    echo "Ошибка: не найден $bin" >&2
    exit 1
  }
done

# ───────── 3. Сборка ─────────
if [ "$BUILD" = 1 ]; then
  echo "Сборка: npm run build"
  npm run build
fi
if [ ! -f dist/index.html ]; then
  echo "Ошибка: нет dist/index.html — сборка не удалась?" >&2
  exit 1
fi
# Хеш точки входа из локальной сборки — по нему проверим, что прод обновился.
LOCAL_MAIN="$(grep -o '/assets/main-[A-Za-z0-9_-]*\.js' dist/index.html | head -1 || true)"
if [ -z "$LOCAL_MAIN" ]; then
  echo "Ошибка: в dist/index.html не найден /assets/main-*.js" >&2
  exit 1
fi
echo "Точка входа сборки: $LOCAL_MAIN"

# ───────── 4. Выкладка ─────────
# --delete убирает старые хешированные файлы; .well-known не трогаем (ACME-сертификаты).
echo "rsync dist/ → $HOSTER_SSH_USER@$HOSTER_SSH_HOST:$REMOTE_DIR${DRY:+ (dry-run)}"
# --chmod: файлы на сервере всегда читаемы для nginx (www-data), независимо от umask
# машины сборки. Иначе локальные 0600 дают прод-403 на статике (так отвалился
# /embed/sale-agent.js — виджет загрузки клиентам).
SSHPASS="$HOSTER_SSH_PASSWORD" sshpass -e rsync -az $DRY --delete --exclude '.well-known' \
  --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
  -e "ssh -p $HOSTER_SSH_PORT -o StrictHostKeyChecking=accept-new" \
  dist/ "$HOSTER_SSH_USER@$HOSTER_SSH_HOST:$REMOTE_DIR/"

if [ -n "$DRY" ]; then
  echo "Dry-run: файлы на сервере не изменены."
  exit 0
fi

# ───────── 5. Проверка ─────────
# Nginx отдаёт index.html с кешем; проверяем по кэш-бастеру, что живой сайт уже с новым бандлом.
echo "Проверка: $SITE_URL"
for i in 1 2 3 4 5 6; do
  LIVE="$(curl -fsS --max-time 20 "$SITE_URL/?deploy=$(date +%s%N)" | grep -o '/assets/main-[A-Za-z0-9_-]*\.js' | head -1 || true)"
  if [ "$LIVE" = "$LOCAL_MAIN" ]; then
    echo "OK: прод отдаёт $LIVE"
    exit 0
  fi
  sleep 10
done

echo "ВНИМАНИЕ: прод отдаёт ${LIVE:-<ничего>}, ожидался $LOCAL_MAIN." >&2
echo "Файлы скопированы, но nginx/кеш ещё не обновился — проверьте вручную." >&2
exit 3
