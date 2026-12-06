#!/usr/bin/env bash
# Пост-деплой smoke-проверка st96.by.
#
# Зачем: 2026-11-30 прод отдал страницу без CSS. Причина — catch-all (тогда в vercel.json,
# теперь в nginx) отдавал index.html на несуществующий /assets/*.css, а заголовок Cache-Control
# был "immutable" на год: браузер закэшировал text/html вместо CSS и блокировал
# стили, обычный reload не помогал. Правило: после каждого деплоя проверять, что
# все ассеты из HTML отдаются 200 с правильным MIME и что файловые пути не
# фолбэчатся на index.html с immutable.
#
# Использование: ./scripts/smoke-deploy.sh [base_url]
#   ./scripts/smoke-deploy.sh                 # прод
#   ./scripts/smoke-deploy.sh http://localhost:4173
set -uo pipefail

BASE="${1:-https://st96.by}"
fail=0
say_fail() { echo "FAIL $*"; fail=1; }

echo "== $BASE =="

echo "-- главная --"
home="$(curl -sS -H 'Cache-Control: no-cache' "$BASE/?smoke=$RANDOM")" || say_fail "главная не открылась"
if printf '%s' "$home" | grep -q "процессе разработки"; then
  echo "OK   плашка «сайт в разработке» в HTML"
else
  say_fail "плашки нет в HTML главной"
fi

echo "-- ассеты: 200 + MIME --"
assets="$(printf '%s' "$home" | grep -oE '/assets/[^"]+\.(css|js)' | sort -u)"
[ -n "$assets" ] || say_fail "в HTML нет ссылок на /assets/*"
while IFS= read -r a; do
  [ -n "$a" ] || continue
  read -r code ctype < <(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$BASE$a")
  case "$a" in
    *.css) want="text/css" ;;
    *.js)  want="javascript" ;;
    *)     want="" ;;
  esac
  if [ "$code" = "200" ] && printf '%s' "$ctype" | grep -q "$want"; then
    echo "OK   $code $ctype $a"
  else
    say_fail "$code $ctype $a (ждали 200 + $want)"
  fi
done <<< "$assets"

echo "-- нет immutable-фолбэка под /assets и /fonts --"
for probe in /assets/__smoke_nope__.css /fonts/__smoke_nope__.woff2; do
  headers="$(curl -sI "$BASE$probe")"
  code="$(printf '%s' "$headers" | awk 'toupper($1)=="HTTP/2"||toupper($1)=="HTTP/1.1"{print $2; exit}')"
  ctype="$(printf '%s' "$headers" | awk 'tolower($1)=="content-type:"{print $2; exit}' | tr -d '\r')"
  if printf '%s' "$headers" | grep -qi '^cache-control:.*immutable'; then
    say_fail "$probe отдаётся с immutable (фолбэк залипнет в браузере на год)"
  else
    echo "OK   $probe -> $code $ctype (без immutable)"
  fi
done

echo "-- страницы --"
for p in / /privacy /offer /en /en/privacy /en/offer /book /cabinet /admin; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -H 'Cache-Control: no-cache' "$BASE$p")"
  if [ "$code" = "200" ]; then echo "OK   200 $p"; else say_fail "$code $p"; fi
done

echo "-- внедряемый виджет Sale AI-агента --"
# Права 0600 в сборке дали прод-403: клиент не мог подключить скрипт к своему сайту.
read -r code ctype < <(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$BASE/embed/sale-agent.js")
if [ "$code" = "200" ] && printf '%s' "$ctype" | grep -q javascript; then
  echo "OK   200 $ctype /embed/sale-agent.js"
else
  say_fail "$code $ctype /embed/sale-agent.js (ждали 200 + javascript)"
fi

echo "-- API (без БД-ошибок) --"
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/geo")"
[ "$code" = "200" ] && echo "OK   200 /api/geo" || say_fail "$code /api/geo"

echo "-- API Sale AI-агента --"
# /api/sa отвечает 4xx на неправильный запрос — это нормально; 5xx и HTML-фолбэк — нет.
sa="$(curl -s -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/api/sa?action=product_list")"
sa_code="$(printf '%s' "$sa" | tail -1)"
sa_body="$(printf '%s' "$sa" | head -n -1)"
case "$sa_code" in
  5*) say_fail "$sa_code /api/sa — ошибка сервера" ;;
  200|400|401|403|404)
    if printf '%s' "$sa_body" | grep -q '"ok"'; then
      echo "OK   $sa_code /api/sa (JSON)"
    else
      say_fail "$sa_code /api/sa — не JSON (фолбэк на index.html?)"
    fi
    ;;
  *) say_fail "$sa_code /api/sa" ;;
esac

sas="$(curl -s -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/api/sa-summary")"
sas_code="$(printf '%s' "$sas" | tail -1)"
sas_body="$(printf '%s' "$sas" | head -n -1)"
if [ "$sas_code" = "200" ] && printf '%s' "$sas_body" | grep -q '"ok":true'; then
  echo "OK   200 /api/sa-summary"
else
  say_fail "$sas_code /api/sa-summary — ${sas_body:0:120}"
fi

echo
if [ "$fail" = "0" ]; then
  echo "SMOKE OK"
else
  echo "SMOKE FAILED — смотреть строки FAIL выше"
fi
exit "$fail"
