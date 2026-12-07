# База данных ST96

> Обновлено 2026-11-26. Одна база Supabase — `st96_platform`, ref `ljatihrxiuouukakbdtb`
> (Postgres 15+, Auth, RLS, pg_cron, pg_net, Storage). Сайт, админка и бот работают
> с одной базой; отдельных баз «для сайта» и «для CRM» нет и не нужно.

## 1. Как устроено сейчас и куда идём

| Состояние | Что это значит |
| --- | --- |
| Было (миграции `0001`–`0014`) | Все 24 таблицы и представление `client_notes` лежали в схеме `public` — схеме Supabase по умолчанию. |
| **Стало (миграция `0015`, применена 2026-11-05)** | Все объекты платформы — в схеме **`crm`**; в `public` таблиц нет, она осталась «входной дверью» PostgREST. Код ходит в `crm` через `SUPABASE_SCHEMA=crm` / `VITE_SUPABASE_SCHEMA=crm`. Exposed schemas: `public, graphql_public, crm`. Проверено на проде: 24 таблицы + представление, 23 политики RLS, 16 внешних ключей, cron-задачи с `crm.*`, данные на месте (69 клиентов, 65 заявок). |
| **Поддержка и биллинг (миграции `0016`–`0023`)** | Добавлены таблицы поддержки (`packages`, `client_projects`, `agent_scenarios`, `package_periods`, `support_jobs`, `invoices`, `agent_audit_log`), поля юрлица и выбранного проекта у клиента, а `0022` ввела кредиты ST: `packages.credits`, `package_periods.credits_limit/credits_used`, `support_jobs.st_credits/usd_cost`, внутренний прайс `support.credit_prices`. Всего таблиц: 31 + представление `client_notes`. |

Почему не «схема сайта»: **у сайта своих таблиц нет.** Формы сайта (`/api/lead`),
запись `/book` и всё остальное пишут через серверные функции Vercel с service-ключом,
то есть сайт — клиент API, а не владелец данных. Граница «сайт / CRM» проходит по
`api/*`, а не по схеме Postgres. Разделять нужно не «сайт и CRM», а **внутренние данные
платформы (`crm`) и служебную схему Supabase (`public`)**.

Миграция `0015` проверена дважды: сначала на копии схемы (локальный Postgres 16:
`0001`–`0014` + `0015` проходят чисто), затем применена на проде 2026-11-05 по шагам §6.

## 2. Карта таблиц (все — данные CRM, схема `crm`)

### Клиенты и заявки

| Таблица | Что хранит | Пишет | Читает |
| --- | --- | --- | --- |
| `clients` | карточка клиента: Telegram (`tg_user_id`, `tg_username`), имя, телефон, почта, компания, язык, источник, согласие (`consent_at`), отписка, тема в группе (`admin_topic_id`), `human_until` (бот молчит, пока диалог у человека) | бот, `/api/lead`, `/api/ingest`, админка | все |
| `leads` | заявка: клиент, источник (`site_form`, `booth`, `group`, `manual`), услуга (`service_key`), статус, интересы (`interests text[]`), комментарий | бот, `/api/lead`, `/api/ingest`, админка | все |
| `lead_notes` | заметки сотрудников и комментарии к заявке (полнотекстовый поиск через `text_norm` + `pg_trgm`) | админка, бот, триггер `leads_comment_note` | все |
| `client_notes` (представление) | заметки, привязанные к клиенту напрямую или через заявку; `security_invoker` | — | админка |
| `messages` | переписка с клиентом (входящие/исходящие, тип, медиа, id в Telegram) | бот | админка |
| `tags`, `client_tags` | метки клиентов и связь многие-ко-многим | админка | админка |

### Воронки и очередь

| Таблица | Что хранит |
| --- | --- |
| `funnels` | воронка: граф узлов (`graph jsonb`), триггеры, версия, статус публикации |
| `funnel_runs` | прогон воронки для клиента: текущий узел, `vars`, `wake_at` (отложенный шаг) |
| `run_events` | журнал событий прогона (для истории и отладки) |
| `jobs` | очередь отложенных задач; `claim_jobs()` забирает пачку без гонок |
| `processed_updates` | id обработанных апдейтов Telegram (антидубль), чистится cron раз в сутки |

### Шаблоны, рассылки, агент

