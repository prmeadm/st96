# Передача проекта ST96 в новую сессию

> **2026-12-29, выложено (push `main` + `deploy-static.sh`):** Sale AI-агент — PoW-челлендж для новых IP/visitor_id: перед первым `chat` с нового (IP, visitor_id) сервер отдаёт 403 `challenge_required` с `{salt, difficulty, expires, token}` (HMAC-SHA256, TTL 5 мин, привязка к агенту+visitor+IP); виджет решает SHA-256 PoW (`crm/server/saleAgent/challenge.ts`, встроенный sha256Hex в виджете, difficulty по умолчанию 4 ≈ 150 мс) и повторяет запрос с `pow`; после решения — pass-токен на 24 часа (`sa_pass` в cookie `HttpOnly SameSite=None` + в теле ответа, виджет дублирует в localStorage на случай блокировки сторонних cookie) и `Set-Cookie`; CORS теперь отражает Origin + `Access-Control-Allow-Credentials: true` (иначе cookie не примется), `fetch` виджета — `credentials: 'include'`. Секрет — `SA_CHALLENGE_SECRET` или `SUPABASE_SERVICE_ROLE_KEY`; при их отсутствии/без IP челлендж не блокирует. Проверено: `test:server` 454/454 (6 тестов challenge + PoW виджета + wiring), `tsc -b`, `npm run build`; коммит `9fd088e`. Фикс `f9e4e5c`: pass-токен возвращается и при ошибке chat (лимит/LLM), виджет сохраняет его из любого ответа. Живой прогон прода: `POST /api/sa?action=chat` с новым `visitor_id` → `403 challenge_required`; после решения PoW (difficulty 4) → `400 bad_request` (пустое сообщение, без траты кредитов) + `pass` в теле + `Set-Cookie: sa_pass=…`.
> **2026-12-29, выложено (push `main` + `deploy-static.sh`):** Sale AI-агент — этап 1 защиты от абьюза: лимиты по IP (в минуту 15 и в сутки 200) в `agent.limits` (`ip_messages_per_min`, `ip_messages_per_day`). Миграция `0081_sale_agent_rate_limits.sql` (таблица `crm.sale_agent_rate` + атомарный RPC `sale_agent_rate_bump`) **применена в проде**. Код: `crm/server/saleAgent/rateLimit.ts`, проверка в `chat()` до создания диалога и вызова LLM, IP берётся из `x-real-ip` (ставит nginx), fallback — последний элемент `X-Forwarded-For`, IPv6 группируется по /64. Ответ при лимите: 429 + `Retry-After` + `retry_after` в теле (`rate_limited` — минута, `daily_limit` — сутки), виджет ставит отправку на паузу на `retry_after`; поля лимитов добавлены в админку. Проверено: `test:server` 446/446, `tsc -b`, `npm run build`, `smoke-deploy.sh` → SMOKE OK, Vercel Ready, прод-виджет = dist (sha256 `291e875f…`). Коммит `e2299c3` (вместе с ранее не запушенным `c1d7e2e` — фикс приветствия).
> **2026-12-29, выложено (push `main` + `deploy-static.sh`):** пакеты Sale AI-агента — новые цены и кредиты (`agent-start` 100/333 — полноценный месячный пакет, не 7 дней; `agent-basic` 245/817, `agent-professional` 480/1 600, `agent-business` 780/2 600), всем по 1 сайту, скидка второго сайта только Профессиональный −25% / Бизнес −35% (кнопка «Добавить второй сайт», автоскидка в корзине/заказе/продлении), годовой период получает кредиты ×12, бесплатный триал и `grant_trial` удалены. Миграции `0072_sale_agent_prices_credits_second_site.sql`, `0073_fix_agent_business_professional_prices.sql` и `0074_swap_second_site_discounts.sql` **применены в проде** (0073 переставляет Бизнес/Профессиональный, 0074 исправляет проценты второго сайта в автопродлении); `/api/packages` уже отдаёт цены/кредиты/скидку −27% (включая Старт). Код: `Pricing.tsx`, `Cabinet.tsx`, `API-ST96/handlers/cabinet*.ts`, `crm/server/packagePricing.ts`, `crm/shared/data/{services,content.en,saleAgentKnowledge}.ts`. Проверено: `tsc -b`, `npm run build`, `npm run test:server` (423/423). `./scripts/smoke-deploy.sh` после деплоя.
> Обновлено: 2026-12-05. Проект на сервере: `/home/dsh/work/CRM-ST96` (на маке владельца — `/Users/dmitriy/Documents/Cloude/St96`). Ветка `main`; статика st96.by — nginx на VPS Hoster.by, `/api/*` — скрытый origin Vercel.
> Начать так: прочитать `CLAUDE.md`, затем `site/BRAND.md` (бренд — стиль «бредовый» по умолчанию, обязателен перед любой вёрсткой), затем `docs/PLATFORM.md` (архитектура, секреты, подробные заметки по каждой доработке), затем этот файл.

