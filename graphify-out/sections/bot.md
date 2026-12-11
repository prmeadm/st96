# Бот и диалоги

Вебхук Telegram, /start и /stop, темы клиентов в группе «Лиды ST96», команды сотрудников (/shablon, /book, //заметка, /close), пересылка диалога человеку.

Граф раздела: `graphify-out/sections/bot/graph.json` (58 узлов, 102 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/bot/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/bot/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npx tsx --test st96_leads_bot/bot/bot.test.ts`.

## Файлы

- `st96_leads_bot/bot/dialog.ts` — 13 узл.
- `st96_leads_bot/bot/siteRef.ts` — 11 узл.
- `st96_leads_bot/bot/bot.test.ts` — 11 узл.
- `st96_leads_bot/bot/bot.ts` — 11 узл.
- `st96_leads_bot/bot/support.ts` — 5 узл.
- `st96_leads_bot/bot/texts.ts` — 5 узл.
- `api/telegram.ts` — 2 узл.

## Главные узлы (больше всего связей)

- `createBot()` (st96_leads_bot/bot/bot.ts:L102)
- `sendContent()` (st96_leads_bot/bot/dialog.ts:L177)
- `handleTopicMessage()` (st96_leads_bot/bot/dialog.ts:L80)
- `beginStart()` (st96_leads_bot/bot/bot.ts:L69)
- `sendTemplate()` (st96_leads_bot/bot/dialog.ts:L243)
- `ensureClient()` (st96_leads_bot/bot/bot.ts:L35)
- `ensureTopic()` (st96_leads_bot/bot/dialog.ts:L38)
- `resumeAi()` (st96_leads_bot/bot/support.ts:L14)
- `relayToAdmins()` (st96_leads_bot/bot/dialog.ts:L52)
- `verifySiteRef()` (st96_leads_bot/bot/siteRef.ts:L41)
- `issueSiteRef()` (st96_leads_bot/bot/siteRef.ts:L60)
- `linkLeadClient()` (st96_leads_bot/bot/bot.ts:L26)

## От чего зависит (вызовы в другие разделы)

- **Данные и инфраструктура** (61): `.bumpTemplateUsed()`, `.claimUpdate()`, `.clientCreditsOverview()`, `.confirmTelegramAuth()`, `.findActiveRun()`, `.findClient()`
- **Воронки** (35): `CAPTION_LIMIT`, `Env`, `NOT_A_FILE_ERROR`, `TRIGGER`, `canonicalVideoUrl()`, `demo.ts`
- **Запись на встречу** (17): `bookingUrlFor()`, `createBooking()`, `decideBooking()`, `loadDirectAdmins()`, `notify.ts`, `notifyClientDecision()`
- **Заявки и клиенты** (10): `clickablePhone()`, `ingestGroupMessage()`, `ingestLead()`, `leads/ingest.ts`, `parse.ts`, `parseLead()`
- **Шаблоны и медиа** (6): `TPL_KINDS`, `TemplateKind`, `TemplateRow`, `fillTemplate()`, `templates.ts`

## Кто зависит от раздела (менять осторожно)

- **Воронки** (5): `dialog.ts`, `notifyTopic()`, `sendContent()`
- **Рассылки** (3): `dialog.ts`, `sendContent()`
- **Запись на встречу** (2): `bot.ts`, `createBot()`

## Типичные задачи этого раздела

- новая команда в теме
- тексты бота RU/EN
- поведение /start
- передача диалога человеку

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
