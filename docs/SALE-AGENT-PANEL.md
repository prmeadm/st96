# Sale AI-агент: продукт, внешний вид и панель управления (Rust)

Статус: в разработке (2026-12-07). Документ — контракт между виджетом на сайте клиента,
кабинетом клиента и внутренней панелью продукта. Код важнее текста: при расхождении
обновляем этот файл в том же коммите.

## 1. Что продаём

Sale AI-агент — **маскот с чатом** на сайте клиента (эталон — виджет на st96.by:
`site/src/components/sale-agent/SaleWidget.tsx` + `Mascot.tsx`). У продукта есть
**глобальные** принципы работы, внешний вид и функции: их меняем мы, в одном месте.
Клиент в кабинете **выбирает только из предложенных вариантов** и заполняет знания о
своём бизнесе.

Следствия:

1. Виджет клиента обязан выглядеть и вести себя как виджет st96.by: маскот-лаунчер,
   панель чата, чипсы, заявка, голос, действия на сайте.
2. Наборы цветов/аксессуаров/мест задаёт продукт. Клиент не вводит произвольный цвет
   (раньше был свободный `accent` — убираем из кабинета, оставляем только пресеты).
3. Глобальные функции (голос, форма заявки, действия, проактивные подсказки, сводка)
   включаются/выключаются в панели продукта и действуют на всех агентов.

## 2. Внешний вид: модель

`crm.sale_agents.config.appearance`:

```json
{
  "mascot": "acid",                 // acid | pink | violet | paper | ink
  "accessories": ["scarf"],         // подмножество: scarf | glasses | earrings
  "accessory_color": "pink",        // pink | acid | violet | paper | ink
  "chat": "acid",                   // acid | pink | violet | paper
  "position": "right"               // right | left
}
```

Старые поля `config.accent` и `config.position` остаются вычисляемыми (accent = цвет
темы чата, position = appearance.position) — для совместимости с уже сохранёнными
конфигами и публичным API. Новый код читает `appearance`.

Глобальные наборы и дефолты — `crm.app_settings`, ключ `sale_agent_product`:

```json
{
  "appearance": {
    "mascot": ["acid", "pink", "violet", "paper", "ink"],
    "accessories": ["scarf", "glasses", "earrings"],
    "accessory_colors": ["pink", "acid", "violet", "paper", "ink"],
    "chat": ["acid", "pink", "violet", "paper"],
    "positions": ["right", "left"]
  },
  "features": {
    "voice": true, "lead_form": true, "site_actions": true,
    "proactive": false, "summary": true
  },
  "defaults": { "mascot": "acid", "accessories": [], "accessory_color": "pink", "chat": "acid", "position": "right" }
}
```

Нет строки в `app_settings` → сервер и панель используют значения по умолчанию
(`DEFAULT_PRODUCT_SETTINGS` в `crm/server/saleAgent/settings.ts`).

Палитры (единые для React-маскота, embed-виджета и превью в панели):

| Тема | Тело (5 стопов) | Лицо |
|---|---|---|
| acid | `#FDFFB4 #EEFF74 #DDFF4A #C3E92F #9DBE1C` | `#14150E` |
| pink | `#FFD6EA #FF9AD5 #FF5FA8 #FF2D95 #C4126E` | `#14150E` |
| violet | `#EFE9FF #B79BFF #8B6BFF #6547D6` | `#14150E` |
| paper | `#FFFFFF #F8F7F1 #EDEBE2 #D8D5C8` | `#14150E` |
| ink | `#4A4A52 #333338 #24242A #17171B #0C0C0E` | `#D8FF3F` |

Аксессуары окрашиваются `accessory_color`: pink `#FFBBD9 #FF5FA8 #B01E5E`,
acid `#E9FFA0 #D8FF3F #8FA60F`, violet `#C9B8FF #8B6BFF #4B32A8`,
paper `#FFFFFF #E7E5DA #9A978A`, ink `#565660 #14150E #000000`.

Публичный конфиг (`GET /api/sa?action=config&key=sa_…`) отдаёт
`agent.appearance` и `features`.

## 3. Панель управления продуктом (Rust)

Отдельный сервис `panel/` на Rust (axum + maud + sqlx/Postgres). Это первый кусок
будущей всей админки на Rust; существующая React-админка `/admin` остаётся как есть.

### 3.1 Экраны

**`/` — «Продукт» (дашборд):**

- Сводка: всего агентов, активных, на паузе, истекают ≤7 дней, истекают ≤3 дней,
  израсходовано кредитов за 30 дней, остаток кредитов у всех клиентов.
- Таблица агентов: клиент, проект/сайт, статус, оплачен до (дней осталось), кредиты
  (израсходовано / остаток), модели, последняя активность.
