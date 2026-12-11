# Разделы проекта ST96: карта для коротких сессий

Одна задача = один раздел = одна сессия. Новая сессия читает `CLAUDE.md`, этот файл и справку только своего раздела, а код открывает по графу раздела. Так контекст остаётся маленьким и лимиты не сгорают.

| Раздел | Что внутри | Узлов | Файлов | Справка |
|---|---|---|---|---|
| Воронки | Движок воронок | 189 | 22 | [`funnels.md`](funnels.md) |
| Бот и диалоги | Вебхук Telegram | 58 | 7 | [`bot.md`](bot.md) |
| Заявки и клиенты | Приём заявок | 137 | 19 | [`leads.md`](leads.md) |
| Запись на встречу | Расписание и слоты | 139 | 15 | [`booking.md`](booking.md) |
| Рассылки | Массовые рассылки по сегментам | 30 | 5 | [`broadcasts.md`](broadcasts.md) |
| Шаблоны и медиа | Библиотека шаблонов | 33 | 5 | [`templates.md`](templates.md) |
| Агент, ИИ и аналитика | Задания агента | 160 | 23 | [`agent.md`](agent.md) |
| Данные и инфраструктура | Доступ к базе | 427 | 74 | [`core.md`](core.md) |
| Оболочка админки | Каркас /admin: вход | 189 | 24 | [`admin.md`](admin.md) |
| Сайт st96.by | Публичный сайт | 653 | 149 | [`site.md`](site.md) |

## Как начать сессию по разделу

Первое сообщение в новой сессии, например:

> Раздел «Воронки». Прочитай CLAUDE.md и graphify-out/sections/funnels.md, дальше работай только в этом разделе. Задача: …

Обновить граф и справки после изменений в коде: `graphify update . && python3 scripts/graph-sections.py`.

## Файлы вне разделов (не продуктовый код или конфиги)

- ``
- `rust/pdf-rs/src/port.rs`
- `docs/cabinet/prototype.html`
- `docs/cabinet/data-api.md`
- `docs/PLATFORM.md`
- `rust/cabinet-rs/src/port.rs`
- `package.json`
- `docs/cabinet/screens-flows.md`
- `docs/CABINET-SPEC.md`
- `crm/server/saleAgent/settings.ts`
- `rust/cabinet-rs/src/wire.rs`
- `docs/CABINET-V2-MODULES.md`
- `rust/cabinet-rs/index.cjs`
- `docs/SUPPORT-SPEC.md`
- `panel/src/product.rs`
- `docs/SALE-AGENT-SPEC.md`
- `API-ST96/handlers/cabinet.ts`
- `panel/src/auth.rs`
- `crm/server/saleAgent/catalog.ts`
- `HANDOFF.md`
- `docs/DATABASE.md`
- `panel/src/main.rs`
- `docs/payments.md`
- `crm/server/saleAgent/chat.ts`
- `rust/pdf-rs/src/js.rs`
