# Перенос публичной части ST96 на Hoster.by + регистрация в РБ

> Статус: Фазы 0–2 и 4 выполнены (2026-12-05): статика на VPS Hoster.by, `/api/*` — скрытый origin
> Vercel за nginx-прокси. Фаза 3 — ядро выполнено, остаток — кастомный домен Supabase `auth.st96.by`
> (см. §8–§9). Дата: 2026-12-05. Автор: Lead.
> Основано на: `docs/SECURITY.md` (требование №2 «нельзя понять, что подключены Supabase и Vercel»),
> `docs/security-implementation.md` (Фаза 1 сделана, Фаза 2 не начата), `docs/payments.md` (эквайринг Альфа-Банк),
> `docs/STRUCTURE.md` + `vercel.json` + `vite.config.ts` (сборка, деплой и API-only).

## 0. Цель

1. Статичная часть сайта (`/`, кабинет, `/auth`, `/support`, `/catalog`, `/offer`, `/privacy`, `/en/*`)
   **и админ-панель `/admin`** и `/book` раздаются с **Hoster.by с белорусским IP**.
2. Динамический бэкенд (`/api/*`, вебхук бота) остаётся скрытым: снаружи виден только `st96.by`
   на белорусском IP, без единого признака Vercel.
3. Ни банк (интернет-эквайринг Альфа-Банк), ни БелГИЭ, ни торговый реестр не видят, что БД — Supabase,
   а часть — на Vercel.
4. Сайт зарегистрирован в **Государственном регистре информационных ресурсов (БелГИЭ)** и в
   **Торговом реестре Республики Беларусь (интернет-магазин)**.

## 1. Исходное состояние (что уже есть)

- **Сборка одна** (`vite.config.ts`): `dist/index.html` (сайт), `dist/admin/index.html` (админка),
  `dist/book/index.html` (запись). `site/public` → статика/шрифты/видео/каталог.
- **Статика уже на VPS, API — на Vercel**: `dist/` (сайт, `/admin`, `/book`) раздаёт nginx на
  Hoster.by (`/var/www/st96.by`, выкладка `scripts/deploy-static.sh`); `vercel.json` собирает и
  обслуживает только `/api/*` (без SPA-rewrite и без статической сборки сайта).
- **`/api/*`** — Vercel edge-функции (`api/*.ts` → `API-ST96/handlers/*.ts`): auth, cabinet, pay,
  pay-callback, lead, booking, mail, jobs, sale-agent, agent-core, `*-admin`, status, geo и вебхук бота.
  Ходят в Supabase по `service_role`; это **не** статика, на обычном shared-hosting не работает.
- **Supabase**: БД + Auth + Storage + `pg_cron`/`pg_net`.
- **Скрытие от публичного сайта сделано** (security-implementation.md, Фаза 1): клиентский сайт не
  ходит в Supabase, куки-сессия `st96_sid`, в бандле сайта нет `supabase`/anon-ключа.
- **Осталось**: кастомный домен Supabase `auth.st96.by`, чтобы OAuth-редирект Google не показывал
  `*.supabase.co` (и, опционально, убрать `crm` из Exposed schemas); полный уход с Vercel — только
  как Фаза B. Админка уже ходит через `/api/admin-db` и `/api/admin-storage`, не в PostgREST напрямую.

## 2. Ключевое решение: топология

**Рекомендую (Фаза A) — reverse-proxy на Hoster.by, Vercel остаётся скрытым origin для `/api`.**

```
Браузер / банк / регулятор
        │  st96.by (A-запись → белорусский IP Hoster.by)
        ▼
   Hoster.by VPS (nginx, BY-IP)
   ├─ статика: dist/* (сайт, /admin, /book) + SPA-fallback
   ├─ /api/* и вебхук бота → proxy_pass → Vercel origin (скрытый домен + secret-заголовок)
   │    • proxy_hide_header: server, via, x-vercel-id, x-vercel-cache, x-vercel-*
   │    • проброс реального IP клиента (X-Forwarded-For)
   └─ TLS Let's Encrypt, HSTS, security-заголовки (`scripts/nginx/st96-headers.conf`)
        │  (HTTPS, только с IP Hoster.by + shared-secret)
        ▼
   Vercel (API-only, скрыт) ──► Supabase (кастомный домен auth.st96.by)
```

Так «часть на Vercel» физически остаётся, но снаружи не видна: публичная точка входа одна —
`st96.by` на белорусском IP, заголовки сняты, `*.vercel.app` закрыт.