| Таблица | Что хранит |
| --- | --- |
| `templates` | шаблоны сообщений: тип (`text/photo/video/voice/audio/file`), RU/EN, медиа, задача, цель, услуги |
| `template_events` | события шаблонов (просмотр, использование, воронка, рассылка) — для аналитики |
| `broadcasts`, `broadcast_recipients` | рассылка и её получатели со статусами; `claim_broadcast_recipients()` выдаёт пачку |
| `agent_tasks` | задания ИИ-агента: план, статус, ревизия, лог согласования |
| `app_settings` | настройки платформы «ключ → значение» (цены моделей, дефолты, `support.workspace_folders` — индекс папок на сервере, пишет worker поддержки; `support.credit_prices` — прайс кредитов ST `{"request":5,"edit":20,"feature":100}`). RLS: `admins read` (SELECT всем админам); INSERT/UPDATE — только админам, по `0023` только на ключи `support.%`, остальное пишет сервер с service-role |

⚠️ **RLS `app_settings`:** `0022` создаёт общие политики `admins write`/`admins update` на все ключи, `0023` — только на `support.%`. PostgreSQL объединяет политики по OR, поэтому если применять обе миграции, общие политики из `0022` нужно снять — иначе ограничение `support.%` не действует.

### Запись на встречу

| Таблица | Что хранит |
| --- | --- |
| `bookings` | запись: клиент, услуга, формат, `starts_at`/`ends_at`, статус, прогон воронки; ограничение `bookings_no_overlap` не даёт двух записей на одно время |
| `tg_links` | одноразовые ссылки «из Telegram» в форму записи (токен → telegram-профиль) |
| `filter_presets` | сохранённые фильтры админки по страницам |
| `services` | справочник услуг для истории заявок (источник правды — код `crm/shared/data/services.ts`) |

### Поддержка и биллинг (миграции `0016`–`0023`)

| Таблица | Что хранит |
| --- | --- |
| `packages` | тарифы поддержки: `code` (`basic`/`standard`/`professional`/`ultimate`), название, описание, цена, фичи, **`credits`** — месячный объём кредитов ST, `sort_order`, `is_active` |
| `client_projects` | проекты клиента, которые ведёт поддержка (сайт, магазин, лендинг…): домен, платформа, доступы |
| `agent_scenarios` | сценарии ИИ-агента по проекту (промпт, права, статус) |
| `package_periods` | периоды подписки: даты, статус, **`credits_limit`** — лимит кредитов на период, **`credits_used`** — израсходовано за период |
| `support_jobs` | обращение на правку: задача, статус, `tokens_used` (**расходные кредиты** — токены провайдера), **`st_credits`** — списано у клиента по внутреннему прайсу, **`usd_cost`** — себестоимость в USD, `voice_file_id`, `attachments_json` |
| `invoices` | счета клиенту |
| `agent_audit_log` | аудит действий агента (что и по какому проекту сделано) |

Три уровня стоимости одной работы:

1. **USD** — `support_jobs.usd_cost`: токены × цена модели (`llm_prices`).
2. **Расходные кредиты** — `support_jobs.tokens_used`: токены провайдера по тарифу модели.
3. **Кредиты ST** — `support_jobs.st_credits`: `обращение (5) + правки × 20` или `обращение (5) + 100` для новой функции; прайс — `app_settings['support.credit_prices']`, списание — в `package_periods.credits_used`.

### Кредиты ST: новые колонки (миграция `0022`)

| Таблица | Колонка | Тип | Смысл |
| --- | --- | --- | --- |
| `packages` | `credits` | `int` | месячный объём кредитов тарифа (Базовый 1 070 · Стандартный 2 240 · Профессиональный 3 600 · Ультимейт 6 830) |
| `package_periods` | `credits_limit` | `int` | лимит кредитов на период (копия из пакета) |
| `package_periods` | `credits_used` | `int not null default 0` | израсходовано кредитов за период |
| `support_jobs` | `st_credits` | `int not null default 0` | сколько кредитов ST списано за обращение |
| `support_jobs` | `usd_cost` | `numeric(16,6) not null default 0` | себестоимость обращения в USD |
| `app_settings` | `support.credit_prices` | `jsonb`-строка | внутренний прайс `{"request":5,"edit":20,"feature":100}`; правится в админке → «Кредиты» |