- Подсветка продления: ≤7 дней — оранжевый, ≤3 дней — красный, истёк — серый.
- Фильтры: все / активные / пауза / скоро продление.
- Кнопка «Включить/Выключить» (active ↔ paused).

**`/agents/{id}` — карточка агента:**

- Клиент (имя, email, Telegram), проект, сайт, публичный ключ (маска), дата создания,
  последняя активность, статус установки скрипта (`last_seen_at`).
- Оплаченный период: начало → конец, дней осталось, лимит/остаток кредитов
  (период + докупки).
- Внешний вид: маскот, аксессуары, цвет аксессуаров, тема чата, место — свотчами.
- Настройки агента: имя, приветствие, тон, методика, персона, настойчивость, глубина.
- Функции (глобальные): голос, форма заявки, действия на сайте, проактивные, сводка.
- Доставка заявок: email/Telegram/webhook (только факт включения, без секретов).
- Расход: по дням (сообщения, кредиты, токены, заявки), модели (сообщения, токены),
  «реальные» деньги `usage.cost`, если заполнено.
- Последние 5 технических ошибок (`sale_agent_errors`).

**`/settings` — глобальные настройки продукта:**

- Наборы внешнего вида (чекбоксы допустимых маскотов/аксессуаров/цветов/тем/мест) и
  дефолты для новых агентов.
- Функции продукта (тумблеры).
- Сохранение в `crm.app_settings` (ключ `sale_agent_product`), сразу применяется к
  кабинету и публичному API (без пересборки).

### 3.2 Данные

Прямой Postgres (DATABASE_URL, sslmode=require), схема `crm`:

- `sale_agents` — агент, ключ, `status`, `config`, `last_seen_at`, `delivery`.
- `clients` / `client_projects` — клиент и сайт.
- `package_periods` + `packages` (`kind='agent'`) — оплаченный период и лимит кредитов.
- `client_credit_topups` — докупленные кредиты.
- `sale_agent_usage` — по дням: messages, credits, tokens, leads, cost.
- `sale_agent_conversations`, `sale_agent_messages` (`meta->>'model'`, `tokens`) — модели.
- `sale_agent_errors` — техжурнал.
- `admins` — допуск в панель (email/роль).
- `app_settings` — глобальные настройки продукта.

Остаток кредитов = `credits_limit - credits_used` активного периода пакета агента +
остатки докупок клиента по этому проекту. Формула совпадает с
`crm/server/saleAgent/products.ts` / SQL `crm.sale_agent_balance`.

### 3.3 Вход

Логин/пароль администратора Supabase (`POST {SUPABASE_URL}/auth/v1/token?grant_type=password`
с anon key), затем проверка `crm.admins` по email. Сессия — подписанная HMAC-SHA256
cookie (12 часов, HttpOnly, SameSite=Lax). Секреты только в env сервиса:
`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `PANEL_SECRET`, `PANEL_BASE`,
`BIND` (по умолчанию `127.0.0.1:8091`).

Для локальной разработки допустим `PANEL_DEV_OPEN=1` — только при bind на loopback.

### 3.4 Размещение

Прод: systemd-сервис `st96-panel` на VPS (БД — Supabase pooler **6543**, simple-протокол
без prepared statements: Hoster.by не выпускает 5432), nginx
`location /admin/product/ { proxy_pass http://127.0.0.1:8091; }` (префикс не срезается,
приложение знает `PANEL_BASE=/admin/product`). Бинарник собирается локально под
linux x86_64 и выкладывается вместе с unit-файлом. Выкладка — только после отдельного
подтверждения владельца.

Локально: `cd panel && cargo run`, `http://127.0.0.1:8091/`.

### 3.5 Ограничения

- Панель не меняет настройки агента (имя/тон/знания) — это кабинет клиента. Меняет:
  статус (вкл/выкл), глобальные настройки продукта.
- Секреты каналов не показываются и не редактируются.
- Данные клиента не удаляются.
- Никаких записей в прод-БД при разработке, кроме строки `app_settings` при сохранении
  настроек из панели; тестовые записи создаются только с префиксом `panel-test-` и
  удаляются после проверки.

## 4. Реализация панели (2026-12-07)

Первая версия — отдельный крейт `panel/` (Rust: axum + maud + sqlx/Postgres, вход через
Supabase GoTrue и `crm.admins`, HMAC-cookie 12 ч, `PANEL_BASE`). Реализованы экраны:
дашборд, карточка агента, глобальные настройки продукта; изменение статуса и сохранение
`app_settings.sale_agent_product`. Локальный запуск и проверка — `panel/README.md`.
Выложено на VPS 2026-12-07: systemd `st96-panel`, nginx `location /admin/product/`, вход — https://st96.by/admin/product/ (Supabase + `crm.admins`, owner).
