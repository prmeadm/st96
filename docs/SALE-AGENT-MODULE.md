# Sale AI-агент: модуль продукта (контракт для разработки)

Статус: в разработке (миграция `0051_sale_agent_module.sql`, серверный модуль `crm/server/saleAgent/`).
Документ — единый контракт между сервером, кабинетом клиента и админкой. При расхождении кода и
этого файла прав код, а файл обновляется в том же коммите.

## 1. Ресурсная модель

```
клиент (crm.clients)
  └─ проект/сайт (crm.client_projects)          ← один сайт = один проект
       ├─ период пакета (crm.package_periods)   ← лимит и остаток кредитов
       ├─ докупленные кредиты (crm.client_credit_topups)
       └─ агент (crm.sale_agents)               ← один агент на проект
            ├─ публичный ключ (public_key)      ← вставляется в скрипт на сайте клиента
            ├─ настройки виджета (config jsonb)
            ├─ каналы доставки заявок (delivery jsonb)
            ├─ секреты каналов (secrets_enc jsonb, AES-GCM, в браузер не отдаются)
            ├─ база знаний (knowledge_text + crm.sale_agent_knowledge)
            ├─ диалоги/сообщения (sale_agent_conversations/messages)
            ├─ заявки (sale_agent_leads) + журнал доставки (sale_agent_deliveries)
            ├─ расход (sale_agent_usage)
            └─ техошибки (sale_agent_errors)    ← только админка, клиенту не показываем
```

Правила:

1. **Все данные, которые видит клиент в кабинете, лежат в `crm`** и доступны поддержке в карточке
   клиента в админке. Кабинет — это представление, а не отдельное хранилище.
2. **Технические ошибки клиенту не показываются.** Они пишутся в `crm.sale_agent_errors` и видны
   только в админке (страница «Ошибки агента»). Клиенту — только понятный статус и человеческий текст.
3. **Заявки агента не пересылаются в ST96.** Только в каналы клиента: email, Telegram клиента /
   его бот, webhook. Если канал не настроен — заявка сохраняется в БД, в интерфейсе клиента виден
   статус «не доставлено».
4. Кредиты: 1 сообщение пользователя сайта = 1 кредит (настраивается `limits.credits_per_message`).
   Списание атомарное: сначала активный период пакета, затем докупленные кредиты (FIFO).
5. Один агент на проект (`unique (project_id)`). Пакеты с несколькими сайтами = несколько проектов.

## 2. База данных (миграция 0051)

Новые поля `crm.sale_agents`:

| Поле | Тип | Смысл |
|---|---|---|
| `public_key` | text not null unique | `sa_…`, публичный идентификатор в скрипте |
| `delivery` | jsonb | `{email:{enabled,addresses[]},telegram:{enabled,chat_id,thread_id},webhook:{enabled,url},summary:{enabled,interval}}` |
| `secrets_enc` | jsonb | `{telegram_bot_token:"iv.ct", webhook_secret:"iv.ct"}` — только шифротекст |
| `limits` | jsonb | `{messages_per_min:20, credits_per_message:1}` |
| `knowledge_text` | text | ручная база знаний (о компании, услуги, цены, доставка, FAQ) |
| `last_seen_at` | timestamptz | последняя активность виджета |
| `paused_reason` | text | почему приостановлен (заполняет поддержка) |

`crm.sale_agent_leads` += `name`, `contact`, `source_page`, `utm jsonb`, `consent_at`.
`crm.sale_agent_conversations` += `last_message_at`, `credits_charged`.
`crm.sale_agent_usage` += `conversations`, `credits`.

Новые таблицы:

- `crm.sale_agent_deliveries` — `id, agent_id, lead_id, channel(email|telegram|webhook), target,
  status(pending|sent|failed|skipped), attempts, last_error, sent_at, created_at, updated_at`.
  Строку `email`/`pending` закрывает почтовый воркер `/api/mail`: после отправки — `sent`,
  после 5 неудачных попыток — `failed` с текстом ошибки. Тестовая заявка пишется с `lead_id = null`.
- `crm.sale_agent_errors` — `id, level(info|warning|error), scope, code, message, client_id,
  agent_id, lead_id, meta jsonb, created_at`. Доступ только service_role.

Функции (только service_role):

- `crm.sale_agent_balance(agent_id) → {period_left, topup_left, total_left, period_end}`
- `crm.sale_agent_charge(agent_id, credits) → {ok, charged, source, balance}` или
  `{error:'insufficient_credits', balance}`