## Что это
Собственная платформа вместо ChatPlace для студии ST96: Telegram-бот `@st96_leads_bot`, лиды и клиенты в Supabase, передача диалога человеку, админка `/admin`, воронки, рассылки, шаблоны, агент на бесплатной модели Gemini, запись на встречу `/book`, аналитика. Языки RU и EN. ChatPlace только эталон UX.

## Что готово и выложено (всё проверено на проде)
- **Бот и заявки:** вебхук, клиенты, согласие, `/start`, `/stop`, темы в группе «Лиды ST96», разбор заявок (сайт, стенд, группа), ручное добавление заявки текстом из Telegram, правка карандашом, удаление клиента и заявки, ссылки на ники/телефон/почту в админке.
- **Воронки:** движок и визуальный конструктор (на весь экран), блок «Запись на встречу», условия и действия, задержки через pg_cron.
- **Рассылки и шаблоны:** рассылки с медиа и сегментами, шаблоны с фото, видео (камера устройства), голосом, фильтрами и рейтингом популярности.
- **Агент:** задания с согласованием плана, импорт клиентов из экспорта группы, выбор модели и своих моделей, перевод на английский (Gemini).
- **Услуги только с сайта:** `crm/server/catalog.ts` строится из `crm/shared/data/services.ts` и `content.en.ts`; старые услуги остались только в истории заявок.
- **Продюсирование — направления:** 8 направлений-услуг (`crm/shared/data/services.ts` → поле `offers`, ключи `producing-*`) видны и на сайте, и в каталоге CRM (дропдаун заявки, фильтры, сегменты, автодетект по тексту). Страница `/producing`: hero — вертикальное видео 1080×1920 28с (`site/public/video/producing/offers-{ru,en}.mp4`, Remotion-исходник вне репозитория в `~/work/vprojects/st96-producing-video`) + галерея карточек с анимированными сценами и кнопкой «Заказать» (компонент `site/src/components/sections/ProducingGallery.tsx`, сцены — в `site/src/data/solutionScenes.ts` по ключам `producing-*`).
- **Запись на встречу `/book`:** общее расписание, порядок «формат, день и время, услуга (с пунктами), контакты», маска телефона по стране (по IP), подстановка контактов клиента по личной ссылке `?c=`, кнопка «Из Telegram» (бот по токену), цель встречи списком, общая ссылка Google Meet, заявка лично администратору (@studia96 по умолчанию) с кнопками решения, календарь по услугам и выходным в админке, бронирование слота из админки.
- **Аналитика:** токены и деньги (эквивалент платного тарифа) по моделям и функциям, события шаблонов, период на выбор.
- **Админка:** светлая, бренд Unbounded + Inter, акцент acid `#d8ff3f`; уведомление «Вышла новая версия» для устаревших вкладок.