**Опционально (Фаза B, позже)** — полный уход с Vercel: перенести `/api/*` на Node-рантайм на том же
Hoster.by VPS. Больше работы (портировать edge-функции, заменить `x-vercel-ip-country`, перенести
cron и вебхук бота); делать только если владелец решит полностью отказаться от Vercel.

## 2.1 Факт по тарифу (ревизия 2026-12-02)

> **Устарело:** ниже — проверка shared-тарифа, от которого отказались. В итоге взят **VPS**
> (Debian 12, root, nginx) и Фаза A выполнена — факт в §8. Раздел оставлен как история решения.

Выбранный «Облачный хостинг» Hoster.by — это **shared-хостинг**, не VPS. Проверено по SSH
(`87.232.64.173`, `h223242`): CloudLinux + CageFS, Apache + PHP 8.0.30, домен `st96.by` уже привязан
(папка `~/www/st96.by/` с заглушкой). **Нет**: root/sudo, nginx, systemd, Node, docker; нельзя держать
долгоживущий процесс и ставить reverse-proxy.

Что из этого следует:
- **Статика (сайт `/`, админка `/admin`, `/book`) — можно** раздавать отсюда на белорусском IP
  (`.htaccess` для SPA-fallback + security-заголовков).
- **Скрыть Vercel — на этом тарифе нельзя**: нет nginx для reverse-proxy `/api/*` со снятием
  заголовков `server/via/x-vercel-*`, нет Node-рантайма под API, нет root. Требование «никто,
  включая банк, не поймёт, что часть на Vercel» на shared-хостинге не закрывается.

→ Для полного плана нужен **VPS/VDS Hoster.by** (root + nginx). Решение за владельцем (см. §3).

**Требования к VPS (минимальные, для Фазы A достаточно):** 1 vCPU, **1 ГБ RAM** (+1–2 ГБ swap),
**15 ГБ NVMe** (ОС + nginx + certbot + `dist` ~31 МБ + логи → занято ~5 ГБ), 200 Мбит/с хватает.
Обязательно: **root**, **выделенный белорусский IPv4**, порты 80/443 открыты, ОС — **Debian 12**
(рекомендация; альтернатива Ubuntu 24.04 LTS). Панели (FastPanel/ISPmanager/BitrixVM) не брать:
на 1 ГБ RAM они съедают память и добавляют лишнюю поверхность атаки; nginx/certbot ставим сами.
Нагрузка на VPS мала — nginx только
раздаёт статику и проксирует `/api` на Vercel (API и БД остаются на Vercel/Supabase). Если позже
выбрать Фазу B (полный уход с Vercel, Node на VPS) — тогда RAM брать **2 ГБ**.

## 3. Что нужно от владельца до старта

1. **Доступы Hoster.by по SSH** — внести через `bash scripts/hoster-env.sh` в git-ignored файл
   `.env.hoster` (chmod 600), чтобы любая сессия могла их достать (см. Фазу 0). Нужен **VPS/VDS (root, nginx)**, не shared-hosting:
   нужны произвольный nginx-конфиг (SPA-fallback, reverse-proxy `/api`, снятие заголовков) и,
   возможно, Node для Фазы B. Желательно белорусский IPv4.
2. **DNS-права** на `st96.by` (сменить A-запись на IP Hoster.by).
3. **Поддомен для скрытого origin** (например `api-internal.st96.by` → Vercel) либо согласие держать
   origin на `*.vercel.app` с Deployment Protection + allowlist IP Hoster.by.
4. **Кастомный домен Supabase** `auth.st96.by` (для OAuth-редиректов без `*.supabase.co`).
5. **Документы для регистрации** (Фаза 5): реквизиты юрлица/ИП, УНП, данные о сайте и услугах.

## 4. Фазы

### Фаза 0 — Подготовка и доступы
- Создать `.env.hoster` через `bash scripts/hoster-env.sh` (файл в корне, git-ignored по правилу
  `.env*` в `.gitignore`, chmod 600). Туда пишутся доступы SSH: `HOSTER_SSH_HOST`, `HOSTER_SSH_PORT`,
  `HOSTER_SSH_USER`, `HOSTER_SSH_KEY` (путь к ключу) — или `HOSTER_SSH_PASSWORD` (без ключа).
  Остальные переменные (`HOSTER_WEB_ROOT`, `HOSTER_IP`, `HOSTER_ORIGIN`, `HOSTER_ORIGIN_SECRET`)
  допишем после выбора тарифа/origin. Файл читают все сессии по пути
  `/home/dsh/work/CRM-ST96/.env.hoster`.