- `crm.sale_agent_provision(project_id) → agent_id|null` — идемпотентно создаёт агента, если у проекта
  есть период пакета `packages.kind='agent'`.

## 3. Публичный API для сайта клиента: `/api/sa`

Один edge-обработчик, CORS `*` (ключ публичный, ограничение — лимиты и кредиты). Все ответы JSON.
Ошибки — плоский конверт `{ "ok": false, "error": "<code>", "code": "<code>", "message": "<текст>" }`
с HTTP 400 (`bad_json`, `consent_required`), 402 (`insufficient_credits`), 403 (`agent_paused`),
404 (`bad_key`), 405 (`method_not_allowed`), 413 (`too_large`), 429 (`rate_limited`),
500 (`server_error`), 502 (`llm_error`), 503 (`not_configured`, `llm_error`).

`GET /api/sa?action=config&key=sa_…`

```json
{ "ok": true, "status": "active",
  "agent": { "name": "Агент компании", "greeting": "Здравствуйте! Чем помочь?",
             "accent": "#d8ff3f", "position": "right", "lang": "ru",
             "chips": ["Цены", "Доставка", "Оставить заявку"],
             "privacy_url": "https://client.by/privacy" },
  "credits_left": 980 }
```

`POST /api/sa?action=chat`
```json
{ "key": "sa_…", "visitor_id": "v_…", "conversation_id": "uuid|null",
  "page": "https://client.by/catalog", "messages": [{"role":"user","content":"Сколько стоит?"}] }
```
→ `{ "ok": true, "reply": "…", "chips": ["…"], "conversation_id": "uuid",
     "credits_left": 979, "lead_prompt": false }`
Ошибки: `bad_key` (404), `agent_paused` (403), `insufficient_credits` (402), `rate_limited` (429), `llm_error` (502), `server_error` (500).

`POST /api/sa?action=lead`
```json
{ "key": "sa_…", "visitor_id": "v_…", "conversation_id": "uuid|null",
  "name": "Иван", "contact": "+375…", "consent": true,
  "context": "последние сообщения/вопрос", "page": "https://client.by/" }
```
→ `{ "ok": true, "lead_id": "uuid", "delivered": ["email","telegram"], "failed": [] }`
`consent !== true` → 400 `consent_required`. Заявка всегда сохраняется; при отсутствии каналов
`delivered: []`.

`POST /api/sa?action=event` — `{key, visitor_id, type:"open"|"message"|"lead"|"close", page}` → `{ok:true}`.

Ограничения: тело ≤ 32 КБ (считаются байты; больше — 413 `too_large`); последние 12 сообщений;
сообщение ≤ 2000 символов; rate limit по `limits.messages_per_min` (счёт по `sale_agent_messages`
этой беседы за последнюю минуту). 1 сообщение = 1 кредит (`limits.credits_per_message`): баланс
проверяется до вызова модели, списание — до сохранения и возврата ответа; при нехватке гость
получает 402 и ответа не получает.

## 4. Кабинет клиента: `/api/cabinet` (cookie-сессия)

`GET ?action=products` → `{ products: CabinetProduct[] }` (типы — `crm/shared/saleAgent.ts`).
Продукт создаётся лениво при первом открытии вкладки (`sale_agent_provision` для каждого проекта
клиента) — админ для этого не нужен.

`GET ?action=product&id=<agent_id>` → `{ product: CabinetProductDetail }`.

`POST ?action=product_save` — тело `CabinetProductSave`; секреты принимаются только в `secrets`,
возвращаются только флаги `has_token`/`has_secret`. Пустая строка = не менять. Помимо полей виджета
(`config`: name/greeting/tone/accent/position/lang/privacy_url) принимаются настройки технологии
продаж (`platform`, `methodology`, `persona`, `persistence`, `depth`, `forbidden`, `custom_prompt`),
которые влияют на системный промпт агента, и `delivery.summary` (периодическая сводка работы).

`POST ?action=product_key_rotate` — `{id}` → новый `public_key` и `embed_snippet`.

`POST ?action=product_test_lead` — `{id, channel?}` → `{results:[{channel,status,error?}]}`; шлёт
тестовую заявку в настроенные каналы.

`POST ?action=product_set_status` — `{id, status:"active"|"paused"}`; клиент может приостановить
виджет (например, на время правок сайта).

Статусы продукта:

- `draft` — агент создан, но не готов: не заполнена база знаний или не настроен ни один канал доставки;
- `active` — есть активный период пакета агента, виджет работает;
- `paused` — приостановлен клиентом или поддержкой;
- `expired` — период закончился (кредитов и доступа нет), данные и настройки сохранены.

Готовность (`readiness`): `knowledge` — заполнена база знаний (≥200 символов), `delivery` — включён
хотя бы один канал с валидными данными, `install` — скрипт хотя бы раз успешно загрузил конфиг
(`sale_agents.last_seen_at` не null).

Сниппет:

```html
<script src="https://st96.by/embed/sale-agent.js"
        data-agent-key="sa_…" data-lang="ru" defer></script>
```

Инструкция установки подстраивается под платформу (`config.platform`: `custom` | `tilda` |
`wordpress` | `bitrix24`) — `product` возвращает `install: {platform, platforms[], steps[]}` с
пошаговыми шагами на языке агента (`installInstructions` в `crm/server/saleAgent/settings.ts`).

## 4a. Сводка работы агента (периодическое уведомление)

`delivery.summary = {enabled, interval: 'daily'|'weekly'}` включает сводку работы агента
(диалоги, сообщения, заявки, расход/остаток кредитов) в те же каналы клиента — его Telegram-бот
и/или email. Рассылается cron `st96-agent-summary` (pg_cron → `POST /api/sa-summary`, ежедневно
в 08:30; `weekly` шлётся по понедельникам UTC). Эндпоинт «безопасно открыт» (по образцу `/api/jobs`):
ничего не принимает на вход, шлёт только самим клиентам. Email — шаблон `agent_summary`
(`email_outbox`, закрывается воркером `/api/mail`).

## 5. Embed-скрипт `site/public/embed/sale-agent.js`

Ванильный JS без зависимостей, Shadow DOM, изолированные стили. Хост берёт из своего `src`
(`https://st96.by`), можно переопределить `data-host`. Поведение:

1. Читает `data-agent-key`; без ключа молча выходит (console.warn).
2. `GET /api/sa?action=config` → тема, приветствие, акцент, позиция, язык, чипы. Ошибка сети/ключа —
   виджет не рисуется, ошибка в консоль и `POST /api/sa?action=event` (если возможно).
3. Кнопка-лаунчер (пузырь) + панель 380×560 (мобильный — на весь экран), заголовок, сообщения,
   индикатор набора, поле ввода, чипы, форма заявки.
4. `visitor_id` — `localStorage`, `conversation_id` — `sessionStorage` (24 ч).
5. После 3-го сообщения пользователя и при вопросе про цену/покупку — мягко предлагает оставить
   заявку (`lead_prompt`), но не блокирует чат.
6. Форма заявки: имя, телефон/email/Telegram, обязательная галочка согласия (ссылка на
   `privacy_url`), отправка → `action=lead`. Успех/ошибка — понятным текстом.
7. `insufficient_credits` → сообщение «Агент временно недоступен, напишите нам: …» и отключение ввода.
8. Доступность: `aria-label`, закрытие по Esc, фокус в поле ввода при открытии, `prefers-reduced-motion`.
9. Никаких `eval`, внешних CDN, куки — только localStorage/sessionStorage.

## 6. Кабинет: вкладка «Продукты»

Расположение: между «Проекты» и «Заказы». Вкладка «Продукты»:

- список карточек: название продукта, сайт, статус (бейдж), остаток кредитов (всего / период /
  докупка), дата окончания периода, краткая статистика (заявки, сообщения), кнопка «Открыть»;
- пустое состояние: «Продуктов пока нет» + ссылка на каталог `/sale-ai-agent` и на пакеты;
- в карточке кнопки: «Докупить кредиты» (существующая докупка), «Сменить тариф» (каталог),
  «Поддержка» (`/support` + Telegram).

Экран продукта (внутри вкладки, без нового роута — hash `#cabinet-product-<id>`):

1. **Подключение** — статус, поле «Адрес сайта», сниппет с кнопкой «Скопировать», инструкции для
   Tilda / WordPress / Bitrix24 (аккордеон), кнопка «Проверить установку» (обновляет статус),
   «Перевыпустить ключ» (с предупреждением, старый скрипт перестаёт работать).
