# Внедрение усиления безопасности — порядок и откат

Дата: 2026-11-30. Статус: Фаза 1 реализована в коде; Фаза 2 — следующая итерация.
Ключевой документ: docs/SECURITY.md (13 пунктов чек-листа).

## Что уже сделано в коде (Фаза 1 — скрыть Supabase от публичного сайта)

1. **Серверный прокси авторизации** /api/auth (HTTP-only cookie st96_sid, AES-GCM-шифрование):
   - crm/server/authSession.ts — шифрование cookie + resolveUser (авто-обновление токена);
   - API-ST96/handlers/auth.ts + api/auth.ts — действия session/signin/signup/setSession/refresh/
     resend/telegram/google/logout.
2. **Клиентский сайт переведён на cookie** — site/src/lib/auth.ts; Auth.tsx, Cabinet.tsx, Succes.tsx
   больше не используют Supabase; site/src/lib/supabase.ts удалён.
3. **Сервер принимает cookie** — cabinet.ts (getUser) и cabinet-pdf.ts читают cookie (Bearer остался
   для обратной совместимости с админкой).
4. **Hardening сборки/заголовков** — source maps выключены (vite.config.ts); заголовки статики
   задаёт nginx (`scripts/nginx/st96-headers.conf`): nosniff, X-Frame-Options, Referrer-Policy,
   Permissions-Policy, HSTS; noindex на /cabinet, /succes. Vercel (`vercel.json`) оставлен только
   для `/api/*`.

Результат: в JS-бандле публичного сайта нет ни «supabase», ни «supabase.co», ни «rest/v1», ни
anon-ключа, ни sb- токена. Браузер посетителя общается только с st96.by.

## Что осталось (Фаза 2 и далее) — НЕ в этой итерации

- Админка (crm/admin) пока использует Supabase напрямую: её бандл содержит supabase. Это внутренний
  инструмент; перевод на серверный API — пункты 5–6 чек-листа SECURITY.md.
- Миграция 0031 (revoke у anon/authenticated) — применять ТОЛЬКО после перевода админки.
- Прокси перед Vercel (Cloudflare) для снятия заголовков server/via/x-vercel-* — инфраструктура.
- Кастомный домен Supabase (auth.st96.by), чтобы и OAuth-редирект Google не показывал *.supabase.co.

## Порядок деплоя Фазы 1 (владелец)

1. В Vercel добавить env (Sensitive): SESSION_SECRET (случайная строка, 32+ байта). Без него
   cookie шифруется service_role-ключом (работает, но ротация сессий грубее).
2. Развернуть код (deploy). Клиентский сайт и кабинет должны работать без изменений для клиентов:
   вход/регистрация/подтверждение email/Telegram/Google/кабинет/документы.
3. Проверить: зайти, выйти, войти по email, подтвердить email, войти через Telegram, через Google;
   открыть документ (PDF); убедиться, что в DevTools → Network нет запросов на supabase.co от сайта.

## Откат Фазы 1

- Откатить деплой (вернуть предыдущий коммит). Изменения обратимы: старые пути (Bearer) в
  cabinet.ts/cabinet-pdf.ts сохранены, cookie просто перестанет использоваться.
- site/src/lib/supabase.ts восстановить из git (git checkout -- site/src/lib/supabase.ts), вернуть
  Auth/Cabinet/Succes к прежней версии.

## Порядок Фазы 2 (следующая итерация, отдельная сессия)

1. Перевести crm/admin на серверный API (убрать crm/admin/supabase.ts, все supabase.from).
2. requireAdmin — читать cookie-сессию.
3. Применить миграцию 0032_staff_roles.sql (роли) и внедрить проверку ролей в *-admin обработчики.
4. Применить 0031_security_lockdown.sql + убрать crm из Exposed schemas.
5. Cloudflare-прокси + кастомный домен Supabase + MFA + ограничение регистрации.

Безопасность превыше скорости: каждый шаг — отдельный deploy + проверка, с возможностью отката.