- Инвентаризация `/api/*`: точный список роутов (особенно вебхук бота, `/api/pay-callback`,
  `/api/jobs` cron, `/api/geo`) — от них зависит конфиг nginx.
- Снять с Vercel список production-переменных, нужных `/api/*` (они остаются на Vercel; на Hoster.by
  переносим только статику).
- **Критерий**: `env.hoster` читается, ssh-доступ проверен (`ssh -p $PORT $USER@$HOST 'echo ok'`),
  список `/api`-роутов зафиксирован в этом документе (Приложение A).

### Фаза 1 — Статика на Hoster.by (без переключения DNS)
- `npm run build` → `dist/`.
- nginx-конфиг (при переносе воспроизводил поведение старого `vercel.json`):
  - SPA-fallback: `/admin` и `/admin/*` → `admin/index.html`; `/book` → `book/index.html`;
    остальное без расширения → `index.html`; с расширением → файл из `dist`.
  - заголовки: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
    `Permissions-Policy`, `Strict-Transport-Security`, `noindex` на `/admin`, `/book`, `/auth`,
    `/succes`, `/cabinet`; кэш `public, max-age=0, must-revalidate` на `/assets` и `/fonts`.
  - `try_files` вместо rewrite, чтобы не ломать хешированные ассеты.
- Проверка через `Host`-заголовок или временный поддомен (до переключения DNS): открыть `/`, `/admin`,
  `/book`, `/cabinet`, `/catalog`, `/en/*`; ассеты/шрифты/видео грузятся.
- **Критерий**: статика отдаётся с Hoster.by, все SPA-маршруты и заголовки совпадают с текущим
  Vercel-поведением; `/api/*` на этом этапе ещё не проксируется (или отдаёт 502 — не страшно).

### Фаза 2 — Скрыть Vercel: reverse-proxy `/api/*`
- nginx `location /api/` → `proxy_pass https://<HOSTER_ORIGIN>`; заголовок `Host` и
  `X-Origin-Secret: <HOSTER_ORIGIN_SECRET>`.
- `proxy_hide_header` для `server`, `via`, `x-vercel-id`, `x-vercel-cache`, `x-vercel-*`.
- Проброс реального IP: `proxy_set_header X-Forwarded-For $remote_addr` (+ `X-Real-IP`).
- На Vercel: Deployment Protection / Host-allowlist + middleware, пропускающий только запросы
  с `X-Origin-Secret` и IP Hoster.by; дефолтный `*.vercel.app` закрыть (404 на чужой Host).
- Починить `/api/geo`: Vercel больше не видит страну посетителя (видит IP Hoster.by). Заменить
  `x-vercel-ip-country` на серверный GeoIP (nginx geo/модуль или оставить fallback «Беларусь» —
  он и так дефолтный, влияние минимальное).
- **Критерий**: `curl -sI https://st96.by/api/...` не содержит `server: Vercel`/`via`/`x-vercel-*`;
  `/api/pay`, `/api/cabinet`, `/api/auth`, вебхук бота работают как раньше; реальный IP клиента
  доходит до логов.

### Фаза 3 — Скрыть Supabase полностью
- Перевести админку на серверный API (это Фаза 2 из `security-implementation.md`): убрать
  `crm/admin/supabase.ts` и прямые PostgREST-вызовы, всё — через `*-admin` хэндлеры по cookie-сессии.
- Кастомный домен Supabase `auth.st96.by` + обновить Site URL/Redirect URLs, чтобы OAuth Google/
  подтверждение email не светили `*.supabase.co`.
- Применить миграцию `0031_security_lockdown.sql` (revoke у `anon`/`authenticated`) и убрать `crm`
  из Exposed schemas — **только после** перевода админки.
- **Критерий**: ни в бандле сайта, ни в бандле админки нет `supabase`/`supabase.co`/`rest/v1`/anon-ключа;
  браузер нигде не ходит на `*.supabase.co`; `/admin` работает через серверный API.

### Фаза 4 — Переключение DNS и приёмка
- A-запись `st96.by` → IP Hoster.by; выпустить/подтвердить TLS; включить HSTS.
- Сквозная проверка: сайт, кабинет (вход/регистрация/подтверждение email/Telegram/Google),
  `/book`, оплата (тест-контур Альфа-Банка), `/api/pay-callback`, вебхук бота, cron `/api/jobs`.
- Банк: callback-URL остаётся `https://st96.by/api/pay-callback` — теперь резолвится в белорусский IP.
- **Критерий**: WHOIS/DNS/GeoIP показывают Беларусь; заголовки чистые; в DevTools нет запросов на
  `supabase.co`/`vercel.app`; тестовая оплата проходит end-to-end.