2. **Заявки** — правила доставки: email (список адресов), Telegram (chat_id + токен бота клиента —
   поле-пароль, после сохранения показываем «токен сохранён»), webhook (URL + секрет), переключатели
   «включено», кнопка «Отправить тестовую заявку», список последних заявок с отметками
   доставлено/не доставлено. Никаких ошибок стека — только «не доставлено, проверьте настройки».
3. **База знаний** — текстовая область (о компании, услуги, цены, сроки, доставка/оплата, возврат,
   контакты, FAQ), счётчик символов, подсказка «чем конкретнее, тем точнее ответы», кнопка
   «Сохранить». Плюс поля виджета: имя агента, приветствие, тон, акцентный цвет, позиция, язык,
   ссылка на политику конфиденциальности.
4. **Тариф и кредиты** — пакет, период, остатки (всего/период/докупка), «Докупить кредиты»,
   «Сменить пакет», переключатель автопродления (существующий `project_auto_renew`), документы
   (счёт/акт) — ссылка на вкладку «Документы».
5. **Поддержка** — контакты ST96 (Telegram, email, `/support`), краткая инструкция «что прислать,
   чтобы ускорить помощь» (id агента, адрес сайта, время).

Все действия — через существующий `api()` кабинета (`/api/cabinet`), без прямых запросов к Supabase.
Состояние загрузки/ошибки — как в остальном кабинете; ошибки API переводятся через `ERR_MSG`.

## 7. Админка

Карточка клиента (`/clients/:id`) — блок «Продукты Sale AI-агента»:

- список агентов клиента: название, сайт, статус, ключ (маска `sa_…last4`), период, кредиты
  (период/докупка/всего), сообщений/заявок, последняя активность;
- настройки доставки (email-адреса, chat_id, webhook URL; секреты — только «задан/не задан»);
- последние заявки и журнал доставки (канал, статус, ошибка);
- кнопки поддержки: «Приостановить/Возобновить», «Перевыпустить ключ», «Продлить вручную»
  (оформление заказа), ссылка на «Ошибки агента» с фильтром по клиенту;
- **«Выдать 7 дней пробно»** — пробный период по заявке «Запросить 7 дней» с сайта
  (`grant_trial`, `crm/server/saleAgent/trial.ts`): создаёт период пакета `agent-start`
  на 7 дней (100 кредитов) и сразу провижинит агента, поэтому модуль появляется в кабинете
  клиента без заказа и оплаты. Правила: один пробный период на проект, при действующем пакете
  агента пробный не выдаётся; проект берётся текущий (с активным пакетом поддержки), иначе
  последний, иначе создаётся «Мой проект».

Страница «Ошибки агента» (`/errors`, только админ): таблица `sale_agent_errors` с фильтрами
(уровень, scope, клиент, агент, дата), раскрытие `meta`, переход в карточку клиента. Клиенту этот
раздел не показывается никогда.

## 8. Приёмка

- `npx tsc -b` без ошибок; `npm run test:server` без падений (существующие 310 тестов + новые).
- Миграция применяется идемпотентно (повторный запуск не ломает данные).
- Оплата пакета агента → в кабинете появляется продукт; админ не участвует.
- Скрипт на тестовой странице: чат отвечает, кредит списывается, при 0 кредитов — понятное сообщение.
- Заявка уходит на email и в Telegram клиента, в ST96 не уходит; журнал доставки виден в админке.
- Ошибка LLM/доставки видна только в админке (`sale_agent_errors`), клиент видит нейтральный статус.
- Секреты (токен бота, webhook-секрет) не возвращаются ни в одном ответе API.

## 9. Команды

```bash
cd /home/dsh/work/CRM-ST96
npx tsc -b          # типы сайта, кабинета и админки
npm run test:server # тесты сервера
```

### Сквозная проверка на живом контуре

`scripts/e2e-sale-agent.ts` проходит весь путь клиента на боевых API и базе: тестовый клиент
и проект → корзина и оформление заказа на пакет агента → подтверждение оплаты
(`cabinet_confirm_payment`) → появление продукта в кабинете → сохранение настроек и секрета
Telegram → проверка, что токен не возвращается в ответе → публичный `/api/sa?action=config`
по ключу → перевыпуск ключа (старый перестаёт работать) → пауза и возобновление → закрытость
кабинета без сессии. В конце скрипт всегда удаляет созданные записи и auth-пользователя.

```bash
E2E_ALLOW=1 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... \
  npx tsx scripts/e2e-sale-agent.ts
```

Скрипт пишет в боевую базу, поэтому без `E2E_ALLOW=1` отказывается запускаться.