## Как запустить и проверить
- `npm install`, `npm run dev` (сайт), сборка `npm run build`.
- Типы: `npx tsc -b` и `npx tsc -p tsconfig.node.json --noEmit`.
- Тесты серверной логики: `npm run test:server` — 310 проходят (проверено 2026-12-05).
- Деплой: статика — `bash scripts/deploy-static.sh` (сборка + rsync `dist` на VPS), только это обновляет st96.by; `/api/*` — деплой Vercel из `main`. Пуш в `main` статику на VPS не обновляет. Каждый деплой согласовывается с владельцем отдельно.
- **Перед коммитом:** стейджить только точные пути (`git add <path>`) и смотреть `git diff --cached --name-status`. В этом репо НИКОГДА `git add -A` / `git commit -a`: в рабочем дереве бывают чужие незакоммиченные правки (`graphify-out/`, `docs/cabinet/*.png`). В коммите — только ожидаемые файлы (`git show --stat HEAD`). Случайно застейдженные файлы с необновлёнными импортами уже роняли сборку Vercel 2026-11-30.
- **Перед пушем:** сборка зелёная (`npm run build`), `origin/main` сверен с `HEAD`. Упавшая сборка на Vercel алиас не переключает — прод остаётся на прошлом рабочем деплое.
- **После деплоя:** `./scripts/smoke-deploy.sh` → `SMOKE OK` (все `/assets/*` из HTML — 200 + правильный MIME, ключевые страницы, `/api/geo`). Проверять публичный `https://st96.by`, а не `*.vercel.app` (там Deployment Protection → 302).
- **Кэш ассетов:** на `/assets/*` и `/fonts/*` нельзя вешать `immutable`: catch-all в nginx (`try_files … /index.html`) отдаёт `index.html` на отсутствующий файл, и браузер кэширует `text/html` вместо CSS на год (инцидент 2026-11-30, прод был без стилей). Сейчас — `public, max-age=0, must-revalidate`. При смене состава классов Tailwind хэш имени файла меняется сам, и браузер подтянет новый CSS без ручной чистки кэша.
- Миграции Supabase (ref `ljatihrxiuouukakbdtb`) применены по `0024` включительно (2026-11-26, agent через pooler `aws-0-eu-west-1.pooler.supabase.com`, креды `~/.dsh/supabase.env`). `0022` исправлен (`to_jsonb(…::text)`). Кабинет: таблицы, функции `cabinet_confirm_payment`/`cabinet_void_order`/`create_renewal_orders`/`expire_cabinet_orders`/`activate_pending_periods`, cron `st96-*`.
- Граф кода: перед вопросом по коду `graphify-ds query "<вопрос>"`, после правок `graphify-ds . --update --no-viz` и `python3 scripts/graph-sections.py`.

## Секреты (только в Vercel, в код и чат не попадают)
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `INGEST_SECRET`, `LLM_API_KEY` (`LLM_BASE_URL`, `LLM_MODEL` необязательны, свои модели `LLM_KEY_*`), реклама: `META_*`, `TIKTOK_*`. Для сайта и админки: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TG_GROUP_ID`. После изменения переменной нужен новый деплой.

Почта кабинета (`2026-11-27`): `MAILRU_SMTP_USER` = `MAIL_FROM` = `support@st96.by`, домен на mail.ru (MX `emx.mail.ru`), SMTP `smtp.mail.ru:465`. `MAIL_WORKER_SECRET` и эти адреса сохранены локально в `~/.dsh/st96-mail.env` (chmod 600, вне репозитория) — оттуда агент берёт значение, чтобы дёргать `POST /api/mail`; у владельца не переспрашивать. Пароль приложения `MAILRU_SMTP_PASSWORD` есть только в Vercel (Sensitive). Отправка проверена реальным письмом: `{"sent":1,"failed":0}`. **С 2026-12-27 вручную `/api/mail` не дёргают**: воркер запускается сам каждую минуту из тика `/api/jobs` (поле `mail` в ответе тика). **С 2026-12-28 дубли исключены** (коммит `56efdd2`, миграция `0070_outbox_claim.sql`, применена к проду): строки очередей закрепляются функциями `crm.claim_email_outbox` / `claim_telegram_outbox` / `claim_document_outbox` (`FOR UPDATE SKIP LOCKED`, колонка `locked_at`, захват истекает через 5 минут), наложившийся запуск строку не увидит; доступ к функциям только `service_role`.

## Правила владельца
- Политику конфиденциальности не трогать.
- Ключи и пароли вручную не вводить: их добавляет владелец; вход в Supabase и админку владелец делает сам во встроенном браузере.
- Пуш в `main` только после подтверждения. После выкладки проверять на проде.
- Бренд сайта не терять: всегда начинать с `site/BRAND.md` (стиль «бредовый» по умолчанию) — Unbounded + Inter, палитра ink/paper/acid/violet/pink/cyan; цвета/шрифты только токенами из `site/src/index.css`; новые блоки — строго по гиду.
- Рабочая папка только для продукта; видео и презентации живут в `Documents/Cloude/Prodaction`.

## Известные ограничения и хвосты
- **Камера iPhone в Safari:** Safari отдаёт сайту одну камеру, выбирает её macOS; в окне «Снять» есть подсказки и диагностика. Программно переключить нельзя (Chrome показывает список).
- **Google Meet:** одна общая комната на все видеозвонки (`booking_meet_default`); уникальная комната на встречу и учёт занятости из Google Calendar требуют OAuth (не сделано).
- **Токены ИИ:** учёт идёт с 2026-10-20; у `gemini-3.1-flash-lite` цена на странице Google не опубликована, подставлена как у 3.5 Flash-Lite (помечена оценкой, редактируется в «Аналитике»).
- **Маска телефона:** лимит цифр по длине мобильного номера страны; у стран с разной длиной (например Австрия) может быть короче реального.
- **Галочка согласия на /book** отмечена по умолчанию по просьбе владельца; по GDPR и закону о персональных данных обычно нужно активное согласие, решение за владельцем.
- Главный сайт `st96.by` всё ещё берёт шрифты у Google Fonts (на `/book` они свои, `site/public/fonts`).
- Тестовые данные в базе: клиент `@studia96` (аккаунт владельца), тестовые записи на 20–22 октября (в том числе отменённые).
- Шумное логирование `tracedRepo` можно убрать.

## Sale AI-агент как продукт под клиента (2026-12-05, не задеплоено)

Код готов, миграция `0051_sale_agent_module.sql` **применена в проде** Supabase. На прод ещё не выложено:
нужен апрув владельца на push в `main` (Vercel поднимет `/api/sa`) и `bash scripts/deploy-static.sh`
(статика + `/embed/sale-agent.js`).

- Публичный API `/api/sa`: `config|chat|lead|event`, ключ `sa_…`, CORS, лимиты, коды
  `bad_key/agent_paused/insufficient_credits/rate_limited/llm_error`.
- Доставка заявок клиенту: email (`email_outbox`, шаблон `agent_lead`), Telegram его бота, webhook с
  HMAC-SHA256. В ST96 заявки не уходят.
- Экземпляр создаётся сам после оплаты пакета `kind='agent'` (`ensureAgentForOrder` →
  `crm.sale_agent_provision`), повторный вызов идемпотентен.
- Кабинет: вкладка «Продукты» (`#cabinet-products`, экран `#cabinet-product-<id>`) с подтабами
  Подключение / Заявки / База знаний и виджет / Тариф и кредиты / Поддержка.