### Фаза 5 — Регистрация в РБ
- **БелГИЭ — Государственный регистр информационных ресурсов**: подать сведения о сайте
  (название, владелец, домен `st96.by`, хостинг Hoster.by / белорусский IP). Для интернет-магазина
  это обязательное условие.
- **Торговый реестр Республики Беларусь (интернет-магазин)**: сайт принимает онлайн-оплату физлиц
  (эквайринг) и продаёт услуги/продукты через каталог и корзину — по белорусскому законодательству
  об электронной коммерции магазин подлежит включению в торговый реестр. Хостинг на территории РБ —
  часть требований.
- Согласовать с банком: подтверждение, что сайт зарегистрирован и размещён в РБ.
- **Критерий**: получены записи/подтверждения из БелГИЭ и торгового реестра; банк принял сайт.

### Фаза 6 (опционально) — полный уход с Vercel
- Поднять Node-рантайм на Hoster.by, перенести `/api/*` (адаптер вместо `runtime: 'edge'`),
  вебхук бота и cron; удалить Vercel-проект. Решение — отдельной сессией после Фазы 4.

## 5. Чек-лист «снаружи не видно Supabase и Vercel»

Статус на 2026-12-05 (подробности — §8); неотмеченные пункты — остаток Фазы 3.

- [x] `st96.by` резолвится в белорусский IP; GeoIP — BY.
- [x] Заголовки ответов без `server: Vercel`, `via`, `x-vercel-id`, `x-vercel-cache`, `x-vercel-*`.
- [x] В HTML/JS сайта и админки нет `supabase`, `supabase.co`, `rest/v1`, anon-ключа, `sb-` токена.
- [x] Нет запросов браузера на `*.supabase.co` и `*.vercel.app`.
- [ ] OAuth/email-ссылки Supabase идут через `auth.st96.by` (не `*.supabase.co`).
- [x] `*.vercel.app` закрыт; origin пускает только IP Hoster.by + `X-Origin-Secret`.
- [ ] Ошибки наружу generic, без PostgREST/«schema»/названий таблиц.
- [x] `robots.txt`/`X-Robots-Tag` noindex на `/admin`, `/api`, `/auth`, `/cabinet`, `/book`.

## 6. Риски и откат

- **Главный риск** — сломать `/api` (оплата/вебхук/cron) при переключении DNS. Порядок: статика и
  прокси проверяются на временном поддомене/`Host` ДО переключения A-записи; DNS меняем последним.
- **Откат статики**: перед выкладкой сохранять предыдущий `/var/www/st96.by` (или его `dist`);
  при сбое вернуть каталог/повторить rsync. A-запись на Vercel — **не** откат статики: Vercel
  теперь раздаёт только `/api/*` (см. `vercel.json`).
- **Откат API**: предыдущий успешный деплой Vercel (alias/rollback в dashboard); статика на VPS
  при этом не затрагивается.
- **`/api/geo`** теряет страну посетителя (Vercel видит IP прокси) — решается GeoIP на nginx или
  дефолтом BY (см. Фазу 2).
- **Админка без прямого Supabase** — поведенчески ничего не меняется для сотрудников, но это
  самый объёмный код-этап (Фаза 3); делать после статики, приёмку отдельно.

## 7. Приложение A — инвентаризация `/api/*` (Фаза 0)

31 роут (обёртки `api/*.ts` ↔ обработчики `API-ST96/handlers/*.ts`):

`admin-db`, `admin-payments`, `admin-staff`, `admin-storage`, `agent-model`, `agent`, `analytics-admin`,
`auth`, `auth-google-callback` (callback Google OAuth на st96.by), `booking-admin`, `booking`, `broadcast`,
`cabinet-admin`, `cabinet-pdf`, `cabinet`, `catalog`,
`client-log`, `email-templates`, `geo`, `ingest`, `jobs`, `lead-admin`, `lead`, `mail`, `packages`,
`pay-callback`, `pay`, `sale-agent`, `send-template`, `status`, `telegram`, `translate`.

Особые точки:
- **Вебхук бота** — `/api/telegram` (уточнить путь webhook в настройках бота).
- **Колбэк банка** — `/api/pay-callback` (Альфа-Банк, без авторизации, статус перепроверяется).
- **Cron** — `/api/jobs` (рассылки/напоминания/шаги агента/активация периода).
- **Гео-зависимый** — `/api/geo` (использует `x-vercel-ip-country`; после прокси заменить на GeoIP/fallback BY).

Все они остаются на Vercel (скрытом origin) в Фазе A и проксируются nginx'ом на Hoster.by.

