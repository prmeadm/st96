# Воронки

Движок воронок (запуск, кнопки, условия, действия, паузы, запись из воронки, повторы при сбоях), отправка в Telegram (медиа с подписью, YouTube, кружки, 429), конструктор в админке.

Граф раздела: `graphify-out/sections/funnels/graph.json` (193 узлов, 448 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/funnels/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/funnels/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npx tsx --test crm/server/funnels/*.test.ts crm/server/media.test.ts st96_leads_bot/bot/keyboard.test.ts st96_leads_bot/bot/videonote.test.ts`.

## Файлы

- `crm/server/funnels/engine.ts` — 26 узл.
- `crm/admin/builder/catalog.ts` — 23 узл.
- `crm/server/funnels/types.ts` — 18 узл.
- `crm/admin/builder/Nodes.tsx` — 17 узл.
- `crm/server/media.ts` — 14 узл.
- `crm/admin/builder/Editor.tsx` — 12 узл.
- `st96_leads_bot/bot/telegramOut.ts` — 10 узл.
- `crm/server/funnels/realFunnel.test.ts` — 9 узл.
- `crm/server/funnels/engine.test.ts` — 8 узл.
- `crm/admin/ui/VideoNoteField.tsx` — 8 узл.
- `crm/admin/builder/Builder.tsx` — 6 узл.
- `crm/server/funnels/retry.ts` — 6 узл.
- `crm/admin/pages/FunnelsHubPage.tsx` — 4 узл.
- `crm/admin/pages/FunnelsPage.tsx` — 4 узл.
- `crm/server/funnels/triggers.ts` — 4 узл.
- `crm/admin/pages/FunnelPage.tsx` — 4 узл.
- `crm/admin/builder/Preview.tsx` — 4 узл.
- `st96_leads_bot/bot/videonote.test.ts` — 3 узл.
- `crm/admin/builder/Edges.tsx` — 3 узл.
- `crm/server/funnels/demo.ts` — 3 узл.
- `crm/server/funnels/validate.ts` — 3 узл.
- `crm/server/media.test.ts` — 2 узл.
- `st96_leads_bot/bot/keyboard.test.ts` — 2 узл.

## Главные узлы (больше всего связей)

- `telegramOut()` (st96_leads_bot/bot/telegramOut.ts:L55)
- `advance()` (crm/server/funnels/engine.ts:L205)
- `Ic()` (crm/admin/builder/Nodes.tsx:L21)
- `Editor()` (crm/admin/builder/Editor.tsx:L119)
- `Inner()` (crm/admin/builder/Builder.tsx:L23)
- `str()` (crm/server/funnels/types.ts:L36)
- `Shell()` (crm/admin/builder/Nodes.tsx:L25)
- `Funnel` (crm/server/funnels/types.ts:L12)
- `handleClick()` (crm/server/funnels/engine.ts:L115)
- `VideoNoteField()` (crm/admin/ui/VideoNoteField.tsx:L70)
- `Graph` (crm/server/funnels/types.ts:L10)
- `startFunnel()` (crm/server/funnels/engine.ts:L95)

## От чего зависит (вызовы в другие разделы)

- **Оболочка админки** (32): `BackLink()`, `BackLink.tsx`, `Icon()`, `Icon.tsx`, `RowActions()`, `RowActions.tsx`
- **Данные и инфраструктура** (30): `ClientRow`, `MemoryRepo`, `Repo`, `SITE_SERVICES`, `memoryRepo()`, `memoryRepo.ts`
- **Запись на встречу** (11): `FORMAT_KEYS`, `FormatKey`, `ServiceKey`, `bookingUrl()`, `bookingUrlFor()`, `hasFreeSlots()`
- **Шаблоны и медиа** (9): `MediaField()`, `MediaField.tsx`, `TPL_KINDS`, `TemplateRow`, `TemplatesPage()`, `TemplatesPage.tsx`
- **Бот и диалоги** (5): `dialog.ts`, `notifyTopic()`, `sendContent()`
- **Агент, ИИ и аналитика** (3): `TranslateButton()`, `TranslateButton.tsx`

## Кто зависит от раздела (менять осторожно)

- **Бот и диалоги** (35): `CAPTION_LIMIT`, `Env`, `NOT_A_FILE_ERROR`, `TRIGGER`, `canonicalVideoUrl()`, `demo.ts`
- **Данные и инфраструктура** (15): `Funnel`, `JobRow`, `RunRow`, `funnels/types.ts`
- **Оболочка админки** (6): `FunnelPage()`, `FunnelPage.tsx`, `FunnelsHubPage()`, `FunnelsHubPage.tsx`

## Типичные задачи этого раздела

- новый тип блока или действия
- поведение кнопок и веток
- как выглядит сообщение в Telegram
- статистика воронок
- блок «ИИ-ответ»

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
