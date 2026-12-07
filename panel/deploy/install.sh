#!/usr/bin/env bash
# Выкладка панели продукта на VPS Hoster.by (st96.by/admin/product/).
# Запуск только после подтверждения владельца:
#   bash panel/deploy/install.sh --dry-run   # показать план
#   bash panel/deploy/install.sh             # собрать, выложить, включить
# Секреты читаются из ~/.dsh/supabase.env и .env.vercel.pull и на экран не печатаются.
set -euo pipefail

# В неинтерактивном SSH PATH не содержит ~/.cargo/bin — cargo ставится rustup-ом туда.
export PATH="$HOME/.cargo/bin:$PATH"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PANEL="$ROOT/panel"
HOSTER_ENV="$ROOT/.env.hoster"
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

die() { echo "install: $*" >&2; exit 1; }
[ -f "$HOSTER_ENV" ] || die "нет .env.hoster"
set -a; . "$HOSTER_ENV"; set +a

read_env() { awk -v k="$2=" 'index($0,k)==1 {print substr($0,length(k)+1); exit}' "$1" | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"; }
DB_URL="$(read_env "$HOME/.dsh/supabase.env" SUPABASE_DB_URL)"
SUPA_URL="$(read_env "$ROOT/.env.vercel.pull" VITE_SUPABASE_URL)"
SUPA_ANON="$(read_env "$ROOT/.env.vercel.pull" VITE_SUPABASE_PUBLISHABLE_KEY)"
[ -n "$DB_URL" ] || die "нет SUPABASE_DB_URL"
[ -n "$SUPA_URL" ] || die "нет VITE_SUPABASE_URL"
[ -n "$SUPA_ANON" ] || die "нет VITE_SUPABASE_PUBLISHABLE_KEY"
# Hoster.by не выпускает наружу 5432 (session mode), а Supavisor на 6543 работает:
# панель ходит simple-протоколом (без prepared statements), поэтому 6543 подходит.
DB_URL="$(printf '%s' "$DB_URL" | sed 's/:5432\//:6543\//')"
case "$DB_URL" in *sslmode=*) ;; *) DB_URL="$DB_URL?sslmode=require" ;; esac
PANEL_SECRET="${PANEL_SECRET:-$(openssl rand -hex 32)}"

SSH=(sshpass -e ssh -p "$HOSTER_SSH_PORT" -o StrictHostKeyChecking=accept-new "$HOSTER_SSH_USER@$HOSTER_SSH_HOST")
SCP=(sshpass -e scp -P "$HOSTER_SSH_PORT" -o StrictHostKeyChecking=accept-new)
export SSHPASS="$HOSTER_SSH_PASSWORD"

echo "1/6 сборка release"
if [ "$DRY" = 1 ]; then echo "   (dry-run) cargo build --release --manifest-path panel/Cargo.toml"; else
  (cd "$ROOT" && cargo build --release --manifest-path panel/Cargo.toml)
fi
BIN="$PANEL/target/release/st96-panel"

echo "2/6 каталог и пользователь"
"${SSH[@]}" 'id -u st96panel >/dev/null 2>&1 || useradd --system --home /opt/st96-panel --shell /usr/sbin/nologin st96panel; install -d -o st96panel -g st96panel -m 0755 /opt/st96-panel'

echo "3/6 бинарник и unit"
if [ "$DRY" = 1 ]; then echo "   (dry-run) scp $BIN → /opt/st96-panel/"; else
  "${SCP[@]}" "$BIN" "$HOSTER_SSH_USER@$HOSTER_SSH_HOST:/opt/st96-panel/st96-panel.new"
  "${SSH[@]}" 'mv /opt/st96-panel/st96-panel.new /opt/st96-panel/st96-panel && chown st96panel:st96panel /opt/st96-panel/st96-panel && chmod 0755 /opt/st96-panel/st96-panel'
fi
if [ "$DRY" = 1 ]; then echo "   (dry-run) scp systemd unit"; else
  "${SCP[@]}" "$PANEL/deploy/st96-panel.service" "$HOSTER_SSH_USER@$HOSTER_SSH_HOST:/etc/systemd/system/st96-panel.service"
fi

echo "4/6 env (секреты не печатаются)"
ENV_TMP="$(mktemp)"; trap 'rm -f "$ENV_TMP"' EXIT
chmod 600 "$ENV_TMP"
{
  printf 'DATABASE_URL=%s\n' "$DB_URL"
  printf 'SUPABASE_URL=%s\n' "$SUPA_URL"
  printf 'SUPABASE_ANON_KEY=%s\n' "$SUPA_ANON"
  printf 'PANEL_SECRET=%s\n' "$PANEL_SECRET"
  printf 'PANEL_BASE=/admin/product\n'
  printf 'BIND=127.0.0.1:8091\n'
} > "$ENV_TMP"
if [ "$DRY" = 1 ]; then echo "   (dry-run) scp env → /etc/st96-panel.env (chmod 600)"; else
  "${SCP[@]}" "$ENV_TMP" "$HOSTER_SSH_USER@$HOSTER_SSH_HOST:/etc/st96-panel.env.new"
  "${SSH[@]}" 'mv /etc/st96-panel.env.new /etc/st96-panel.env && chown root:st96panel /etc/st96-panel.env && chmod 0640 /etc/st96-panel.env'
fi

echo "5/6 nginx"
if [ "$DRY" = 1 ]; then echo "   (dry-run) scp snippets/st96-panel.conf + include в st96-locations.conf"; else
  "${SCP[@]}" "$PANEL/deploy/nginx-admin-product.conf" "$HOSTER_SSH_USER@$HOSTER_SSH_HOST:/etc/nginx/snippets/st96-panel.conf"
  "${SSH[@]}" 'grep -q "snippets/st96-panel.conf" /etc/nginx/snippets/st96-locations.conf || printf "\n# Панель продукта Sale AI-агента (Rust)\ninclude snippets/st96-panel.conf;\n" >> /etc/nginx/snippets/st96-locations.conf; nginx -t'
fi

echo "6/6 запуск и проверка"
if [ "$DRY" = 1 ]; then echo "   (dry-run) systemctl daemon-reload && enable --now st96-panel && reload nginx"; else
  "${SSH[@]}" 'systemctl daemon-reload && systemctl enable --now st96-panel && systemctl reload nginx'
  sleep 2
  "${SSH[@]}" 'curl -fsS -o /dev/null http://127.0.0.1:8091/healthz && echo "   panel healthz: ok"'
  CODE="$(curl -s -o /dev/null -w '%{http_code}' https://st96.by/admin/product/)"
  echo "   https://st96.by/admin/product/ → $CODE (ожидаем 303 на /login)"
fi

echo "готово. Вход: https://st96.by/admin/product/ (email администратора Supabase)."
echo "откат: systemctl disable --now st96-panel; sed -i '/st96-panel.conf/d' /etc/nginx/snippets/st96-locations.conf; nginx -t && systemctl reload nginx"
