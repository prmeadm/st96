# Graph Report - st96-site  (2026-11-29)

## Corpus Check
- 328 files · ~252,804 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: .css 15, .woff2 4, (none) 2)

## Summary
- 2448 nodes · 5963 edges · 164 communities (111 shown, 53 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 228 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a3f07075`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- framer-motion
- Repo
- 0024_cabinet.sql
- BroadcastPage.tsx
- bot.ts
- filter.ts
- json
- ST96 — визуальный гид (design system)
- Icon
- Out
- Repo
- ScheduleTab
- emailTemplates.ts
- funnels/engine.ts
- ModelPicker.tsx
- funnels/engine.ts
- AnalyticsPage.tsx
- SupportPage.tsx
- worker.ts
- 0016_support.sql
- 3. Сценарии
- realFunnel.test.ts
- i18n.ts
- 2. Экраны
- tools.ts
- attribution.ts
- BroadcastPage.tsx
- booking.test.ts
- engine.test.ts
- AgentScene.tsx
- manual.ts
- 0024_cabinet.sql
- repo.ts
- crm/api/cabinet.ts
- Личный кабинет клиента ST96 — экраны, сценарии, состояния
- leads/ingest.ts
- bot.test.ts
- booking.test.ts
- parse.ts
- manual.ts
- Reveal
- react
- 0015_crm_schema.sql
- support/types.ts
- SolutionScene.tsx
- CLAUDE.md
- ClientPage.tsx
- Аудит ST96 и связанных проектов — 2026-10-31
- vite.config.ts
- build.mjs
- Site Services Catalog
- VideoNoteField.tsx
- Передача проекта ST96 в новую сессию
- Icon
- react
- Карта проекта и правила размещения файлов
- processJob
- SolutionScene.tsx
- Design Audit Verdict
- service.ts
- design-is-2026-10-14/00-scope.md
- design-is-2026-10-14/02-scorecard.md
- design-is-2026-10-20/00-scope.md
- 3. Сценарии
- .claude/CLAUDE.md
- Editor.tsx
- AnalyticsPage.tsx
- crm.orders
- ST96 Platform Components
- Design Handoff Prompt
- Funnel Execution & Meetings
- Project Docs and Booking
- Lint Configuration Rules
- Build and Dev Scripts
- pdf.ts
- Design Handoff Prompt
- Nodes.tsx
- llm.ts
- crm.clients
- handler
- realFunnel.test.ts
- Code Graph Tooling
- Service Video Thumbnails
- Video Player Page
- crm/api/geo.ts
- crm/api/catalog.ts
- 0013_filter_presets.sql
- tsx / node --test — 117 серверных тестов
- Риск: .env с живыми ключами в исходниках деплоя retouch-studio
- tsconfig.json
- vercel.json
- План: редизайн визуального слоя админки ST96 в брендовом стиле сайта
- App Settings Schema
- Telegram Links Schema
- Admin SPA (/admin)
- Claude Code Hooks
- ST96 — сайт креативной студии
- AI Agents Video Poster
- AI Assistants Video Poster
- ref_node_assert
- AI Shops Video Poster
- Custom Solutions Video Thumbnail
- 0030_email_templates.sql
- Out
- SaaS Video Thumbnail
- crm/api/packages.ts
- Video Thumbnail Service
- Funnels Runtime Migration
- crm/server/agent/engine.ts (plan → approve → execute)
- Site Services Migration
- crm/api/cabinet.ts
- Site Consent SQL
- support/agent.ts
- Hero Video Compression
- Hyperframes Video Scenes
- Team Work Decomposition
- agent/types.ts
- AI Hero Video Poster
- Production Hero Video Poster
- worker.ts
- processJob
- period.test.ts
- Личный кабинет клиента ST96 — данные, миграция, API
- Личный кабинет клиента ST96 — дизайн и ТЗ
- CatalogPage.tsx
- bookingUrl
- pdf.ts
- Поддержка клиентов (ИИ-агент): ТЗ
- voice.ts
- crm/api/cabinet-pdf.ts
- handler
- bootstrap
- agent/agent.test.ts
- consult.ts
- material.ts
- HANDOFF.md
- crm/api/jobs.ts
- 0017_support_thanks.sql
- 0018_support_voice.sql
- 0019_support_confirmation.sql
- 0020_support_attachments.sql
- 0021_support_project_selection.sql
- 0022_credits.sql
- 0023_app_settings_support_write.sql
- ST96 Platform
- graph-sections.py
- Вход и регистрация в кабинете — страница /auth
- link.ts
- api/cabinet.ts

## God Nodes (most connected - your core abstractions)
1. `Repo` - 122 edges
2. `react` - 68 edges
3. `Icon()` - 60 edges
4. `createBot()` - 39 edges
5. `useLang()` - 38 edges
6. `react-router-dom` - 34 edges
7. `supabaseRepo()` - 30 edges
8. `localePath()` - 30 edges
9. `grammy` - 29 edges
10. `json()` - 28 edges

## Surprising Connections (you probably didn't know these)
- `4. Переменные окружения базы` --references--> `dbSchema()`  [INFERRED]
  docs/DATABASE.md → crm/server/env.ts
- `Как это работает` --references--> `parseLead()`  [INFERRED]
  docs/PLATFORM.md → crm/server/leads/parse.ts
- `4. Где разместить ссылки и согласия` --references--> `LeadCapture()`  [INFERRED]
  docs/cabinet/legal-texts.md → site/src/components/sections/LeadCapture.tsx
- `Статус` --references--> `TallText()`  [INFERRED]
  docs/PLATFORM.md → crm/admin/builder/Editor.tsx
- `10. Пакеты, периоды и кредиты` --references--> `active()`  [INFERRED]
  docs/cabinet/data-api.md → crm/admin/pages/BookingPage.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Booking Pipeline (schedule → service → notify → api)** — crm_server_booking_schedule, crm_server_booking_service, crm_server_booking_notify, docs_platform_api_booking, api_booking_admin [EXTRACTED 0.80]
- **Рабочий инструментарий проекта (граф, аудит, деплой, БД, LLM)** — docs_tooling_graphify, docs_tooling_design_is, docs_tooling_vercel_cli, docs_tooling_supabase, docs_tooling_node_toolchain, docs_tooling_gemini_api [EXTRACTED 0.80]
- **Agent Task Pipeline (api/agent → engine → tools → llm → usage)** — docs_platform_api_agent, docs_platform_crm_server_agent_engine, crm_server_agent_tools, docs_platform_crm_server_agent_llm, docs_platform_llm_usage [EXTRACTED 0.85]
- **CRM booking page bootstrap (entry script + preloaded brand fonts)** — crm_book_index, crm_book_index_main_tsx, crm_book_index_inter_cyrillic_woff2, crm_book_index_unbounded_cyrillic_woff2 [EXTRACTED 0.85]
- **Funnel Execution Pipeline (graph → runs → pg_cron jobs → api/jobs)** — crm_server_funnels_engine, docs_platform_pg_cron_jobs, docs_platform_api_jobs, docs_platform_consent_gate [EXTRACTED 0.85]
- **Надёжная отправка медиа в воронках (YouTube, кружки, повторы через /api/jobs)** — docs_platform_youtube_video_block, docs_platform_telegram_rate_limit, docs_platform_yt_html, docs_platform_video_note, docs_platform_jobs_ts [EXTRACTED 0.85]
- **Фильтр заявок/клиентов и интересы заявки** — docs_platform_filter_bar, docs_platform_filter_ts, docs_platform_filter_presets_sql, docs_platform_interests_ts, docs_platform_lead_interests_sql, docs_platform_lead_admin_api [EXTRACTED 0.85]
- **Website Lead Capture to Telegram Flow** — site_src_components_sections_leadcapture, readme__ref__api_lead, readme_telegram_bot_api, readme_lead_flow [EXTRACTED 0.90]
- **Telegram Mini App video playback flow** — site_public_yt, site_public_yt_player_script, site_public_yt_telegram_web_app, site_public_yt_youtube_nocookie_embed [EXTRACTED 0.90]
- **Источники правды по токенам (сайт, админка, /book)** — docs_visual_guide_design_tokens, docs_visual_guide__ref__site_src_index, docs_visual_guide__ref__crm_admin_admin, docs_visual_guide__ref__crm_book_book, docs_visual_guide__ref__crm_book_fonts [EXTRACTED 0.95]
- **ST96 Platform Subsystems** — handoff_st96_platform, handoff_telegram_bot, handoff_supabase, handoff_funnels, handoff_broadcasts, handoff_agent, handoff_booking, handoff_analytics [EXTRACTED 0.95]
- **AI services video poster set (EN/RU)** — site_public_video_ai_services_ai_agents_en, site_public_video_ai_services_ai_agents_ru, site_public_video_ai_services_ai_assistants_en, site_public_video_ai_services_ai_assistants_ru, site_public_video_ai_services_ai_servers_en, site_public_video_ai_services_ai_servers_ru, site_public_video_ai_services_ai_shops_en, site_public_video_ai_services_ai_shops_ru [INFERRED 0.75]
- **English AI-services video thumbnail set** — site_public_video_ai_services_ai_websites_en_thumbnail, site_public_video_ai_services_automation_en_thumbnail, site_public_video_ai_services_custom_solutions_en_thumbnail, site_public_video_ai_services_dashboards_en_thumbnail, site_public_video_ai_services_plugins_en_thumbnail, site_public_video_ai_services_saas_en_thumbnail, site_public_video_ai_services_telegram_mini_app_en_thumbnail, site_public_video_ai_services_web_apps_en_thumbnail [INFERRED 0.85]
- **Russian AI-services video thumbnail set** — site_public_video_ai_services_ai_websites_ru_thumbnail, site_public_video_ai_services_automation_ru_thumbnail, site_public_video_ai_services_custom_solutions_ru_thumbnail, site_public_video_ai_services_dashboards_ru_thumbnail, site_public_video_ai_services_plugins_ru_thumbnail, site_public_video_ai_services_saas_ru_thumbnail, site_public_video_ai_services_telegram_mini_app_ru_thumbnail, site_public_video_ai_services_web_apps_ru_thumbnail [INFERRED 0.85]
- **Семейство связанных проектов ST96 на Vercel** — docs_audit_2026_10_31_st96_site, docs_audit_2026_10_31_retouch_studio, docs_audit_2026_10_31_st96_booth_guide, docs_audit_2026_10_31_st96_stage_videos [INFERRED 0.85]
- **Доставка шрифтов Unbounded/Inter (Google Fonts vs самохостинг)** — site_index, site_index_google_fonts, site_public_fonts, docs_visual_guide_typography, docs_visual_guide__ref__crm_book_fonts [INFERRED 0.85]
- **Переключение тёмной/светлой темы без вспышки** — site_index, docs_visual_guide__ref__site_src_index, docs_visual_guide_light_theme, docs_visual_guide_solid_accent_buttons [INFERRED 0.85]

## Communities (164 total, 53 thin omitted)

### Community 0 - "framer-motion"
Cohesion: 0.16
Nodes (16): Accent, Анимации (framer-motion, prefers-reduced-motion), framer-motion, lucide-react, ServiceHero(), Aurora(), HeroVideo(), Props (+8 more)

### Community 1 - "Repo"
Cohesion: 0.05
Nodes (10): AgentTask, Repo, ClientProjectRow, PackageInsert, PackagePeriodRow, PackageRow, PeriodInsert, ProjectInsert (+2 more)

### Community 2 - "0024_cabinet.sql"
Cohesion: 0.14
Nodes (22): billing_documents_client_idx, billing_documents_order_idx, billing_documents_order_kind_uidx, cart_items_package_uidx, cart_items_topup_uidx, cart_items_updated, client_accounts_client_uidx, client_accounts_email_idx (+14 more)

### Community 3 - "BroadcastPage.tsx"
Cohesion: 0.08
Nodes (49): deleteClient(), ClientsPage(), DEFAULTS, flatOf(), KNOWN, Row, uniq(), words() (+41 more)

### Community 4 - "bot.ts"
Cohesion: 0.07
Nodes (24): config, config, handler(), json(), beginStart(), createBot(), ensureClient(), From (+16 more)

### Community 5 - "filter.ts"
Cohesion: 0.07
Nodes (49): clients_phone_key, clients_updated, clients_username_key, funnel_runs_client_idx, funnel_runs_wake_idx, funnels_updated, jobs_due_idx, lead_notes_client_idx (+41 more)

### Community 6 - "json"
Cohesion: 0.08
Nodes (33): config, config, config, config, config, config, config, config (+25 more)

### Community 7 - "ST96 — визуальный гид (design system)"
Cohesion: 0.05
Nodes (44): Бренд ST96 (brand/), crm/admin (эталонные внутренние экраны), 1. Источник правды, 2. Админка: палитра (светлая, единственная), 3. `/book`: палитра (тёмная, как сайт), 4. Типографика и размеры, 5. Форма и ритм админки, 6. Паттерны CRM (+36 more)

### Community 8 - "Icon"
Cohesion: 0.09
Nodes (39): AdminApp(), readMin(), Shell(), useNewVersion(), AuthCtx, AuthGate(), Ctx, Login() (+31 more)

### Community 9 - "Out"
Cohesion: 0.14
Nodes (27): Content, ensureTopic(), notifyTopic(), sendContent(), TopicMessage, topicTitle(), is429(), Markup (+19 more)

### Community 10 - "Repo"
Cohesion: 0.11
Nodes (37): fmtDate(), INVOICE_KINDS, INVOICE_STATUSES, JOB_STATUSES, limitLabel(), money(), num(), PERIOD_STATUSES (+29 more)

### Community 11 - "ScheduleTab"
Cohesion: 0.17
Nodes (29): clsx, Advantages(), AdvantagesData, AiImplementation(), CatalogButton, CatalogItem, CatalogSection(), copy (+21 more)

### Community 12 - "emailTemplates.ts"
Cohesion: 0.07
Nodes (39): config, draftFor(), Override, config, handler(), NodeReq, NodeRes, OutboxRow (+31 more)

### Community 13 - "funnels/engine.ts"
Cohesion: 0.08
Nodes (32): emptyStats(), ExportMsg, flattenText(), IMPORT_TAG, ImportPlan, importSlice(), ImportStats, MAX_EXPORT_BYTES (+24 more)

### Community 14 - "ModelPicker.tsx"
Cohesion: 0.14
Nodes (24): config, Check, config, handler(), fail(), MODEL_SETTING, resolveLlm(), LlmError (+16 more)

### Community 15 - "funnels/engine.ts"
Cohesion: 0.13
Nodes (31): serviceByLabel(), advance(), Btn, CondCtx, DOW, evalRule(), FORMAT_BY_LABEL, formatKeyOf() (+23 more)

### Community 16 - "AnalyticsPage.tsx"
Cohesion: 0.09
Nodes (30): homeEn, servicesEn, ServiceText, accents, Advantage, AiBlock, AiBlockPoint, ModelId (+22 more)

### Community 17 - "SupportPage.tsx"
Cohesion: 0.14
Nodes (19): config, config, handler(), DEFAULT_BASE_URL, DEFAULT_MODELS, Llm, parseJson(), UsageRow (+11 more)

### Community 18 - "worker.ts"
Cohesion: 0.12
Nodes (26): isConfirmation(), isRejection(), CREATOR_ANSWER, isCreatorQuestion(), attachmentFileName(), attachmentsSummary(), effectiveRequestText(), materialAskText() (+18 more)

### Community 19 - "0016_support.sql"
Cohesion: 0.19
Nodes (20): agent_audit_client_idx, agent_audit_project_idx, agent_scenarios_project_idx, agent_scenarios_updated, client_projects_client_idx, client_projects_updated, crm.agent_audit_log, crm.agent_scenarios (+12 more)

### Community 20 - "3. Сценарии"
Cohesion: 0.10
Nodes (36): config, config, config, handler(), config, runTick(), exportJson(), input (+28 more)

### Community 21 - "realFunnel.test.ts"
Cohesion: 0.11
Nodes (14): BroadcastRow, BroadcastStatus, canReceive(), FOOTER, inAudience(), isRateLimit(), MEDIA_CAPTION_LIMIT, Segment (+6 more)

### Community 22 - "i18n.ts"
Cohesion: 0.12
Nodes (28): 18. EN-версия кабинета, CONTACTS, Footer(), Header(), AiServices(), copy, ProducingGallery(), AgentSceneCard() (+20 more)

### Community 23 - "2. Экраны"
Cohesion: 0.17
Nodes (12): 2.10 `/cabinet/documents` — «Документы», 2.11 `/cabinet/profile` — «Профиль», 2.1 `/support` — публичная страница «Поддержка» (изменения), 2.2 `/auth` — вход и регистрация (страница), 2.3 `/cabinet/onboarding` — анкета и привязка Telegram (опционально), 2.4 `/cabinet` — дашборд, 2.5 `/cabinet/tasks` — «Мои задачи», 2.6 `/cabinet/projects` — «Мои проекты» (+4 more)

### Community 24 - "tools.ts"
Cohesion: 0.11
Nodes (21): blank(), CatalogButton, CatalogPage(), CatalogRow, Draft, Editor(), pageLabel(), PAGES (+13 more)

### Community 25 - "attribution.ts"
Cohesion: 0.27
Nodes (17): OPERATOR, POLICY_DATE_LABEL, POLICY_DATE_LABEL_EN, 3. Новый документ: оферта / условия покупки, Reveal(), render(), SeoOptions, setAlternate() (+9 more)

### Community 26 - "BroadcastPage.tsx"
Cohesion: 0.10
Nodes (32): callApi(), BroadcastPage(), Draft, fromRow(), SAMPLE, toLocalInput(), STATUS_CHIP, blank() (+24 more)

### Community 27 - "booking.test.ts"
Cohesion: 0.08
Nodes (50): active(), BookingPage(), CHIP, hhmm(), LinkTab(), Requests(), ScheduleTab(), SVC_COLORS (+42 more)

### Community 28 - "engine.test.ts"
Cohesion: 0.10
Nodes (21): Funnel, Stat, FUNNEL_STATUS, Call, Incoming, norm(), pickFunnel(), ActionItem (+13 more)

### Community 29 - "AgentScene.tsx"
Cohesion: 0.12
Nodes (19): api(), ApiError, Cabinet(), CabinetApiError, CartItem, CartView, DocItem, fmtCredits() (+11 more)

### Community 30 - "manual.ts"
Cohesion: 0.10
Nodes (16): BookPage(), Cfg, Lang, qs, Slot, T, BOOKING_GOALS, POLICY_PATH (+8 more)

### Community 31 - "0024_cabinet.sql"
Cohesion: 0.09
Nodes (29): devDependencies, oxlint@^1.81.0, tailwindcss@^4.3.3, @tailwindcss/vite@^4.3.3, tsx@^4.23.15, @types/node@^24.13.3, @types/nodemailer@^8.0.2, @types/pg@^8.23.1 (+21 more)

### Community 32 - "repo.ts"
Cohesion: 0.09
Nodes (17): AgentStats, BookingInsert, HUMAN_PAUSE_MS, AudienceClient, JobRow, ClientRow, LeadInsert, MessageInsert (+9 more)

### Community 33 - "crm/api/cabinet.ts"
Cohesion: 0.11
Nodes (23): AccountRow, AuthTokenRow, AuthUser, CartRow, CartView, clientHasAccount(), ClientRow, config (+15 more)

### Community 34 - "Личный кабинет клиента ST96 — экраны, сценарии, состояния"
Cohesion: 0.18
Nodes (11): 1.1 Шапка сайта, 1.2 Каркас кабинета, 1.3 Защита маршрутов, 1. Каркас и навигация, 4. Уведомления, 5. Админ-сторона (влияет на клиента), 6. Крайние случаи, 7. Матрица требований 1–8 → экраны/сценарии (+3 more)

### Community 35 - "leads/ingest.ts"
Cohesion: 0.20
Nodes (16): activatePeriod(), confirmInvoice(), monthRange(), spendCorrections(), spendCredits(), spendFeatures(), startPeriod(), creditCost() (+8 more)

### Community 36 - "bot.test.ts"
Cohesion: 0.14
Nodes (16): SITE_START_LOCK_MS, IN_HOURS, priv, staff, START_ENT, user, b64url(), enc (+8 more)

### Community 37 - "booking.test.ts"
Cohesion: 0.13
Nodes (25): config, config, handler(), input, NOW, S, S30, buildIcs() (+17 more)

### Community 38 - "parse.ts"
Cohesion: 0.07
Nodes (40): config, config, config, handler(), json(), Attribution, clip(), config (+32 more)

### Community 39 - "manual.ts"
Cohesion: 0.16
Nodes (14): clientFor(), cleanInterests(), InterestKey, asParsed(), clean(), cleanFields(), createManualLead(), Key (+6 more)

### Community 40 - "Reveal"
Cohesion: 0.14
Nodes (20): POLICY_VERSION, api/lead.ts (Vercel function), site/src/components/layout/Footer.tsx (CONTACTS), AIDA Page Methodology, Website Lead-to-Telegram Flow, Telegram Bot API, LeadCapture(), Props (+12 more)

### Community 41 - "react"
Cohesion: 0.14
Nodes (20): ST96 Admin HTML Entry, react-dom@^19.2.8, react, react-dom, react-router-dom, App(), Layout(), CookieBanner() (+12 more)

### Community 42 - "0015_crm_schema.sql"
Cohesion: 0.15
Nodes (6): crm.analytics_llm(), crm.analytics_templates(), crm.claim_broadcast_recipients(), crm.claim_jobs(), crm.clients_by_note_words(), crm.is_admin()

### Community 43 - "support/types.ts"
Cohesion: 0.09
Nodes (25): systemd-юнит (образец), Worker поддержки (Фаза 3), Запуск, Изоляция, Индекс workspace-папок для админки, CREDIT_PRICE_LABELS, CREDIT_PRICES_KEY, CreditPrices (+17 more)

### Community 44 - "SolutionScene.tsx"
Cohesion: 0.15
Nodes (17): ACCENT_POS, COPY, EASE_OUT, EASE_SNAP, enter(), exit(), MOTIF_ROTATE, MOTIF_SCALE (+9 more)

### Community 45 - "CLAUDE.md"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 46 - "ClientPage.tsx"
Cohesion: 0.14
Nodes (23): esc(), Highlight(), blank, Form, fromLead(), LeadEditor(), Saved, DEFAULTS (+15 more)

### Community 47 - "Аудит ST96 и связанных проектов — 2026-10-31"
Cohesion: 0.14
Nodes (13): graphify, Platform handoff, Per-Section Short Sessions, Короткие сессии по разделам (экономия лимитов), Раскладка папок, graphify-out/graph.json, graphify-out/GRAPH_REPORT.md, graphify-out/sections/index.md (+5 more)

### Community 48 - "vite.config.ts"
Cohesion: 0.11
Nodes (27): bookingUrl(), fill(), AgentInput, AuditEntry, buildPrompt(), Classification, Classify, decide() (+19 more)

### Community 49 - "build.mjs"
Cohesion: 0.11
Nodes (18): toVoiceFile(), dependencies, @breezystack/lamejs@^1.2.7, clsx@^2.1.1, framer-motion@^13.4.0, grammy@^1.46.0, libphonenumber-js@^1.13.15, lucide-react@^1.47.0 (+10 more)

### Community 50 - "Site Services Catalog"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, moduleResolution, noEmit (+9 more)

### Community 51 - "VideoNoteField.tsx"
Cohesion: 0.43
Nodes (7): camVideo(), fmt(), mp4Mime(), recordSquare(), trace(), Trim, VideoNoteField()

### Community 52 - "Передача проекта ST96 в новую сессию"
Cohesion: 0.24
Nodes (10): Стек и адреса, Как запустить и проверить, Не в репозитории (специально), Передача проекта ST96 в новую сессию, Правила владельца, Секреты (только в Vercel, в код и чат не попадают), Что готово и выложено (всё проверено на проде), Что дальше (по приоритету, по согласованию с владельцем) (+2 more)

### Community 53 - "Icon"
Cohesion: 0.12
Nodes (16): 10. Что меняется на сайте и в админке, 11. Данные и API (кратко), 12. Безопасность и приватность, 13. Состояния и ошибки (обязательные), 14. Фазы и критерии приёмки, 15. Ответы владельца и что осталось уточнить, 16. Прототип, 1. Задача (+8 more)

### Community 54 - "react"
Cohesion: 0.16
Nodes (15): Lang, anonKey, supabase, url, Auth(), GoogleIcon(), mapAuthError(), passwordScore() (+7 more)

### Community 55 - "Карта проекта и правила размещения файлов"
Cohesion: 0.22
Nodes (10): tracedRepo(), ST96 «нейросотрудник»: состояние проекта, Дальше (в порядке приоритета), Как это работает, Проверки, Секреты и доступы, Структура кода, Хвосты (+2 more)

### Community 56 - "processJob"
Cohesion: 0.42
Nodes (6): isProjectsQuestion(), norm(), ORDINALS, pickProject(), projectLabel(), projectsListText()

### Community 57 - "SolutionScene.tsx"
Cohesion: 0.27
Nodes (10): HERE, run(), STT_SCRIPT, synthesizeVoice(), synthesizeVoicePiper(), synthesizeVoiceYandex(), toSpeechText(), transcribeAudio() (+2 more)

### Community 58 - "Design Audit Verdict"
Cohesion: 0.12
Nodes (16): 11. Документы: счёт, акт, чек, 12. Уведомления, 13. Безопасность, 15. Фазы и приёмка, 16. Автоматические PDF: реализация, 17. Email через mail.ru: реализация, 19. Автопродление: реализация, 1. Контекст и границы (+8 more)

### Community 59 - "service.ts"
Cohesion: 0.08
Nodes (42): config, config, handler(), addDays(), BOOK_ORIGIN, FORMAT_KEYS, Schedule, SERVICE_KEYS (+34 more)

### Community 60 - "design-is-2026-10-14/00-scope.md"
Cohesion: 0.17
Nodes (14): AgentScene(), COPY, Dst, DST_ICON, DST_ORDER, flight(), Live, Node() (+6 more)

### Community 61 - "design-is-2026-10-14/02-scorecard.md"
Cohesion: 0.21
Nodes (10): config, config, handler(), localizeTitle(), NodeReq, NodeRes, PKG_EN, send() (+2 more)

### Community 62 - "design-is-2026-10-20/00-scope.md"
Cohesion: 0.21
Nodes (14): Аудит ST96 и связанных проектов — 2026-10-31, CLAUDE.md проекта, Секреты в .env внутри деплоя retouch-studio, Загрузка шрифтов главной: Google Fonts vs локальные woff2, Сквозной прогон воронки на тестовом клиенте, Проект Vercel retouch-studio, site/index.html (главная st96.by), site/public/fonts (локальные woff2) (+6 more)

### Community 63 - "3. Сценарии"
Cohesion: 0.15
Nodes (13): 3.10 Отмена/просрочка заявки, 3.11 Автопродление, 3.12 EN-версия, 3.13 Email-уведомления, 3.2 Возврат клиента, 3.3 Докупка кредитов, 3.4 Нет пакета, 3.5 Юридическое лицо (счёт → оплата → акт) (+5 more)

### Community 65 - "Editor.tsx"
Cohesion: 0.09
Nodes (39): Builder(), Inner(), isMobile(), Props, Snap, ACT_TYPES, autoLayout(), COND_TYPES (+31 more)

### Community 66 - "AnalyticsPage.tsx"
Cohesion: 0.14
Nodes (24): AnalyticsPage(), fromDay(), LlmRow, nf, num(), Period, PERIODS, toDay() (+16 more)

### Community 67 - "crm.orders"
Cohesion: 0.17
Nodes (11): crm.packages, packages_updated, crm.create_renewal_orders(), crm.order_items, crm.orders, order_items_order_idx, orders_client_idx, orders_one_open_project_idx (+3 more)

### Community 68 - "ST96 Platform Components"
Cohesion: 0.15
Nodes (14): CATALOG, detectServiceInText(), OFFER_STOP, offerByWords(), SERVICE_SLUGS, SiteOffer, SiteService, STOP_WORDS (+6 more)

### Community 69 - "Design Handoff Prompt"
Cohesion: 0.14
Nodes (14): 1. Как устроено сейчас и куда идём, 2. Карта таблиц (все — данные CRM, схема `crm`), 3. Правила (не нарушать), 4. Переменные окружения базы, 5. Миграции, 6. Как применять миграцию схемы (шаги `0015`; для `0022`/`0023` хватает шага 2), База данных ST96, Воронки и очередь (+6 more)

### Community 70 - "Funnel Execution & Meetings"
Cohesion: 0.17
Nodes (13): broadcasts.test.ts — тесты сегмента interests в рассылках, cleanInterests — отбрасывает чужие ключи и повторы, crm/admin/pages/FilterBar.tsx — строка поиска, чипы условий, окно фильтра, Фильтр в «Заявках» и «Клиентах» (окно в духе Битрикс24, сохранённые наборы), 0013_filter_presets.sql — таблица filter_presets (page, name, conds jsonb), filter.test.ts — тесты фильтра заявок/клиентов, crm/server/leads/filter.ts — построение списка полей и типов фильтра, crm/server/leads/interests.ts — ключи и подписи интересов (+5 more)

### Community 71 - "Project Docs and Booking"
Cohesion: 0.15
Nodes (13): 10. Риски, 11. Что не входит в первую версию, 1. Цель и границы, 2. Принятые решения, 3. Архитектура, 4.1 Изменения существующих таблиц, 4.2 Новые таблицы, 4.3 Нумерация (+5 more)

### Community 72 - "Lint Configuration Rules"
Cohesion: 0.18
Nodes (7): fit(), font, glyphs(), opentype, report, require, variants

### Community 73 - "Build and Dev Scripts"
Cohesion: 0.27
Nodes (10): public.templates, public.touch_templates(), templates_touch, llm_usage_at, public.analytics_llm(), public.analytics_templates(), public.llm_usage, public.template_events (+2 more)

### Community 74 - "pdf.ts"
Cohesion: 0.17
Nodes (10): INTER_TTF_GZ_B64, ACID, DIM, INK, PdfInput, S, pdf-lib@^1.17.1, @pdf-lib/fontkit@^1.1.1 (+2 more)

### Community 75 - "Design Handoff Prompt"
Cohesion: 0.12
Nodes (13): site/src/index.css, Site Stack (Vite + React 19 + TypeScript + Tailwind v4 + Framer Motion + React Router), distDir, escapeHtml(), escapeRegExp(), Lang, localized(), patchHead() (+5 more)

### Community 76 - "Nodes.tsx"
Cohesion: 0.18
Nodes (23): actText(), condText(), D, P, DeletableEdge(), edgeTypes, ActionNode(), AiNode() (+15 more)

### Community 77 - "llm.ts"
Cohesion: 0.29
Nodes (4): Кабинет: статус реализации, Как включить, Осталось, Сделано

### Community 78 - "crm.clients"
Cohesion: 0.24
Nodes (7): client_link_tokens_user_idx, crm.client_link_tokens, crm.expire_cabinet_orders(), clients_lower_email_uidx, client_auth_tokens_created_idx, client_auth_tokens_tg_idx, crm.client_auth_tokens

### Community 79 - "handler"
Cohesion: 0.21
Nodes (13): adminDb(), assertProject(), cartView(), clientHasProjects(), getUser(), handler(), json(), randomToken() (+5 more)

### Community 80 - "realFunnel.test.ts"
Cohesion: 0.11
Nodes (16): setup(), blankGraph, demoGraph, Env, groupParts(), setup(), fakeTelegram(), graph (+8 more)

### Community 81 - "Code Graph Tooling"
Cohesion: 0.20
Nodes (10): api/client-log.ts — журнал шагов загрузки кружка с телефона (только админы, до 4 КБ), crm/admin/builder/Editor.tsx — редактор блоков (TallText, MediaField), Медиа в блоках воронки: фото/видео/аудио/файл одним сообщением с подписью, crm/server/media.ts — работа с загруженными медиафайлами, mp4Info — чтение размера и длительности из заголовков MP4, Telegram 429 «retry after 8» при построении предпросмотра ссылки, Кружок Telegram (video note): запись, обрезка, лимит 12 МБ, ui/VideoNoteField.tsx — запись/выбор кружка, смена камеры, окно выбора куска (+2 more)

### Community 82 - "Service Video Thumbnails"
Cohesion: 0.25
Nodes (7): Copy & honesty, Evidence, Known gaps, Print production («states»), Structural, Visual, Weight & resource

### Community 83 - "Video Player Page"
Cohesion: 0.22
Nodes (11): bootstrap(), findClientByEmail(), loadAccount(), loadClient(), loadProfile(), toProfile(), visibleEmail(), 14. Тесты (+3 more)

### Community 84 - "crm/api/geo.ts"
Cohesion: 0.25
Nodes (8): Gemini Agent (tasks, plan approval, translation), Token and Cost Analytics, Meeting Booking /book, Broadcasts and Templates, Funnel Engine and Visual Builder, ST96 Platform (bot, CRM, booking, funnels), Supabase Data Layer (leads, clients, migrations 0001–0011), Telegram Bot @st96_leads_bot

### Community 85 - "crm/api/catalog.ts"
Cohesion: 0.28
Nodes (7): config, CatalogButton, CatalogItem, config, handler(), json(), normalize()

### Community 86 - "0013_filter_presets.sql"
Cohesion: 0.29
Nodes (7): 5.1 Первая покупка (гость → клиент), 5.2 Возврат клиента, 5.3 Докупка кредитов, 5.4 Юридическое лицо, 5.5 Физическое лицо, 5.6 Задачи из Telegram, 5. Ключевые сценарии

### Community 87 - "tsx / node --test — 117 серверных тестов"
Cohesion: 0.29
Nodes (7): api/agent.ts (create/revise/approve/confirm/reject), api/jobs.ts (delayed steps), crm/server/agent/engine.ts (plan → approve → execute), crm/server/agent/llm.ts (Gemini via OpenAI-compatible API), crm/server/agent/models.ts (Gemini catalog), LLM Usage Accounting (llm_usage), pg_cron Delayed Job Queue

### Community 88 - "Риск: .env с живыми ключами в исходниках деплоя retouch-studio"
Cohesion: 0.29
Nodes (7): callback_data кнопок fb:<запуск>:<кнопка>:<блок>, Запуск воронки (running/failed, tg_user_id, шаги после паузы), api/jobs.ts — потоковый ответ сразу и результат в конце, crm/server/agent/llm.test.ts — тесты клиента модели, crm/server/agent/llm.ts — клиент модели с общим сроком deadlineMs 21 с, Подтверждение встречи клиенту (.ics-файл с двумя напоминаниями), crm/server/funnels/realFunnel.test.ts — тест на живой схеме воронки

### Community 89 - "tsconfig.json"
Cohesion: 0.29
Nodes (7): 8. Фазы и критерии приёмки, Фаза 0 — Данные и инфраструктура (core), Фаза 1 — Заявка и карточка (leads), Фаза 2 — Админка «Поддержка» (admin), Фаза 3 — Worker + агент (support, сервер), Фаза 4 — Бот и гейт человека (bot), Фаза 5 — Оплата и периоды (support + core)

### Community 90 - "vercel.json"
Cohesion: 0.29
Nodes (7): scripts, build, dev, lint, prerender, preview, test:server

### Community 91 - "План: редизайн визуального слоя админки ST96 в брендовом стиле сайта"
Cohesion: 0.11
Nodes (18): TemplatePicker(), SendTemplate(), Evidence, Бренд (сверка админки с сайтом), Вес, Визуал, Структура, Тексты (+10 more)

### Community 92 - "App Settings Schema"
Cohesion: 0.33
Nodes (6): 1. Что уже есть, 2. Правки политики (RU и EN), 4. Где разместить ссылки и согласия, 5. Что НЕ делаем сейчас, 6. Проверка, Юридические документы кабинета: что доработать на сайте

### Community 93 - "Telegram Links Schema"
Cohesion: 0.33
Nodes (6): Публичная запись /book (лимит 3 заявки в час по телефону/нику), PLATFORM.md — документация платформы (CRM, воронки, фильтры), DESIGN-IS-2026-10-20/05-redesign-plan.md — план редизайна админки (фазы 3–4), .claude/CLAUDE.md — правила проекта, TOOLING.md — инструменты и скиллы проекта, package.json — зависимости и скрипты сборки/тестов

### Community 94 - "Admin SPA (/admin)"
Cohesion: 0.33
Nodes (6): 5.1 Подключение проекта, 5.2 Обращение клиента, 5.3 Оплата, 5.4 Человек в диалоге, 5.5 Смена пакета в середине периода, 5. Бизнес-процессы

### Community 95 - "Claude Code Hooks"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 96 - "ST96 — сайт креативной студии"
Cohesion: 0.33
Nodes (6): ST96 — сайт креативной студии, Запуск, Заявки с сайта в Telegram, Сборка, Стек, Структура

### Community 98 - "AI Assistants Video Poster"
Cohesion: 0.40
Nodes (5): CRM booking page (crm/book/index.html), /favicon.svg, /fonts/inter-cyrillic.woff2, /crm/book/main.tsx (entry module), /fonts/unbounded-cyrillic.woff2

### Community 100 - "AI Shops Video Poster"
Cohesion: 0.70
Nodes (4): catalog_items_page_idx, catalog_items_slug_uidx, catalog_items_updated, crm.catalog_items

### Community 101 - "Custom Solutions Video Thumbnail"
Cohesion: 0.40
Nodes (4): Верхний уровень, Карта проекта и правила размещения файлов, Правила, Сборка и адреса

### Community 102 - "0030_email_templates.sql"
Cohesion: 0.83
Nodes (3): crm.email_templates, crm.touch_email_templates(), email_templates_touch

### Community 104 - "SaaS Video Thumbnail"
Cohesion: 0.83
Nodes (3): agent_tasks_status, agent_tasks_touch, public.agent_tasks

### Community 105 - "crm/api/packages.ts"
Cohesion: 0.33
Nodes (5): config, config, handler(), json(), PublicPackage

### Community 106 - "Video Thumbnail Service"
Cohesion: 0.50
Nodes (4): api/agent.ts — эндпоинт агента на LLM, Google/Gemini API — LLM агента, переводы, ретушь фото, retouch-studio/src/api/_lib/gemini.ts — клиент Gemini для ретуши, api/translate.ts — эндпоинт переводов

### Community 107 - "Funnels Runtime Migration"
Cohesion: 0.50
Nodes (4): DESIGN-IS — методика дизайн-аудита (scope → evidence → scorecard → verdict → handoff-prompt → план), DESIGN-IS-2026-10-14/ — первый дизайн-аудит админки, DESIGN-IS-2026-10-20/ — второй дизайн-аудит и план редизайна, Playwright MCP — живая проверка интерфейса в браузере

### Community 108 - "crm/server/agent/engine.ts (plan → approve → execute)"
Cohesion: 0.50
Nodes (4): graphify-out/ — артефакты графа кода, scripts/graph-sections.py — вспомогательный скрипт графа, graphify (скилл + CLI) — граф кода, query/path/explain вместо чтения файлов, .claude/skills/graphify/SKILL.md — описание скилла graphify

### Community 109 - "Site Services Migration"
Cohesion: 0.67
Nodes (4): Video thumbnail: AI Websites service (English), Video thumbnail: AI Websites service (Russian), Video thumbnail: Automation service (English), Video thumbnail: Automation service (Russian)

### Community 110 - "crm/api/cabinet.ts"
Cohesion: 0.83
Nodes (4): ST96 — видео (YouTube player page), Inline player script (IIFE), telegram-web-app.js (Telegram Web App SDK), YouTube nocookie embed iframe

### Community 113 - "Hero Video Compression"
Cohesion: 0.67
Nodes (3): crm/server/**/*.test.ts — серверные тесты (booking, agent, funnels, leads), Node 24 / npm / Vite / TypeScript — сборка сайта и админки, tsc -b, tsx / node --test — 117 серверных тестов

### Community 114 - "Hyperframes Video Scenes"
Cohesion: 0.67
Nodes (3): Риск: .env с живыми ключами в исходниках деплоя retouch-studio, retouch-studio .env в исходниках деплоя (GEMINI_API_KEY, ADMIN_PASSWORD, AUTH_SECRET, ACCESS_CODE, BLOB_READ_WRITE_TOKEN), Vercel CLI 65.8.0 — деплой, проекты, переменные окружения

### Community 156 - "ST96 Platform"
Cohesion: 0.50
Nodes (4): ChatPlace, crm/server/repo.ts (Repo interface, Supabase, tracedRepo), crm/supabase/migrations/0001..0011, ST96 Platform

### Community 158 - "Вход и регистрация в кабинете — страница /auth"
Cohesion: 0.33
Nodes (6): Вход и регистрация в кабинете — страница /auth, Настройки Supabase (нужны один раз, делает владелец), Привязка Telegram из кабинета (необязательно, незаметно), Проверка после деплоя, Сервер, Что есть

## Ambiguous Edges - Review These
- `crm/server/bot/dialog.ts (topics, relay, templates menu)` → `crm/server/agent/engine.ts (plan → approve → execute)`  [AMBIGUOUS]
  docs/PLATFORM.md · relation: conceptually_related_to

## Knowledge Gaps
- **112 isolated node(s):** `Playwright MCP — живая проверка интерфейса в браузере`, `Node 24 / npm / Vite / TypeScript — сборка сайта и админки, tsc -b`, `Vercel CLI 65.8.0 — деплой, проекты, переменные окружения`, `Хуки graphify в Claude Code (PreToolUse: сначала граф, потом grep/read)`, `Supabase SQL-редактор — миграции 0001–0011, данные, RLS` (+107 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 851 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **53 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `framer-motion`, `BroadcastPage.tsx`, `Icon`, `Repo`, `ScheduleTab`, `emailTemplates.ts`, `ModelPicker.tsx`, `AnalyticsPage.tsx`, `i18n.ts`, `tools.ts`, `attribution.ts`, `BroadcastPage.tsx`, `booking.test.ts`, `engine.test.ts`, `AgentScene.tsx`, `manual.ts`, `0024_cabinet.sql`, `Reveal`, `SolutionScene.tsx`, `ClientPage.tsx`, `build.mjs`, `VideoNoteField.tsx`, `react`, `design-is-2026-10-14/00-scope.md`, `Editor.tsx`, `AnalyticsPage.tsx`, `Nodes.tsx`?**
  _High betweenness centrality (0.126) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `createBot()` (e.g. with `.claimUpdate()` and `.confirmTelegramAuth()`) actually correct?**
  _`createBot()` has 14 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Playwright MCP — живая проверка интерфейса в браузере`, `Node 24 / npm / Vite / TypeScript — сборка сайта и админки, tsc -b`, `Vercel CLI 65.8.0 — деплой, проекты, переменные окружения` to the rest of the system?**
  _112 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Repo` be split into smaller, more focused modules?**
  _Cohesion score 0.05297532656023222 - nodes in this community are weakly interconnected._
- **Why does `@supabase/supabase-js` connect `json` to `repo.ts`, `crm/api/cabinet.ts`, `Icon`, `crm/api/packages.ts`, `emailTemplates.ts`, `build.mjs`, `AgentScene.tsx`, `crm/api/catalog.ts`, `react`, `BroadcastPage.tsx`, `design-is-2026-10-14/02-scorecard.md`, `0024_cabinet.sql`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `0024_cabinet.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.14492753623188406 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `crm/server/bot/dialog.ts (topics, relay, templates menu)` and `crm/server/agent/engine.ts (plan → approve → execute)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._