- Админка: блок «Продукты Sale AI-агента» в карточке клиента + страница `/errors` (техжурнал
  `sale_agent_errors`, клиенту недоступен).
- Embed: `site/public/embed/sale-agent.js` (Shadow DOM, без eval/CDN), демо — `/embed/demo.html`.
- Кредиты: `crm.sale_agent_balance` / `sale_agent_charge` (период → докупка, без частичного списания).
- Проверки: `npx tsc -b` = 0, `npm run test:server` = 328 pass / 0 fail; `node --check` embed — ok.
- Независимое ревью (второй круг): **ACCEPT**, открытых блокеров нет. Закрыты 12 замечаний первого
  круга: статус «активен» вычисляется по оплате+готовности (без ручной активации), ручное продление
  (`renew_agent` → счёт + заказ → подтверждение оплаты), списание кредита до выдачи ответа,
  контракт §3 = фактический конверт, тело 32 КБ в байтах, тестовая заявка с `lead_id = null`,
  plain-text письма без HTML-сущностей, фильтр по датам в `/errors`, события `message/lead`,
  закрытие email-строк журнала воркером, маска `sa_…last4`.
- Квартальные пакеты и фильтр `target` в журнале email — исправлены после ревью (сейчас
  `order_items.months` только 1/12).
- Перед выкладкой обязателен живой smoke: оплата пакета → продукт «активен»; чат → ответ и −1 кредит;
  0 кредитов → 402; тестовая заявка → строка журнала; «Продлить вручную» → заказ → подтверждение
  → период вырос.
- Контракт и приёмка: `docs/SALE-AGENT-MODULE.md`.

Проверить после деплоя: оплата тестового пакета агента → продукт в кабинете без действий админа;
вставка сниппета на тестовую страницу → чат отвечает, кредит списывается, при 0 — понятное сообщение;
заявка приходит на email/Telegram клиента и не приходит в ST96; /errors наполняется только при сбоях.

### Расширение бекенда Sale AI-агента под две вкладки кабинета (2026-12-06, не задеплоено)

Под постановку «Настройки» + «Интеграция» добавлен бекенд (фронт — отдельным шагом):

