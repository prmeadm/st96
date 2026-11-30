# Агент, ИИ и аналитика

Задания агента (план, согласование, шаги), модель Gemini и свои модели, перевод на английский, учёт токенов, разделы «Агент», «Настройки», «Аналитика».

Граф раздела: `graphify-out/sections/agent/graph.json` (160 узлов, 314 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/agent/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/agent/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npx tsx --test st96_leads_bot/Consalt-agent/*.test.ts crm/server/translate.test.ts crm/server/usage.test.ts`.

## Файлы

- `st96_leads_bot/Consalt-agent/engine.ts` — 22 узл.
- `crm/server/usage.ts` — 15 узл.
- `st96_leads_bot/Consalt-agent/groupImport.ts` — 15 узл.
- `st96_leads_bot/Consalt-agent/models.ts` — 14 узл.
- `st96_leads_bot/Consalt-agent/tools.ts` — 13 узл.
- `crm/admin/pages/AnalyticsPage.tsx` — 12 узл.
- `st96_leads_bot/Consalt-agent/types.ts` — 10 узл.
- `st96_leads_bot/Consalt-agent/llm.ts` — 10 узл.
- `st96_leads_bot/Consalt-agent/agent.test.ts` — 8 узл.
- `crm/server/translate.ts` — 6 узл.
- `crm/admin/pages/AgentPage.tsx` — 6 узл.
- `st96_leads_bot/Consalt-agent/deps.ts` — 5 узл.
- `crm/admin/pages/SettingsPage.tsx` — 4 узл.
- `crm/admin/pages/ModelPicker.tsx` — 3 узл.
- `api/analytics-admin.ts` — 2 узл.
- `crm/server/usage.test.ts` — 2 узл.
- `api/status.ts` — 2 узл.
- `api/agent.ts` — 2 узл.
- `crm/admin/ui/TranslateButton.tsx` — 2 узл.
- `api/agent-model.ts` — 2 узл.
- `api/translate.ts` — 2 узл.
- `crm/server/translate.test.ts` — 2 узл.
- `st96_leads_bot/Consalt-agent/llm.test.ts` — 1 узл.

## Главные узлы (больше всего связей)

- `AnalyticsPage()` (crm/admin/pages/AnalyticsPage.tsx:L22)
- `parseJson()` (st96_leads_bot/Consalt-agent/llm.ts:L68)
- `LlmError` (st96_leads_bot/Consalt-agent/llm.ts:L11)
- `Llm` (st96_leads_bot/Consalt-agent/llm.ts:L4)
- `AgentTask` (st96_leads_bot/Consalt-agent/types.ts:L7)
- `makePlan()` (st96_leads_bot/Consalt-agent/engine.ts:L58)
- `parseCustom()` (st96_leads_bot/Consalt-agent/models.ts:L72)
- `openAiCompatible()` (st96_leads_bot/Consalt-agent/llm.ts:L27)
- `agentDeps()` (st96_leads_bot/Consalt-agent/deps.ts:L26)
- `resolveLlm()` (st96_leads_bot/Consalt-agent/deps.ts:L12)
- `importSlice()` (st96_leads_bot/Consalt-agent/groupImport.ts:L66)
- `reload()` (st96_leads_bot/Consalt-agent/engine.ts:L15)

## От чего зависит (вызовы в другие разделы)

- **Оболочка админки** (44): `BackLink()`, `BackLink.tsx`, `Icon()`, `Icon.tsx`, `KIND_OPTIONS`, `RowActions()`
- **Данные и инфраструктура** (25): `.addTag()`, `.getAgentTask()`, `.getSetting()`, `.insertLlmUsage()`, `MemoryRepo`, `Repo`
- **Шаблоны и медиа** (11): `MediaField()`, `MediaField.tsx`, `TPL_GENERAL`, `TPL_GOALS`, `TPL_KINDS`, `TPL_SERVICES`
- **Заявки и клиенты** (11): `ParsedLead`, `clientKey()`, `ingestGroupMessage()`, `ingestLead()`, `leads/ingest.ts`, `parse.ts`
- **Рассылки** (3): `Segment`, `broadcasts.ts`, `startBroadcast()`

## Кто зависит от раздела (менять осторожно)

- **Оболочка админки** (13): `AgentPage()`, `AgentPage.tsx`, `AnalyticsPage()`, `AnalyticsPage.tsx`, `DEFAULT_PRICES`, `PRICE_SETTING`
- **Данные и инфраструктура** (12): `AgentStats`, `AgentTask`, `Consalt-agent/types.ts`
- **Шаблоны и медиа** (9): `TemplateStat`, `TranslateButton()`, `TranslateButton.tsx`, `popularityScore()`, `ratings()`, `usage.ts`
- **Воронки** (3): `TranslateButton()`, `TranslateButton.tsx`
- **Рассылки** (3): `TranslateButton()`, `TranslateButton.tsx`

## Типичные задачи этого раздела

- новый инструмент агента
- выбор модели
- перевод
- аналитика расходов

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