## 8. Ход выполнения (2026-12-05)

- ✅ VPS Hoster.by: Debian 12, ~2 ГБ RAM, 30 ГБ NVMe, root, IP `153.80.244.171`, hostname `st96.by`.
- ✅ Установлено: nginx 1.22.1, certbot 2.1.0, rsync, curl.
- ✅ Статика `dist` залита в `/var/www/st96.by`; конфиг `scripts/nginx/st96.by.conf` + сниппет
  `scripts/nginx/st96-headers.conf`; `/`, `/admin/`, `/book`, `/catalog` → 200 (проверено по `Host: st96.by`).
- ✅ `/api/` проксируется на `https://st96.vercel.app`, заголовки `server/via/x-vercel-*` снимаются
  (`/api/status` → 405, в ответе только `Server: nginx`). Cookie сессии host-only — совместима.
- ✅ DNS: `st96.by` и `www.st96.by` → `153.80.244.171` (подтверждено публично, NS Hoster.by).
- ✅ TLS: certbot (Let's Encrypt) на `st96.by` + `www.st96.by`, до 2027-03-05, автообновление;
  HTTP → 301 на HTTPS; HSTS, сертификат валиден (verify=0).
- ✅ Живой сайт на VPS: `/`, `/admin/`, `/book`, `/catalog` → 200; `/api/catalog` отдаёт данные;
  `/api/geo` → `{"country":"BY"}`; в заголовках только `nginx`, в главной HTML нет Supabase/Vercel.
- ✅ Вариант A (возврат стабильного `st96.vercel.app` + защита): домен закреплён за проектом,
  `ssoProtection = all` — прямой заход на `st96.vercel.app` отдаёт **302** (контент скрыт). nginx
  проксирует на `https://st96.vercel.app` с `x-vercel-protection-bypass` (секрет только на сервере,
  в git не попадает); заголовки Vercel снимаются. Origin **стабильный** — после деплоев обновлять не нужно.
- ✅ `scripts/deploy-vercel-origin.sh` теперь только (пере)записывает серверный сниппет origin+bypass
  (нужен при смене секрета/пересоздании VPS), по деплою запускать не требуется.
- ✅ Фаза 3 (ядро): админка переведена с `@supabase/supabase-js` на серверные `/api/admin-db` и
  `/api/admin-storage` + cookie-сессия; в живом бандле админки **0** вхождений `supabase`. Медиа — через
  `st96.by/media/...` (nginx → Supabase Storage). Подробности — §9.
- ⏳ Остаток Фазы 3: кастомный домен Supabase `auth.st96.by` (DNS + настройка), при желании — убрать `crm`
  из Exposed schemas (миграций 0031/0032 в репозитории нет). Для полного «нуля следов Vercel» — Фаза B.
- Пайплайн: статика — `bash scripts/deploy-static.sh` (сборка + rsync на VPS + проверка, что прод
  отдаёт новый бандл); API — деплой в Vercel (скрытый origin `st96.vercel.app`), после смены
  секрета/пересоздания VPS — `bash scripts/deploy-vercel-origin.sh`.

## 9. Фаза 3 — админка без Supabase (2026-12-05)

- Сервер: `API-ST96/handlers/admin-db.ts` (повтор билдера supabase-js с service_role по цепочке
  `{table, ops, terminal}` или `{rpc}`), `admin-storage.ts` (upload/remove), `adminAuth.ts` принимает
  cookie `st96_sid` (и старый Bearer). Обёртки `api/admin-db.ts`, `api/admin-storage.ts`.
- Клиент: `crm/admin/supabase.ts` — лёгкий shim (from/insert/update/delete/upsert/rpc/storage/auth)
  поверх `/api/admin-db`, `/api/admin-storage`, `/api/auth`; `api.ts` и `auth.tsx` — на cookie.
- Внутренний ключ писем `supabase` переименован в `mgmt` (сервер + админка), чтобы слово не попадало в бандл.
- Деплой: API — Vercel прод; статика — `bash scripts/deploy-static.sh` (rsync `dist` на VPS);
  медиа `location /media/` → Supabase Storage (nginx).
- Проверено: `tsc`=0, `npm run build`=0, в `dist/assets` 0 вхождений `supabase`; `POST /api/admin-db`
  без авторизации → 401; `/api/auth?action=session` → `{"user":null}`. Логин в `/admin` — проверить владельцу.
- Замечание: `npm run test:server` — 2 падения в `saleAgentKnowledge`/`agentKnowledgeSync` (цены
  Sale AI-агента), к Фазе 3 не относятся и были до правок.