- **Настройки технологии продаж** в `sale_agents.config` (jsonb, без миграции колонок): `platform`
  (custom/tilda/wordpress/bitrix24), `methodology` (consultative/spin/aida/challenger/pas/fab/
  strict_script/custom), `persona`, `persistence` (0–10), `depth` (quick_lead/balanced/deep),
  `forbidden[]`, `custom_prompt`. Нормализация в `settings.ts`, применение в системном промпте —
  `knowledge.ts buildSystemPrompt`. Настройки видят и меняют только клиенты в кабинете; применяются
  live к агенту на его сайте (конфиг грузится при каждой сессии, как и было).
- **Скрипт по платформе**: `product` возвращает `install {platform, platforms[], steps[]}` —
  пошаговая инструкция под платформу и язык (`installInstructions`/`platformOptions`). Сниппет тот же
  `<script>`, меняется только «куда вставить».
- **Сводка работы агента** (уведомление «проделанная работа»): `delivery.summary {enabled, interval
  daily|weekly}`; cron `st96-agent-summary` (pg_cron → `POST /api/sa-summary`, миграция
  `0060_sale_agent_summary.sql`) шлёт сводку в Telegram-бот и/или email клиента (шаблон
  `agent_summary`). Модуль `crm/server/saleAgent/summary.ts`, эндпоинт `API-ST96/handlers/sa-summary.ts`.
- Заявки в бот/email клиента — без изменений (`delivery.ts`, уже было).

Проверки: `npx tsc -b` = 0, `npx tsc -p tsconfig.node.json --noEmit` = 0, `npm run test:server` =
339 pass / 0 fail. Миграция `0060` в прод ещё не применялась.

### Фронт двух вкладок Sale AI-агента в «Мои покупки» (2026-12-06, не задеплоено)

Две вкладки реализованы **внутри модуля Sale AI-агента** на экране «Мои покупки»
(`tab === 'modules'` в `site/src/pages/Cabinet.tsx`), а не отдельным разделом сайдбара.
Экран детали — `site/src/components/cabinet/products/ProductScreen.tsx`, 4 подтаба:

- **«Настройки»** (`SettingsTab.tsx`): установка скрипта (сниппет, адрес сайта, проверка, перевыпуск
  ключа — `ConnectTab` + выбор платформы и пошаговая инструкция из `install.steps`), технология продаж
  (методика, персона, настойчивость 0–10, глубина, запреты-пресеты + свои правила, свой промпт),
  база знаний и виджет (`KnowledgeTab`).
- **«Интеграции»** (`IntegrationTab.tsx`): периодическая сводка (`delivery.summary`) и доставка
  заявок email/Telegram/webhook + тестовая заявка (`LeadsTab`).
- **«Тариф и кредиты»** (`BillingTab`), **«Поддержка»** (`SupportTab`) — без изменений.

Вход в деталь: у модуля с `product_type === 'sale_agent'` на карточке «Мои покупки» появилась кнопка
«Открыть» → `openAgentModule`: `GET ?action=products` → найти агента по `project_id` модуля →
`GET ?action=product&id=<agent_id>` → `ProductScreen`. Выход — «← Все продукты» (`onBack`).
Тип подтаба `ProductSubTab = 'settings' | 'integration' | 'billing' | 'support'`; `CabinetTab` в
`products/types.ts` приведён к реальным разделам кабинета (`modules` вместо `projects/products`).
Подписи RU/EN — в `products/i18n.ts`. Старая статическая инструкция Tilda/WP/Bitrix из `ConnectTab`
убрана (теперь платформенные шаги динамические в «Настройках»).

Проверки: `npx tsc -b` = 0, `npx tsc -p tsconfig.node.json --noEmit` = 0, `npx vite build` = ok,
`npx oxlint` по изменённым файлам = 0 errors (1 старое предупреждение `set-state-in-effect` в
`ProductScreen`), `npm run test:server` = 339 pass / 0 fail. Dev-сервер отдаёт изменённые модули 200.
Живой прогон в кабинете под логином владельца — не выполнялся (нужен вход владельца).

## Фикс возврата с оплаты на домен st96.by (2026-12-05, задеплоено)

Коммит `61dcd0b` (`main`, Vercel задеплоил API; статика не менялась): после оплаты банк возвращал на
служебный `https://st96.vercel.app/auth?next=…/cabinet…`, потому что `returnUrl` собирался из
`new URL(req.url).origin`, а за nginx-прокси `/api/` туда попадает служебный хост Vercel.

