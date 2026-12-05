#!/usr/bin/env bash
# Записывает доступы SSH Hoster.by в .env.hoster (git-ignored, chmod 600).
# Запуск из любого места:  bash /home/dsh/work/CRM-ST96/scripts/hoster-env.sh
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/.env.hoster"
umask 077

# Экранирует значение для безопасного `source` файла в bash.
q() { printf '%q' "$1"; }

echo "Вношу доступы SSH Hoster.by → $OUT"

read -r -p "SSH-хост (host.by или IP): " H
[ -z "$H" ] && { echo "Ошибка: хост обязателен"; exit 1; }
read -r -p "SSH-порт [22]: " P; P="${P:-22}"
read -r -p "SSH-пользователь [root]: " U; U="${U:-root}"
read -r -p "Путь к приватному ключу (Enter — тогда спрошу пароль): " K

PASS=""; PP=""
if [ -n "$K" ]; then
  read -r -s -p "Passphrase ключа (Enter, если нет): " PP; echo
else
  read -r -s -p "SSH-пароль: " PASS; echo
fi

{
  echo "# Доступы SSH Hoster.by — НЕ коммитить, НЕ логировать"
  echo "HOSTER_SSH_HOST=$(q "$H")"
  echo "HOSTER_SSH_PORT=$(q "$P")"
  echo "HOSTER_SSH_USER=$(q "$U")"
  [ -n "$K" ] && echo "HOSTER_SSH_KEY=$(q "$K")"
  [ -n "$PP" ] && echo "HOSTER_SSH_KEY_PASSPHRASE=$(q "$PP")"
  [ -n "$PASS" ] && echo "HOSTER_SSH_PASSWORD=$(q "$PASS")"
} > "$OUT"

chmod 600 "$OUT"
echo
echo "Готово: $OUT (права 600). Записаны ключи (без значений):"
grep -oE '^[A-Z_]+=' "$OUT" | sed 's/=$//' | tr '\n' ' '
echo
echo
echo "Проверка доступа (выполни отдельно):"
printf 'set -a; . "%s"; set +a\nssh -o StrictHostKeyChecking=accept-new -p "${HOSTER_SSH_PORT}" "${HOSTER_SSH_USER}@${HOSTER_SSH_HOST}" "echo OK && uname -a"\n' "$OUT"
