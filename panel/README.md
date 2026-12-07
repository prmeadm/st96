# ST96 · панель продукта «Sale AI-агент» (Rust)

Внутренняя панель управления продуктом Sale AI-агент. Первый сервис будущей админки
ST96 на Rust. Контракт — [`docs/SALE-AGENT-PANEL.md`](../docs/SALE-AGENT-PANEL.md).
Существующая React-админка `/admin` не затрагивается.

Стек: **axum + tokio + maud + sqlx/Postgres + reqwest (rustls)**. Никаких Node/React
в рантайме панели.

## Экраны

| Путь | Что |
|---|---|
| `/` | Дашборд «Продукт»: сводка, фильтры (все / активные / пауза / скоро продление), таблица агентов, тумблер «Включить/Выключить» |
| `/agents/{id}` | Карточка агента: клиент/сайт/ключ (маска), период и кредиты, внешний вид свотчами, настройки агента (read-only), функции, доставка без секретов, расход по дням, модели, cost, последние ошибки |
| `/settings` | Глобальные настройки продукта: наборы внешнего вида, дефолты, функции. Сохранение в `crm.app_settings`, ключ `sale_agent_product` |
| `/login`, `POST /logout` | Вход Supabase GoTrue (password grant) → проверка email в `crm.admins`; сессия — HMAC-SHA256 cookie на 12 ч |

Подсветка продления: `≤ 7` дней — оранжевая, `≤ 3` дней — красная, истёк — серая.
Кнопка статуса меняет только `crm.sale_agents.status` (`active ↔ paused`).

## Структура

```
panel/
  Cargo.toml            отдельный крейт и workspace (не влияет на корневой Cargo.toml)
  run-local.sh          локальный запуск: читает секреты из env-файлов, не печатает их
  scripts/smoke-test.mjs проверка на временном агенте panel-test-* (создаёт и удаляет)
  src/
    main.rs             env, роутер (с PANEL_BASE), handlers, ошибки
    config.rs           конфигурация, sslmode, проверки PANEL_DEV_OPEN/loopback
    auth.rs             Supabase login, crm.admins, HMAC-сессия, CSRF
    db.rs               запросы к crm (агенты, периоды, расход, настройки)
    model.rs            модель чтения + расчёт дней/кредитов
    product.rs          порт settings.ts: нормализация, палитры, подписи
    ui/                 maud-страницы (layout, dashboard, agent, settings, login, error)
    style.css           светлая админка ST96, адаптив до телефона
```

## Переменные окружения

| Переменная | Обязательна | Смысл |
|---|---|---|
| `DATABASE_URL` | да | Postgres, схема `crm`. Для удалённого хоста `sslmode=require` добавляется автоматически |
| `SUPABASE_URL` | да (кроме dev-open) | База Supabase Auth |
| `SUPABASE_ANON_KEY` | да (кроме dev-open) | Публичный ключ для password grant |
| `PANEL_SECRET` | да (кроме dev-open) | Секрет HMAC cookie-сессии, ≥ 16 символов |
| `PANEL_BASE` | нет | Префикс: `""` локально, `/admin/product` в проде |
| `BIND` | нет | `127.0.0.1:8091` по умолчанию |
| `PANEL_DEV_OPEN` | нет | `1` — вход отключён. Допустим **только** при bind на loopback; иначе сервис не стартует |

Секреты не логируются и не попадают в HTML. Публичный ключ агента показывается маской
`sa_abc…1234`; токены каналов доставки и подписи webhook не читаются.

## Локальный запуск

```bash
cd panel
./run-local.sh          # http://127.0.0.1:8091, PANEL_DEV_OPEN=1 по умолчанию
```

`run-local.sh` берёт `SUPABASE_DB_URL` из `~/.dsh/supabase.env`, `SUPABASE_URL` /
`VITE_SUPABASE_PUBLISHABLE_KEY` из `../.env.vercel.pull`, генерирует временный
`PANEL_SECRET` и ничего не печатает. Если в `.env.vercel.pull` секрет пришёл как
`[SENSITIVE]`, используется `VITE_SUPABASE_URL`.

Проверка на реальной БД без изменения данных:

```bash
cd panel && cargo build && cargo test
cd .. && node panel/scripts/smoke-test.mjs
```

Скрипт создаёт `panel-test client / project / agent`, проверяет дашборд, карточку,
переключение статуса, сохранение настроек, затем удаляет всё и убеждается, что в
`crm.sale_agents` снова ровно одна запись.

## Размещение

Прод: systemd-сервис `st96-panel` на VPS, nginx `location /admin/product/ { proxy_pass
http://127.0.0.1:8091; }` (префикс не срезается, `PANEL_BASE=/admin/product`).

VPS Hoster.by не выпускает 5432, поэтому панель подключается к Supabase pooler на
**6543** (transaction mode) и ходит simple-протоколом без prepared statements
(`src/db.rs`, `statement_cache_capacity(0)` + `sqlx::raw_sql`). `install.sh` сам меняет
порт в `DATABASE_URL`.

Готовые файлы: `deploy/st96-panel.service`, `deploy/nginx-admin-product.conf`,
`deploy/install.sh` (сборка release → пользователь `st96panel` → `/opt/st96-panel` →
`/etc/st96-panel.env` 0600 → snippet nginx → systemd + проверка healthz). Секреты скрипт
читает из `~/.dsh/supabase.env` и `.env.vercel.pull`, на экран не печатает. Запуск —
**только после подтверждения владельца**:

```bash
bash panel/deploy/install.sh --dry-run   # план
bash panel/deploy/install.sh             # выкладка
```

Откат: `systemctl disable --now st96-panel`, убрать `include snippets/st96-panel.conf`
из `st96-locations.conf`, `nginx -t && systemctl reload nginx`.

## Ограничения реализации

- Панель не редактирует настройки агента (имя/тон/знания) — только статус и глобальные
  настройки продукта.
- Секреты каналов не показываются и не редактируются.
- Данные клиентов не удаляются; панель вообще не делает DELETE.
- Запись в БД: только `sale_agents.status` (тумблер) и `app_settings.sale_agent_product`
  (сохранение настроек).