- `crm/server/publicUrl.ts`: `publicOrigin()` — `PUBLIC_SITE_URL`/`SITE_URL` → `x-forwarded-host`/`host`
  (кроме `*.vercel.app`) → `https://st96.by`; `publicUrl()` — абсолютная ссылка.
- `API-ST96/handlers/pay.ts`: `returnUrl`/`failUrl` при регистрации платежа и редирект
  `action=return` — только боевой домен; `API-ST96/handlers/auth.ts` OAuth-редирект — тоже.
- Тесты `crm/server/publicUrl.test.ts` (4 шт.), `npm run test:server` = 332 pass.
- Проверено на проде: `https://st96.by/api/pay?action=return&id=…` → `Location: https://st96.by/cabinet…`
  (в т.ч. `&failed=1`); прямой заход на `st96.vercel.app/api/pay…` с bypass → тоже `st96.by`;
  OAuth → `redirect_to=https://st96.by/succes`; сайт/кабинет 200, `/api/pay` без сессии 401.
- Витрина на служебном домене закрыта: `vercel.json` — только API (`buildCommand`-заглушка,
  `outputDirectory: vercel-api-only`, без rewrite-правил сайта), `vercel-api-only/.gitkeep`.
  Коммиты `d3e833f` + `76bef93` (в первом был недопустимый `framework: "other"` — Vercel отклонял
  конфиг, деплой падал; ключ убран). Проверено: `st96.by` — `/`, `/cabinet`, `/admin`, `/book`,
  `/catalog` = 200, `/api/*` работает, возврат с оплаты = `https://st96.by/cabinet…`;
  `st96.vercel.app` — `/`, `/cabinet`, `/auth`, `/admin` = 404, `/api/*` = работает.
- Ограничение: у уже зарегистрированных в банке платежей (например `d2e4b41e-…`, заказ
  `ST-2026-000007`, статус `registered`) `returnUrl` сохранён на стороне банка — для них нужен
  новый платёж из кабинета.

## Что дальше (по приоритету, по согласованию с владельцем)
1. Выложить модуль Sale AI-агента (апрув владельца): push в `main` + `bash scripts/deploy-static.sh`, затем живой прогон из блока выше.
2. Живой сквозной прогон воронки (опубликовать демо, `/start`, кнопки, handoff, отложенный шаг, запись из воронки).
2. Узел ИИ-консультанта в воронке; статистика воронок как в ChatPlace.
3. Фаза 3–4 редизайна админки (общие Modal/Seg/TemplatePicker, фокус, страницы без инлайн-стилей): план в `crm/docs/design-is-2026-10-20/05-redesign-plan.md`.
4. Загрузка файлов и камера в блоке «Сообщение» воронки (сейчас там только ссылки).
5. Уникальные комнаты Google Meet на встречу (OAuth Google).
6. **Продюсирование (хвосты):** направления пока только в заявках/фильтрах CRM — в `/book`, воронки и шаблоны не добавлены (там остались 4 категории); hero-ролик без звука (если нужен — озвучка ElevenLabs или музыка).

## Не в репозитории (специально)
Папка `brand/` (отдельный подпроект печати: `avatar/` и `design-is-2026-10-14/` в git, тяжёлые `print/` визитки и флаеры ~45 МБ и `screens-b-leasing/` скриншоты ~20 МБ не в git) не относится к сайту и платформе. Файлы `.env*` не в репозитории.

Remotion-исходник ролика «Продюсирование» лежит в `~/work/vprojects/st96-producing-video` (не в git сайта); в репозиторий попадают только готовые `site/public/video/producing/*.mp4|jpg`. Перерендер: `cd ~/work/vprojects/st96-producing-video && npx remotion render ProducingRu|ProducingEn out/….mp4`, затем скопировать в `site/public/video/producing/`.

## Панель продукта Sale AI-агента и маскот-виджет (2026-12-07, локально, не выложено)

Сделано и проверено локально; на прод НЕ выложено (нужен апрув владельца на static + panel).

- **Виджет клиента = маскот.** `site/public/embed/sale-agent.js` переписан: inline-SVG маскот
  (5 тем тела, аксессуары шарф/очки/серьги, цвет аксессуаров), панель чата в 4 темах,
  место справа/слева, мобильный полноэкранный режим, чипсы, заявка, микрофон/озвучивание
  по `features`, демо-режим `?demo=1` и переключатели в `embed/demo.html`. Старое
  поведение API (`/api/sa` config/chat/lead/event, коды ошибок, localStorage) сохранено.
