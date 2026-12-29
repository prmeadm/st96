# Оболочка админки

Каркас /admin: вход, навигация, общие UI-компоненты, стили, уведомление о новой версии.

Граф раздела: `graphify-out/sections/admin/graph.json` (274 узлов, 543 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/admin/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/admin/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npx tsc -b && npm run build`.

## Файлы

- `crm/admin/supabase.ts` — 39 узл.
- `crm/admin/pages/support/SupportPage.tsx` — 28 узл.
- `crm/admin/pages/SaleAgentModal.tsx` — 21 узл.
- `crm/admin/pages/MarketingPage.tsx` — 16 узл.
- `crm/admin/pages/CatalogPage.tsx` — 14 узл.
- `crm/admin/pages/CrmAutomation.tsx` — 13 узл.
- `crm/admin/types.ts` — 12 узл.
- `crm/admin/auth.tsx` — 12 узл.
- `crm/admin/pages/support/shared.ts` — 11 узл.
- `crm/admin/pages/Kanban.tsx` — 9 узл.
- `crm/admin/pages/SaleAgentPage.tsx` — 9 узл.
- `crm/admin/pages/PaymentPage.tsx` — 8 узл.
- `crm/admin/ui/SegmentBuilder.tsx` — 7 узл.
- `crm/admin/ui/NotificationsBell.tsx` — 7 узл.
- `crm/admin/pages/SaleAgentManualModal.tsx` — 7 узл.
- `crm/admin/AdminApp.tsx` — 7 узл.
- `crm/admin/ui/QuickNav.tsx` — 6 узл.
- `crm/admin/ui/Seg.tsx` — 6 узл.
- `crm/admin/pages/StaffPage.tsx` — 5 узл.
- `crm/admin/pages/FilterBar.tsx` — 5 узл.
- `crm/admin/pages/CrmPage.tsx` — 4 узл.
- `crm/admin/pages/MessagingPage.tsx` — 4 узл.
- `crm/admin/ui/Icon.tsx` — 4 узл.
- `crm/admin/pages/EmailsPage.tsx` — 4 узл.
- `crm/admin/highlight.tsx` — 3 узл.
- `crm/admin/index.html` — 3 узл.
- `crm/admin/ui/SaveButton.tsx` — 3 узл.
- `crm/admin/api.ts` — 2 узл.
- `crm/admin/ui/BackLink.tsx` — 2 узл.
- `crm/admin/ui/RowActions.tsx` — 2 узл.
- `crm/admin/main.tsx` — 1 узл.

## Главные узлы (больше всего связей)

- `Icon()` (crm/admin/ui/Icon.tsx:L52)
- `fmtDate()` (crm/admin/types.ts:L77)
- `Query` (crm/admin/supabase.ts:L7)
- `supabase` (crm/admin/supabase.ts:L71)
- `callApi()` (crm/admin/api.ts:L2)
- `Shell()` (crm/admin/AdminApp.tsx:L77)
- `.push()` (crm/admin/supabase.ts:L12)
- `SupportPage()` (crm/admin/pages/support/SupportPage.tsx:L826)
- `RowActions()` (crm/admin/ui/RowActions.tsx:L5)
- `SaleAgentPage()` (crm/admin/pages/SaleAgentPage.tsx:L56)
- `clientTitle()` (crm/admin/types.ts:L80)
- `BackLink()` (crm/admin/ui/BackLink.tsx:L6)

## От чего зависит (вызовы в другие разделы)

- **Заявки и клиенты** (31): `ClientPage()`, `ClientPage.tsx`, `ClientsPage()`, `ClientsPage.tsx`, `Cond`, `CondValue`
- **Агент, ИИ и аналитика** (26): `AUTO_MODEL`, `AgentPage()`, `AgentPage.tsx`, `AnalyticsPage()`, `AnalyticsPage.tsx`, `CLIENT_MODEL`
- **Рассылки** (15): `BroadcastPage()`, `BroadcastPage.tsx`, `BroadcastsPage()`, `BroadcastsPage.tsx`, `SEGMENT_FIELDS`, `SEGMENT_OPS`
- **Воронки** (6): `FunnelPage()`, `FunnelPage.tsx`, `FunnelsHubPage()`, `FunnelsHubPage.tsx`
- **Шаблоны и медиа** (3): `MediaField()`, `MediaField.tsx`
- **Запись на встречу** (3): `BookingPage()`, `BookingPage.tsx`
- **Данные и инфраструктура** (3): `SITE_OFFERS`, `SITE_SERVICES`, `server/catalog.ts`
- **Сайт st96.by** (2): `services`, `services.ts`

## Кто зависит от раздела (менять осторожно)

- **Заявки и клиенты** (94): `BackLink()`, `BackLink.tsx`, `Client`, `FilterBar()`, `FilterBar.tsx`, `GROUP_LINK_ID`
- **Агент, ИИ и аналитика** (44): `BackLink()`, `BackLink.tsx`, `Icon()`, `Icon.tsx`, `KIND_OPTIONS`, `RowActions()`
- **Рассылки** (34): `BackLink()`, `BackLink.tsx`, `Icon()`, `Icon.tsx`, `PICK_KINDS`, `RowActions()`
- **Воронки** (32): `BackLink()`, `BackLink.tsx`, `Icon()`, `Icon.tsx`, `RowActions()`, `RowActions.tsx`
- **Шаблоны и медиа** (26): `Icon()`, `Icon.tsx`, `IconName`, `KIND_OPTIONS`, `PICK_KINDS`, `Seg()`
- **Запись на встречу** (17): `Icon()`, `Icon.tsx`, `Seg()`, `Seg.tsx`, `admin/types.ts`, `api.ts`

## Типичные задачи этого раздела

- навигация
- общие компоненты
- стили админки

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