**Ловушка `app_settings`:** значение хранится **jsonb-строкой** — `to_jsonb('{"request":5,...}')` / `JSON.stringify(...)` при записи из админки. Если положить объект, `Repo.getSetting()` (читает только `typeof value === 'string'`) вернёт `null`, и код возьмёт дефолты.

### Служебное

| Таблица | Что хранит |
| --- | --- |
| `admins` | кто админ: `user_id` из Supabase Auth → роль `owner`/`manager` |
| `audit_log` | журнал действий администраторов |
| `llm_usage` | расход токенов по моделям и функциям (для страницы «Аналитика») |

## 3. Правила (не нарушать)

1. **Доступ:** сервер (бот, `api/*`) работает с `service_role` — RLS не ограничивает.
   Браузер (админка) — с publishable-ключом и входом Supabase Auth; данные видит только
   тот, кто есть в `admins` (`crm.is_admin()`).
2. **Новая таблица:** включить RLS, добавить политику «admins full access» (или `admins read`),
   добавлять в существующую миграцию нельзя — только новая миграция с номером.
3. **Медиа** (шаблоны, рассылки) — в Storage, бакет `media` (публичный на чтение по ссылке,
   писать могут только админы); в БД хранится только URL.
4. **Расписание** — `pg_cron`: `st96-run-jobs` (каждую минуту дёргает `/api/jobs`),
   `st96-clean-updates` (чистка `processed_updates` в 03:17). Команды заданы текстом —
   при переезде схемы их надо пересоздать (это делает `0015`).
5. **Функции** `is_admin`, `norm`, `claim_jobs`, `claim_broadcast_recipients`,
   `clients_by_note_words`, `analytics_*` — вызываются из кода через `.rpc()`.
   При смене схемы `search_path` функций должен указывать на `crm, public`.
6. **Секреты** — только в переменных Vercel, не в коде и не в SQL.

## 4. Переменные окружения базы

| Переменная | Где | Значение |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Vercel (серверные функции) | проект и сервисный ключ |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel (сборка) | публичные значения для админки |
| `SUPABASE_SCHEMA` | Vercel (серверные функции) | `public` до миграции 0015, `crm` после |
| `VITE_SUPABASE_SCHEMA` | Vercel (сборка) | `public` до миграции 0015, `crm` после |

Код читает схему в `crm/server/env.ts` (`dbSchema()`), `crm/server/repo.ts`,
`crm/server/adminAuth.ts`, `crm/admin/supabase.ts`. Если переменная не задана — `public`,
то есть текущее поведение сохраняется.

## 5. Миграции

- Каталог: `crm/supabase/migrations/`, имена `NNNN_тема.sql`, применяются по порядку вручную
  в SQL-редакторе Supabase (владелец) — CLI/`supabase db push` не используем.
- Применённые файлы **не переименовывать и не редактировать**: это история.
- Подготовленные, но не применённые — в `crm/supabase/planned/` с инструкцией в шапке.
  Сейчас таких нет: все `0001`–`0024` лежат в `migrations/`.
- Состав: `0001` ядро · `0002` диалоги · `0003` воронки runtime · `0004` шаблоны ·
  `0005` рассылки и Storage · `0006` агент · `0007` настройки · `0008` запись ·
  `0009` услуги сайта · `0010` аналитика · `0011` ссылки Telegram · `0012` согласие ·
  `0013` фильтры · `0014` интересы заявки · `0015` схема `crm` ·
  `0016` поддержка (пакеты, проекты, периоды, обращения) · `0017` статусы «спасибо» ·
  `0018` голосовые · `0019` подтверждение задачи · `0020` вложения · `0021` выбранный проект ·
  `0022` кредиты ST · `0023` RLS настроек поддержки · `0024` личный кабинет клиента.
- `0022`–`0024` применены 2026-11-26 (agent, pooler `aws-0-eu-west-1.pooler.supabase.com`):
  созданы кабинетные таблицы, функции `cabinet_confirm_payment`/`cabinet_void_order`/
  `create_renewal_orders`/`expire_cabinet_orders`/`activate_pending_periods` и cron-задания.

## 5.1. Sale AI-агент (миграция `0051`)

Применена в проде 2026-12-05. Расширяет таблицы `0033` и добавляет учёт доставки/ошибок:

- `crm.sale_agents`: `public_key` (`sa_…`, unique, default), `delivery` (email/telegram/webhook),
  `secrets_enc` (AES-GCM: токен бота, секрет webhook), `limits`, `knowledge_text`, `last_seen_at`,
  `paused_reason`; один агент на проект (`sale_agents_project_uidx`).