- **Внешний вид в кабинете:** новая вкладка «Внешний вид» (`AppearanceTab.tsx`) — превью
  маскота и мини-чата, выбор только из `product.appearance_options`; свободный цвет
  `accent` из «Базы знаний» убран. Типы/переводы RU+EN обновлены.
- **Сервер:** `config.appearance`, `DEFAULT_PRODUCT_SETTINGS` / `normalizeProductSettings` /
  `loadProductSettings` (`crm/server/saleAgent/settings.ts`), `app_settings.sale_agent_product`,
  публичный config отдаёт `agent.appearance` + `features`, кабинет — `appearance_options`.
  В `sale_agent_messages.meta` пишутся `model` и `tokens` (для панели).
- **Панель (Rust):** `panel/` — axum + maud + sqlx/Postgres, вход Supabase GoTrue → `crm.admins`,
  HMAC-cookie, CSRF, `PANEL_BASE`. Экраны: дашборд (сводка, фильтры, подсветка ≤7 дней
  оранжевым / ≤3 красным, кредиты, модели, вкл/выкл), карточка агента (период, кредиты,
  внешний вид, настройки read-only, функции, доставка без секретов, расход по дням, модели,
  ошибки), настройки продукта. Тесты 16, smoke 29/29 на временном агенте с очисткой.
  Скриншоты — `panel/docs/screenshots/`.
- **Прод-строка `crm.app_settings.sale_agent_product` создана** (значения = дефолты) —
  сервер теперь читает её при каждом конфиге; без строки работали бы те же дефолты.
- **Выкладка панели выполнена 2026-12-07:** `bash panel/deploy/install.sh` (root SSH),
  systemd `st96-panel` на 127.0.0.1:8091, nginx `/admin/product/`, вход
  https://st96.by/admin/product/ (Supabase + `crm.admins`; owner). БД — pooler 6543.
  Static/API кабинета и `/embed/sale-agent.js` с каталогом и действиями ещё **не выложены**
  (нужен апрув на push в `main` + `bash scripts/deploy-static.sh`). Перед деплоем:
  `npm run test:server`, `npm run build`, `cd panel && cargo test`.
- **Проверено локально:** `npx tsc -b` = 0, `npm run test:server` = 348 pass, `npm run build` = ok,
  панель `cargo test` 16 pass + smoke 29/29, виджет — скриншоты 5 тем/аксессуаров и мобильного
  (`.dsh/smoke/embed-*.png`), конфиг реального агента грузится, консольных ошибок нет.
- **Не сделано:** статика/API с каталогом и действиями не выложены (нужен апрув);
  вход в панель с реальным паролем владельца не проверен (нет пароля);
  React-виджет самого st96.by не переведён на общий `appearance` (он эталон);
  в embed нет формы «свой промпт»/настроек тона для посетителя (это в кабинете).


## Админка: CRM, Sale AI-агент, рассылки (2026-12-13, локально, не выложено)

Переделаны разделы админки по заданию владельца; миграция `0067_crm_kanban.sql` **применена к проду**
(`leads.amount`, `crm_automation_rules`, `crm_automation_log`).

- «Модули» → **«Sale AI-агент»** (`/admin/sale-agent`): список клиентов-виджетов (сайт ссылкой, кредиты,
  статус), кнопки Запустить/Остановить/Редактировать. Остановка = `status='paused'`, и виджет не монтируется
  на сайте (скрипт спрашивает конфиг при загрузке). Поп-ап: Настройки (все поля кабинета), Аналитика,
  Ошибки — только этого агента. Общий раздел «Ошибки» удалён.
- **CRM** (`/admin/crm`): вкладки Заявки (канбан Битрикс24, drag&drop, суммы по колонкам) / Клиенты
  (карточки с продуктами из заявок: дата, услуга, сумма, статус) / Запись / Автоматизация (роботы:
  новая заявка, новая запись, смена стадии → стадия, Telegram, заметка, тег).
- **Рассылки + Письма** — один раздел с вкладками; сегмент как в SendPulse (поле→оператор→значение,
  все/любое, исключения, живой счётчик и список получателей).
