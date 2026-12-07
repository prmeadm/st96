#!/usr/bin/env bash
# Локальный запуск панели на 127.0.0.1:8091.
# Секреты читаются из ~/.dsh/supabase.env и .env.vercel.pull и НЕ печатаются.
# PANEL_DEV_OPEN=1 по умолчанию: вход отключён, только loopback.
set -euo pipefail

PANEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$PANEL_DIR/.." && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"

read_env() { # <file> <key>
  local file="$1" key="$2"
  [ -f "$file" ] || return 1
  awk -v k="$key" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); exit }' "$file" \
    | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

DB_URL="$(read_env "$HOME/.dsh/supabase.env" SUPABASE_DB_URL || true)"
if [ -z "${DATABASE_URL:-}" ] && [ -z "$DB_URL" ]; then
  echo "run-local: не найден SUPABASE_DB_URL в ~/.dsh/supabase.env и пуст DATABASE_URL" >&2
  exit 1
fi
export DATABASE_URL="${DATABASE_URL:-$DB_URL}"

if [ -f "$PROJECT_DIR/.env.vercel.pull" ]; then
  SUPA_URL="$(read_env "$PROJECT_DIR/.env.vercel.pull" SUPABASE_URL || true)"
  # В .env.vercel.pull секреты могут приходить как "[SENSITIVE]" — берём публичный URL проекта.
  case "$SUPA_URL" in
    "[SENSITIVE]"|"") SUPA_URL="$(read_env "$PROJECT_DIR/.env.vercel.pull" VITE_SUPABASE_URL || true)" ;;
  esac
  SUPA_ANON="$(read_env "$PROJECT_DIR/.env.vercel.pull" VITE_SUPABASE_PUBLISHABLE_KEY || true)"
  export SUPABASE_URL="${SUPABASE_URL:-$SUPA_URL}"
  export SUPABASE_ANON_KEY="${SUPABASE_ANON_KEY:-$SUPA_ANON}"
fi

if [ -z "${PANEL_SECRET:-}" ]; then
  if command -v openssl >/dev/null 2>&1; then
    PANEL_SECRET="$(openssl rand -hex 32)"
  else
    PANEL_SECRET="$(date +%s%N | sha256sum | cut -d' ' -f1)"
  fi
fi
export PANEL_SECRET
export PANEL_BASE="${PANEL_BASE:-}"
export BIND="${BIND:-127.0.0.1:8091}"
export PANEL_DEV_OPEN="${PANEL_DEV_OPEN:-1}"

echo "panel: запуск на http://$BIND (PANEL_BASE='${PANEL_BASE}', PANEL_DEV_OPEN=${PANEL_DEV_OPEN})"
exec cargo run --manifest-path "$PANEL_DIR/Cargo.toml" "$@"
