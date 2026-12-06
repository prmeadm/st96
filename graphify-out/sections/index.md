# Разделы проекта ST96: карта для коротких сессий

Одна задача = один раздел = одна сессия. Новая сессия читает `CLAUDE.md`, этот файл и справку только своего раздела, а код открывает по графу раздела. Так контекст остаётся маленьким и лимиты не сгорают.

| Раздел | Что внутри | Узлов | Файлов | Справка |
|---|---|---|---|---|
| Воронки | Движок воронок | 189 | 22 | [`funnels.md`](funnels.md) |
| Бот и диалоги | Вебхук Telegram | 55 | 7 | [`bot.md`](bot.md) |
| Заявки и клиенты | Приём заявок | 122 | 19 | [`leads.md`](leads.md) |
| Запись на встречу | Расписание и слоты | 138 | 15 | [`booking.md`](booking.md) |
| Рассылки | Массовые рассылки по сегментам | 30 | 5 | [`broadcasts.md`](broadcasts.md) |
| Шаблоны и медиа | Библиотека шаблонов | 33 | 5 | [`templates.md`](templates.md) |
| Агент, ИИ и аналитика | Задания агента | 160 | 23 | [`agent.md`](agent.md) |
| Данные и инфраструктура | Доступ к базе | 366 | 58 | [`core.md`](core.md) |
| Оболочка админки | Каркас /admin: вход | 175 | 21 | [`admin.md`](admin.md) |
| Сайт st96.by | Публичный сайт | 445 | 104 | [`site.md`](site.md) |

## Как начать сессию по разделу

Первое сообщение в новой сессии, например:

> Раздел «Воронки». Прочитай CLAUDE.md и graphify-out/sections/funnels.md, дальше работай только в этом разделе. Задача: …

Обновить граф и справки после изменений в коде: `graphify update . && python3 scripts/graph-sections.py`.

## Файлы вне разделов (не продуктовый код или конфиги)

- `package.json`
- ``
- `API-ST96/handlers/cabinet.ts`
- `docs/cabinet/screens-flows.md`
- `docs/PLATFORM.md`
- `st96_leads_bot/Support-agent/types.ts`
- `API-ST96/handlers/sale-agent.ts`
- `api/agent-core.rs`
- `docs/SUPPORT-SPEC.md`
- `docs/CABINET-SPEC.md`
- `docs/cabinet/data-api.md`
- `HANDOFF.md`
- `tsconfig.app.json`
- `crm/server/authSession.ts`
- `crm/server/emailTemplates.ts`
- `tsconfig.node.json`
- `docs/TOOLING.md`
- `API-ST96/handlers/catalog.ts`
- `docs/DATABASE.md`
- `crm/server/acquiring.ts`
- `st96_leads_bot/Support-agent/voice.ts`
- `st96_leads_bot/Support-agent/agent.ts`
- `st96_leads_bot/Support-agent/worker.ts`
- `crm/server/paymentSecrets.ts`
- `docs/VISUAL-GUIDE.md`