- **Шаблоны** — вкладка внутри «Воронок».
- Файлы: `crm/admin/pages/{SaleAgentPage,SaleAgentModal,CrmPage,Kanban,CrmAutomation,MessagingPage,FunnelsHubPage}.tsx`,
  `crm/admin/ui/SegmentBuilder.tsx`, `crm/admin/pages/crm.css`, `crm/server/saleAgent/analytics.ts`,
  `crm/server/crmAutomation.ts`, `API-ST96/handlers/crm-automation.ts`, правки `cabinet-admin.ts`,
  `cabinet.ts`, `broadcasts.ts`, `repo.ts`, `leads/manual.ts`, `embed/sale-agent.js`, кабинет:
  `products/AnalyticsTab.tsx`.
- Проверки: `npx tsc -b` 0, `npm run test:server` 393 pass, `npm run build` ok. Сквозной живой прогон
  в браузере не делался (админка ходит через `/api/admin-db`, в `vite dev` этих функций нет).
- Не выложено: нужен апрув владельца на push в `main` + `bash scripts/deploy-static.sh`.

## Маркетинг → Скидки, новогодние −27% (2026-12-28, выложено 2026-12-29)

- Миграция `0071_discounts.sql` **применена к проду**: таблица `crm.discounts`, функция `crm.package_period_amount`, обновлённая `crm.create_renewal_orders` (скидки в автопродлении), карточка «Новогодние скидки» (−27% на `agent-basic`/`agent-professional`/`agent-business`, до 13.01.2027 23:59 +03:00).
- Код: `crm/shared/discounts.ts` (скидка процент/сумма, годовая −20% складывается с процентной, выбор выгоднейшей, даты), `crm/server/discounts.ts` (загрузка активных), `API-ST96/handlers/{packages,catalog,cabinet,cabinet-admin}.ts`, `site/src/components/sections/Pricing.tsx` (старая цена зачёркнута, бейдж −%, «до <дата>»), каталог (`CatalogItemCard`/`CatalogModal`), админка: `/admin/marketing` → вкладка «Скидки» (`crm/admin/pages/MarketingPage.tsx`), пункт «Маркетинг» в навигации.
- Проверки: `npx tsx --test crm/server/discounts.test.ts` 4/4, `npm run test:server` 411/411, `npx tsc -b` и `npm run build` — ok. Сохранены чужие незакоммиченные правки `services.ts`/`Pricing.tsx` (метрики эффективности) и включены в коммит, т.к. связаны.
- **Выложено 2026-12-29** (апрув владельца): push `main` `938ff5e` (Vercel — `/api/*`), статика `deploy-static.sh` из чистого worktree HEAD. Проверено на проде: `/api/packages` отдаёт `discount: percent 27` для `agent-basic`/`agent-professional`/`agent-business` (остальные `null`), `/sale-ai-agent` и `/admin/marketing` — 200, main-ассет `main-nLjCpQeT.js` = локальной сборке, `smoke-deploy.sh` → SMOKE OK. Визуальный прогон в браузере не делался (headless Chrome в карантине).

## Sale AI-агент: модели OpenCode Go и своя модель на ключе клиента (2026-12-29, выложено)

- Внесены и выложены правки прошлой сессии (коммит `c8aae4b`, push `main`, статика `deploy-static.sh`).
- Выбор модели в админке (`SaleAgentModal.tsx`): группа «OpenCode Go (подписка)» (`opencode:<id>`, список из API с кэшем 10 мин, фолбэк — снапшот `OPENCODE_GO_SNAPSHOT`), «Своя модель на ключе клиента» (`llm_model='client'`, `config.llm_client {baseUrl,model}`, только https без приватных хостов), поле API-ключа клиента (шифруется в `sale_agents.secrets_enc` как `llm_api_key`, наружу — только маска `***xxxx`, можно удалить).
- Рантайм (`resolveChatLlm`): `client` — строго адрес/модель/ключ клиента; `opencode:*` — ключ клиента, иначе `OPENCODE_API_KEY`/`LLM_KEY_OPENCODE`; `custom:*` — ключ клиента, иначе `keyEnv`; Google — как раньше. `llm.ts`: если `content` пустой — берётся `reasoning_content` (OpenCode Go).
- Проверки: `npm run test:server` **417/417** (+6 новых тестов), `npx tsc -b` ok, `npm run build` ok; на проде `smoke-deploy.sh` → SMOKE OK, `/api/agent-model` без админа — 401, `/cabinet` и `/sale-ai-agent` — 200.
- Важно: `OPENCODE_API_KEY` в локальных env-файлах нет — владельцу добавить в Vercel, иначе модели OpenCode работают только с ключом клиента (без ключа — 503 `llm_not_configured`).
