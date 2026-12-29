# Данные и инфраструктура

Доступ к базе (Repo, Supabase, тестовая память), каталог услуг сайта, задания по расписанию /api/jobs, миграции Supabase, вход в админку.

Граф раздела: `graphify-out/sections/core/graph.json` (467 узлов, 664 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/core/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/core/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npm run test:server`.

## Файлы

- `crm/server/repo.ts` — 115 узл.
- `crm/supabase/migrations/0001_core.sql` — 40 узл.
- `crm/supabase/migrations/0024_cabinet.sql` — 38 узл.
- `crm/supabase/migrations/0016_support.sql` — 21 узл.
- `crm/supabase/migrations/0033_sale_agents.sql` — 21 узл.
- `crm/supabase/migrations/0051_sale_agent_module.sql` — 18 узл.
- `crm/server/catalog.ts` — 16 узл.
- `crm/server/adminAuth.ts` — 9 узл.
- `crm/supabase/migrations/0015_crm_schema.sql` — 8 узл.
- `crm/supabase/migrations/0010_analytics.sql` — 8 узл.
- `crm/supabase/migrations/0005_broadcasts.sql` — 6 узл.
- `crm/supabase/migrations/0067_crm_kanban.sql` — 6 узл.
- `crm/supabase/migrations/0059_offer_acceptances.sql` — 6 узл.
- `crm/supabase/migrations/0071_discounts.sql` — 6 узл.
- `crm/supabase/migrations/0025_catalog.sql` — 5 узл.
- `crm/supabase/migrations/0072_sale_agent_prices_credits_second_site.sql` — 5 узл.
- `crm/supabase/migrations/0035_payments.sql` — 5 узл.
- `crm/supabase/migrations/0008_booking.sql` — 5 узл.
- `crm/supabase/migrations/0027_auth_tokens.sql` — 4 узл.
- `crm/supabase/migrations/0056_document_outbox_trigger.sql` — 4 узл.
- `crm/supabase/migrations/0049_annual_packages.sql` — 4 узл.
- `crm/supabase/migrations/0070_outbox_claim.sql` — 4 узл.
- `crm/supabase/migrations/0006_agent.sql` — 4 узл.
- `crm/supabase/migrations/0004_templates.sql` — 4 узл.
- `crm/supabase/migrations/0030_email_templates.sql` — 4 узл.
- `crm/supabase/planned/README.md` — 3 узл.
- `crm/supabase/migrations/0066_booking_links.sql` — 3 узл.
- `crm/supabase/migrations/0061_agent_periods_kind.sql` — 3 узл.
- `crm/supabase/migrations/0013_filter_presets.sql` — 3 узл.
- `crm/supabase/migrations/0053_billing.sql` — 3 узл.
- `crm/supabase/migrations/0054_confirm_payment_per_line.sql` — 3 узл.
- `crm/server/memoryRepo.ts` — 3 узл.
- `crm/supabase/migrations/0032_staff_roles.sql` — 3 узл.
- `crm/supabase/migrations/0080_staff_roles_and_lockdown.sql` — 3 узл.
- `crm/supabase/migrations/0062_sale_agent_db_sources.sql` — 3 узл.
- `crm/supabase/migrations/0074_swap_second_site_discounts.sql` — 2 узл.
- `api/geo.ts` — 2 узл.
- `crm/supabase/migrations/0075_same_second_site_discount_25.sql` — 2 узл.
- `crm/supabase/migrations/0065_renewal_window_widen.sql` — 2 узл.
- `crm/supabase/migrations/0007_settings.sql` — 2 узл.
- `crm/supabase/migrations/0037_password_reset.sql` — 2 узл.
- `crm/supabase/migrations/0069_payment_auto_confirm_security.sql` — 2 узл.
- `crm/supabase/migrations/0041_confirm_package_without_project.sql` — 2 узл.
- `crm/supabase/migrations/0052_cabinet_modules.sql` — 2 узл.
- `crm/server/adminAuth.test.ts` — 2 узл.
- `crm/supabase/migrations/0011_tg_links.sql` — 2 узл.
- `crm/supabase/migrations/0014_lead_interests.sql` — 2 узл.
- `crm/supabase/migrations/0026_cabinet_identity.sql` — 2 узл.
- `api/jobs.ts` — 2 узл.
- `crm/supabase/migrations/0002_dialogs.sql` — 2 узл.
- `crm/supabase/migrations/0034_payment_settings.sql` — 2 узл.
- `crm/supabase/migrations/0064_confirm_payment_amount_check.sql` — 2 узл.
- `crm/supabase/migrations/0036_staff_admin.sql` — 1 узл.
- `crm/supabase/migrations/0055_project_settings.sql` — 1 узл.
- `crm/supabase/migrations/0048_agent_package_prices.sql` — 1 узл.
- `crm/supabase/migrations/0039_catalog_services_ai.sql` — 1 узл.
- `crm/supabase/migrations/0017_support_thanks.sql` — 1 узл.
- `crm/supabase/migrations/0020_support_attachments.sql` — 1 узл.
- `crm/supabase/migrations/0009_site_services.sql` — 1 узл.
- `crm/supabase/migrations/0021_support_project_selection.sql` — 1 узл.
- `crm/supabase/migrations/0058_backfill_orders.sql` — 1 узл.
- `crm/supabase/migrations/0003_funnels_runtime.sql` — 1 узл.
- `crm/supabase/migrations/0040_catalog_agent_packages.sql` — 1 узл.
- `crm/supabase/migrations/0079_english_package_titles.sql` — 1 узл.
- `crm/supabase/migrations/0057_signer.sql` — 1 узл.
- `crm/supabase/migrations/0023_app_settings_support_write.sql` — 1 узл.
- `crm/supabase/migrations/0043_catalog_details_en_text.sql` — 1 узл.
- `crm/supabase/migrations/0078_revoke_auth_user_exists.sql` — 1 узл.
- `crm/supabase/migrations/0046_agent_trial_7_days.sql` — 1 узл.
- `crm/supabase/migrations/0044_support_catalog_packages.sql` — 1 узл.
- `crm/supabase/migrations/0060_sale_agent_summary.sql` — 1 узл.
- `crm/supabase/migrations/0031_security_lockdown.sql` — 1 узл.
- `crm/supabase/migrations/0073_fix_agent_business_professional_prices.sql` — 1 узл.
- `crm/supabase/migrations/0012_site_consent.sql` — 1 узл.
- `crm/supabase/migrations/0031_security_lockdown_rollback.sql` — 1 узл.
- `crm/supabase/migrations/0019_support_confirmation.sql` — 1 узл.
- `crm/supabase/migrations/0022_credits.sql` — 1 узл.
- `crm/supabase/migrations/0077_rename_agent_professional_to_pro.sql` — 1 узл.
- `crm/supabase/migrations/0045_support_catalog_content.sql` — 1 узл.
- `crm/supabase/migrations/0028_auth_token_used.sql` — 1 узл.
- `crm/supabase/migrations/0038_catalog_rich.sql` — 1 узл.
- `crm/supabase/migrations/0042_catalog_en.sql` — 1 узл.
- `crm/supabase/migrations/0050_agent_basic_price.sql` — 1 узл.
- `crm/supabase/migrations/0047_agent_credits.sql` — 1 узл.
- `crm/supabase/migrations/0068_crm_automation_rls.sql` — 1 узл.
- `crm/supabase/migrations/0018_support_voice.sql` — 1 узл.
- `crm/supabase/migrations/0029_onboarding_default.sql` — 1 узл.
- `crm/supabase/migrations/0063_sale_agent_db_engine.sql` — 1 узл.
- `crm/supabase/migrations/0076_catalog_rls_and_function_grants.sql` — 1 узл.

## Главные узлы (больше всего связей)

- `Repo` (crm/server/repo.ts:L99)
- `json()` (crm/server/adminAuth.ts:L5)
- `supabaseRepo()` (crm/server/repo.ts:L237)
- `crm.orders` (crm/supabase/migrations/0024_cabinet.sql:L66)
- `requireAdmin()` (crm/server/adminAuth.ts:L81)
- `crm.package_periods` (crm/supabase/migrations/0016_support.sql:L77)
- `crm.client_projects` (crm/supabase/migrations/0016_support.sql:L41)
- `crm.sale_agents` (crm/supabase/migrations/0033_sale_agents.sql:L18)
- `memoryRepo()` (crm/server/memoryRepo.ts:L53)
- `crm.packages` (crm/supabase/migrations/0016_support.sql:L19)
- `ClientRow` (crm/server/repo.ts:L15)
- `MemoryRepo` (crm/server/memoryRepo.ts:L11)

## От чего зависит (вызовы в другие разделы)

- **Воронки** (15): `Funnel`, `JobRow`, `RunRow`, `funnels/types.ts`
- **Агент, ИИ и аналитика** (12): `AgentStats`, `AgentTask`, `Consalt-agent/types.ts`
- **Запись на встречу** (12): `BookingInsert`, `BookingRow`, `booking/types.ts`
- **Рассылки** (11): `AudienceClient`, `BroadcastRow`, `Segment`, `broadcasts.ts`
- **Шаблоны и медиа** (8): `TemplateKind`, `TemplateRow`, `templates.ts`
- **Сайт st96.by** (4): `content.en.ts`, `services`, `services.ts`, `servicesEn`

## Кто зависит от раздела (менять осторожно)

- **Бот и диалоги** (61): `.bumpTemplateUsed()`, `.claimUpdate()`, `.clientCreditsOverview()`, `.confirmTelegramAuth()`, `.findActiveRun()`, `.findClient()`
- **Запись на встречу** (53): `.countRecentBookings()`, `.enqueueJob()`, `.findClient()`, `.findClientById()`, `.getBooking()`, `.getSetting()`
- **Заявки и клиенты** (43): `.countLeads()`, `.findClient()`, `.findLeadByContact()`, `.findLeadByMessage()`, `.getLead()`, `.insertClient()`
- **Воронки** (30): `ClientRow`, `MemoryRepo`, `Repo`, `SITE_SERVICES`, `memoryRepo()`, `memoryRepo.ts`
- **Агент, ИИ и аналитика** (25): `.addTag()`, `.getAgentTask()`, `.getSetting()`, `.insertLlmUsage()`, `MemoryRepo`, `Repo`
- **Рассылки** (17): `.claimRecipients()`, `.finishRecipient()`, `.getBroadcast()`, `.insertMessage()`, `.insertRecipients()`, `.listActiveBroadcasts()`
- **Оболочка админки** (3): `SITE_OFFERS`, `SITE_SERVICES`, `server/catalog.ts`
- **Шаблоны и медиа** (2): `SITE_SERVICES`, `server/catalog.ts`

## Типичные задачи этого раздела

- новая таблица или миграция
- метод Repo
- расписание задач

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
