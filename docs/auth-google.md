# Вход через Google на st96.by (OAuth на своём домене)

## Зачем

При входе через Google на экране показывается `*.supabase.co`, хотя имя приложения в Google Console —
«ST96». Причина: пока бренд в Google не верифицирован, Google показывает не имя, а **домен
редиректа** (`ljatihrxi…supabase.co`), а редирект идёт через Supabase. Решение — пропустить OAuth-обмен
через наш домен: Google тогда показывает `st96.by`. Сессию по-прежнему выдаёт Supabase Auth.

Подробности кода: `crm/server/googleOAuth.ts` (логика), `API-ST96/handlers/authGoogleCallback.ts` +
`api/auth-google-callback.ts` (точка входа), `API-ST96/handlers/auth.ts` (старт), тесты
`crm/server/googleOAuth.test.ts`.

## Как включить (владельцу)

1. **Google Cloud Console → Google Auth Platform → Clients** → Web-клиент
   (`821008747931-…apps.googleusercontent.com`) → **Authorized redirect URIs** добавить:
   `https://st96.by/api/auth-google-callback`
   (существующий callback Supabase `…supabase.co/auth/v1/callback` не трогать — он нужен для
   подтверждения email и fallback).
2. **Vercel → проект → Settings → Environment Variables** (Production), добавить:
   - `GOOGLE_CLIENT_ID` — Client ID из Google Console;
   - `GOOGLE_CLIENT_SECRET` — Client Secret (пометить **Sensitive**);
   - `GOOGLE_REDIRECT_URI` = `https://st96.by/api/auth-google-callback` (рекомендуется — фиксирует
     origin независимо от `www`).
3. Передеплоить API (push в `main` → Vercel).
4. Проверить в инкогнито: `/auth` → «Авторизоваться через Google» → на экране Google
   «Переход в приложение „st96.by"».

> **Важно:** `GOOGLE_CLIENT_ID` обязан **совпадать** с Client ID провайдера Google, заданным в
> Supabase Dashboard → Authentication → Providers → Google. GoTrue проверяет `aud` в id_token против
> этого Client ID — при расхождении вход не сработает, а при разных `sub` возможен дубль аккаунта.
> Это тот же Web-клиент `821008747931-…`, к которому добавляется redirect на `st96.by`.

Пока `GOOGLE_CLIENT_ID/SECRET` не заданы, `action=google` автоматически работает по-старому (через
Supabase) — переключение без простоя.

## Безопасность (что сделано)

- **state** — случайные 32 байта только в зашифрованной HttpOnly-cookie (`st96_oauth`, 10 мин);
  сравнение с `state` из URL в постоянном времени → защита от CSRF/подмены кода.
- **PKCE S256** — `code_verifier` не покидает зашифрованную cookie, Google получает только
  `code_challenge`; код бесполезен без verifier.
- **nonce** — Google получает `hex(sha256(nonce))`, Supabase (GoTrue) получает сам `nonce` и сверяет
  хеш с claim → перехваченный/чужой id_token не подойдёт.
- **redirect_uri** — один, задаётся на сервере (env), без домена из запроса; код меняется только
  server-to-server вместе с `client_secret` (секрет наружу не уходит).
- **анти-open-redirect** — возврат только на относительный путь того же сайта (`safeRedirect`).
- **cookie** — `st96_oauth`: HttpOnly, SameSite=Lax, Secure на https, одноразовая (гасится в callback);
  сессия — прежний `st96_sid`.
- **id_token** проверяет Supabase (подпись, `iss`, `aud`, `exp`); дополнительно не пускаем
  `email_verified=false`.
- **таймаут** на обмен кода (10 с), **ошибки наружу generic** (`/auth?error=google`), в логи — только
  код причины, без токенов.

## Не решено (вне этой задачи)

- Подтверждение email и ссылки восстановления Supabase по-прежнему идут через `*.supabase.co` — это
  кастомный домен `auth.st96.by` (платный аддон), см. `docs/hosting-migration.md`.
- Верификация бренда в Google (имя «ST96»/«st96.by» + логотип на экране согласия) теперь возможна
  бесплатно: редирект на `st96.by` (домен подтверждён, TXT `google-site-verification` в DNS). Логотип
  120×120 — `brand/oauth/app-logo-stacked-120.png`.