- `crm.sale_agent_leads`: `name`, `contact_text`, `source_page`, `utm`, `consent_at`.
- `crm.sale_agent_conversations`: `last_message_at`, `credits_charged`;
  `crm.sale_agent_usage`: `conversations`, `credits`.
- `crm.sale_agent_deliveries` — журнал доставки заявок клиенту (email/telegram/webhook, `pending|sent|failed|skipped`).
- `crm.sale_agent_errors` — технические ошибки модуля (только админка, клиенту не показываются).
- Функции: `crm.sale_agent_balance(uuid)`, `crm.sale_agent_charge(uuid, int)` (атомарно: период → докупка,
  без частичного списания), `crm.sale_agent_provision(uuid)` (идемпотентно создаёт агента по оплаченному
  пакету `kind='agent'`, вызывается после подтверждения оплаты).
- Доступ: RLS, `revoke all from anon, authenticated`, `grant all/execute to service_role`.

Логика и API описаны в [SALE-AGENT-MODULE.md](SALE-AGENT-MODULE.md).

## 5.2. Кабинет v2 и сводка агента (миграции `0052`–`0060`)

Состояние прода (`ljatihrxiuouukakbdtb`, проверено 2026-12-07 запросом к `information_schema`
и `cron.job`): **все применены**.

| Миграция | Что добавляет | Проверка на проде |
|---|---|---|
| `0052_cabinet_modules` | `order_items.project_id`, индекс `order_items_project_idx` | колонка и индекс есть |
| `0053_billing` | `clients.iban/bic/bank_name`, `crm.document_outbox`, реквизиты студии в `app_settings` | таблица и колонки есть |
| `0054_confirm_payment_per_line` | `order_items.period_id`, per-line `cabinet_confirm_payment`/`cabinet_void_order` | колонка есть |
| `0055_project_settings` | `client_projects.settings` (jsonb) | колонка есть |
| `0056_document_outbox_trigger` | триггер `billing_documents_queue_render` | триггер есть |
| `0057_signer` | `clients.contact_position`, `clients.contact_name` | колонки есть |
| `0058_backfill_orders` | проект у существующих заказов/позиций, `client_credit_topups` | 0 позиций и 0 заказов без `project_id` |
| `0059_offer_acceptances` | `orders.offer_version`, `crm.offer_acceptances` + триггер `orders_log_offer_acceptance` | таблица и триггер есть |
| `0060_sale_agent_summary` | cron `st96-agent-summary` (`30 8 * * *` → `POST /api/sa-summary`) | задание активно |

Порядок деплоя этого контура: сначала выкладка кода (Vercel `/api/*` и статика на VPS),
затем `0060` — иначе cron стучится в ещё не существующий эндпоинт.

| `0061_agent_periods_kind` | `sale_agent_balance`/`sale_agent_charge` считают только периоды пакетов `kind='agent'` | функции содержат фильтр `kind='agent'` |

`0061` исправляет подмену периода: у клиента с активным пакетом поддержки (`basic` и т. п.)
функции баланса и списания брали именно его — агент показывал чужой пакет и тратил кредиты
поддержки. Тот же фильтр добавлен в код (`activeAgentPeriod`, карточка продукта, сводка,
ручное продление в админке).

## 6. Как применять миграцию схемы (шаги `0015`; для `0022`/`0023` хватает шага 2)

1. Бэкап: Supabase → Database → Backups (или `pg_dump`).
2. SQL-редактор Supabase → выполнить файл из `crm/supabase/migrations/` целиком
   (для кредитов — `0022_credits.sql`, затем `0023_app_settings_support_write.sql`; шаги 3–4 уже сделаны).
3. Supabase → Settings → API → **Exposed schemas**: добавить `crm`
   (иначе PostgREST ответит «schema must be one of the following»).
4. Vercel → Environment Variables: `SUPABASE_SCHEMA=crm`, `VITE_SUPABASE_SCHEMA=crm` → redeploy.
5. Проверить: `/admin` открывается, заявка с сайта создаётся, `/book` показывает слоты,
   `/api/jobs` отвечает 200.
6. Откат: восстановить бэкап из шага 1 (или вернуть `set schema public` обратно тем же списком).

Без шага 3 и 4 ничего не заработает — код и PostgREST должны указывать на одну схему.
