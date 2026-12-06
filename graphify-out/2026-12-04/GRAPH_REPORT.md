# Graph Report - merged  (2026-12-01)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2650 nodes · 6485 edges · 175 communities (115 shown, 60 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 195 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `824be438`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Editor.tsx
- BroadcastPage.tsx
- authSession.ts
- service.ts
- manual.ts
- filter.ts
- react
- Repo
- ST96 — визуальный гид (design system)
- ServicePage.tsx
- handlers/cabinet.ts
- Cabinet.tsx
- agent-core.rs
- schedule.ts
- LeadCapture.tsx
- handlers/telegram.ts
- AnalyticsPage.tsx
- ClientsPage.tsx
- SupportPage.tsx
- worker.ts
- dialog.ts
- handlers/sale-agent.ts
- deps.ts
- tools.ts
- bot.ts
- services.ts
- framer-motion
- booking.test.ts
- App.tsx
- dbSchema
- repo.ts
- CatalogPage.tsx
- funnels/engine.ts
- Support-agent/types.ts
- useLang
- BookingPage.tsx
- handlers/pay.ts
- notify.ts
- llm.ts
- bot.test.ts
- Reveal
- handlers/pay-callback.ts
- supabase.ts
- Личный кабинет клиента ST96 — данные, миграция, API
- memoryRepo.ts
- CLAUDE.md
- docText.ts
- Аудит ST96 и связанных проектов — 2026-10-31
- vite.config.ts
- build.mjs
- Site Services Catalog
- dependencies
- SolutionScene.tsx
- Support-agent/agent.ts
- compilerOptions
- booking/types.ts
- 0015_crm_schema.sql
- 3. Сценарии
- Design Audit Verdict
- Mascot.tsx
- engine.test.ts
- Аудит ST96 и связанных проектов — 2026-10-31
- design-is-2026-10-20/00-scope.md
- handlers/lead.ts
- Фильтр в «Заявках» и «Клиентах» (окно в духе Битрикс24, сохранённые наборы)
- crm.orders
- period.test.ts
- build.mjs
- ST96 Platform Components
- Design Handoff Prompt
- Funnel Execution & Meetings
- Project Docs and Booking
- Lint Configuration Rules
- Build and Dev Scripts
- Медиа в блоках воронки: фото/видео/аудио/файл одним сообщением с подписью
- ClientPage.tsx
- Evidence
- parse.ts
- PaymentPage.tsx
- ST96 Platform (bot, CRM, booking, funnels)
- leads/ingest.ts
- 5. Ключевые сценарии
- Service Video Thumbnails
- Video Player Page
- Передача проекта ST96 в новую сессию
- 0025_catalog.sql
- 0013_filter_presets.sql
- tsx / node --test — 117 серверных тестов
- Риск: .env с живыми ключами в исходниках деплоя retouch-studio
- 0030_email_templates.sql
- vercel.json
- smoke-deploy.sh
- App Settings Schema
- Telegram Links Schema
- 0007_settings.sql
- CRM booking page (crm/book/index.html)
- 0034_payment_settings.sql
- AI Assistants Video Poster
- Кабинет: статус реализации
- SaaS Video Thumbnail
- graphify (скилл + CLI) — граф кода, query/path/explain вместо чтения файлов
- Video Thumbnail Service
- Funnels Runtime Migration
- Site Services Migration
- Site Consent SQL
- Риск: .env с живыми ключами в исходниках деплоя retouch-studio
- Личный кабинет клиента ST96 — дизайн и ТЗ
- handlers/auth.ts
- SaleWidget
- design-is-2026-10-14/00-scope.md
- AI Hero Video Poster
- Production Hero Video Poster
- design-is-2026-10-20/02-scorecard.md
- design-is-2026-10-20/03-verdict.md
- handlers/cabinet-pdf.ts
- booking.test.ts
- planned/README.md
- Хуки graphify в Claude Code (PreToolUse: сначала граф, потом grep/read)
- Supabase SQL-редактор — миграции 0001–0011, данные, RLS
- AI agents service video poster (EN)
- AI assistants service video poster (EN)
- AI servers service video poster (EN)
- AI shops service video poster (EN)
- Video thumbnail: Custom Solutions service (English)
- Video thumbnail: Dashboards service (English)
- Video thumbnail: Plugins service (English)
- Video thumbnail: SaaS service (English)
- Video thumbnail: Telegram Mini App service (English)
- Video thumbnail: Web Apps service (English)
- pdf.ts
- server/catalog.ts
- 2. Карта таблиц (все — данные CRM, схема `crm`)
- Поддержка клиентов (ИИ-агент): ТЗ
- CLAUDE.md
- graph-sections.py
- material.ts
- bootstrap
- scripts
- ST96 «нейросотрудник»: состояние проекта
- HANDOFF.md
- music.ts
- handlers/geo.ts
- ffmpeg — видео для hero и сжатие роликов
- Плагин hyperframes@hyperframes — кадры/видео-сцены (сейчас выключен)
- team-orchestration — декомпозиция крупных работ на роли
- AI hero section video poster
- Production hero section video poster
- 0006_agent.sql
- crm.client_auth_tokens
- link.ts
- 0013_filter_presets.sql
- Запуск воронки (running/failed, tg_user_id, шаги после паузы)
- tsconfig.json
- api/admin-payments.ts
- 0011_tg_links.sql
- Google/Gemini API — LLM агента, переводы, ретушь фото
- st96-agent-core

## God Nodes (most connected - your core abstractions)
1. `Repo` - 122 edges
2. `react` - 71 edges
3. `Icon()` - 62 edges
4. `useLang()` - 40 edges
5. `createBot()` - 39 edges
6. `react-router-dom` - 35 edges
7. `supabaseRepo()` - 30 edges
8. `json()` - 30 edges
9. `localePath()` - 30 edges
10. `requireAdmin()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `Правила владельца` --references--> `main()`  [INFERRED]
  HANDOFF.md → scripts/graph-sections.py
- `4. Переменные окружения базы` --references--> `dbSchema()`  [INFERRED]
  docs/DATABASE.md → crm/server/env.ts
- `Как это работает` --references--> `parseLead()`  [INFERRED]
  docs/PLATFORM.md → crm/server/leads/parse.ts
- `4. Где разместить ссылки и согласия` --references--> `LeadCapture()`  [INFERRED]
  docs/cabinet/legal-texts.md → site/src/components/sections/LeadCapture.tsx
- `Структура кода` --references--> `Repo`  [INFERRED]
  docs/PLATFORM.md → crm/server/repo.ts

## Import Cycles
- None detected.

## Communities (175 total, 60 thin omitted)

### Community 0 - "Editor.tsx"
Cohesion: 0.05
Nodes (75): Inner(), isMobile(), Props, Snap, ACT_TYPES, actText(), autoLayout(), COND_TYPES (+67 more)

### Community 1 - "BroadcastPage.tsx"
Cohesion: 0.08
Nodes (42): BroadcastPage(), Draft, fromRow(), SAMPLE, toLocalInput(), STATUS_CHIP, SendTemplate(), blank() (+34 more)

### Community 2 - "authSession.ts"
Cohesion: 0.20
Nodes (16): b64url(), dec, decryptSession(), deriveKey(), enc, encryptSession(), parseCookies(), readSession() (+8 more)

### Community 3 - "service.ts"
Cohesion: 0.13
Nodes (30): addDays(), BOOK_ORIGIN, dayInfo(), dayNum(), fromDayNum(), isDate(), minskNow(), Schedule (+22 more)

### Community 4 - "manual.ts"
Cohesion: 0.18
Nodes (15): detectServiceInText(), cleanInterests(), InterestKey, asParsed(), clean(), cleanFields(), createManualLead(), Key (+7 more)

### Community 5 - "filter.ts"
Cohesion: 0.07
Nodes (49): clients_phone_key, clients_updated, clients_username_key, funnel_runs_client_idx, funnel_runs_wake_idx, funnels_updated, jobs_due_idx, lead_notes_client_idx (+41 more)

### Community 6 - "react"
Cohesion: 0.10
Nodes (39): AdminApp(), readMin(), Shell(), useNewVersion(), AuthCtx, AuthGate(), Ctx, Login() (+31 more)

### Community 7 - "Repo"
Cohesion: 0.04
Nodes (18): Repo, resumeAi(), AgentTask, pgRepo(), SupportRepo, AgentScenarioRow, AuditInsert, ClientProjectRow (+10 more)

### Community 8 - "ST96 — визуальный гид (design system)"
Cohesion: 0.05
Nodes (36): Бренд ST96 (brand/), 1. Источник правды, 2. Админка: палитра (светлая, единственная), 3. `/book`: палитра (тёмная, как сайт), 4. Типографика и размеры, 5. Форма и ритм админки, 6. Паттерны CRM, 7. Тон и текст (+28 more)

### Community 9 - "ServicePage.tsx"
Cohesion: 0.15
Nodes (31): Service, lucide-react, Advantages(), AdvantagesData, AiImplementation(), CatalogButton, CatalogItem, CatalogSection() (+23 more)

### Community 10 - "handlers/cabinet.ts"
Cohesion: 0.08
Nodes (37): config, AccountRow, adminDb(), assertProject(), AuthTokenRow, AuthUser, CartRow, CartView (+29 more)

### Community 11 - "Cabinet.tsx"
Cohesion: 0.10
Nodes (43): Api, AuthUser, call(), getSession(), google(), listeners, msg(), notifyTabs() (+35 more)

### Community 12 - "agent-core.rs"
Cohesion: 0.10
Nodes (25): allowed_deep_path(), allowed_path(), ALLOWED_PATHS, ANCHOR_PAGES, anchors_for(), anchors_list(), CABINET_TABS, ChatIn (+17 more)

### Community 13 - "schedule.ts"
Cohesion: 0.11
Nodes (24): Block, clampInt(), cleanWin(), cleanWins(), defaultSchedule(), DOW, DOW_EN, DOW_RU (+16 more)

### Community 14 - "LeadCapture.tsx"
Cohesion: 0.11
Nodes (27): POLICY_VERSION, AIDA Page Methodology, Website Lead-to-Telegram Flow, Site Stack (Vite + React 19 + TypeScript + Tailwind v4 + Framer Motion + React Router), Telegram Bot API, CONTACTS, Act, Msg (+19 more)

### Community 15 - "handlers/telegram.ts"
Cohesion: 0.24
Nodes (8): config, handler(), json(), config, tracedRepo(), Структура кода, Хвосты, Известные ограничения и хвосты

### Community 16 - "AnalyticsPage.tsx"
Cohesion: 0.07
Nodes (36): config, config, handler(), NodeReq, NodeRes, OutboxRow, send(), subjectFor() (+28 more)

### Community 17 - "ClientsPage.tsx"
Cohesion: 0.08
Nodes (46): ClientsPage(), DEFAULTS, flatOf(), KNOWN, Row, uniq(), words(), FieldRow() (+38 more)

### Community 18 - "SupportPage.tsx"
Cohesion: 0.06
Nodes (65): AnalyticsPage(), fromDay(), LlmRow, nf, num(), Period, PERIODS, toDay() (+57 more)

### Community 19 - "worker.ts"
Cohesion: 0.14
Nodes (24): isConfirmation(), isRejection(), CREATOR_ANSWER, isCreatorQuestion(), attachmentFileName(), isProjectsQuestion(), norm(), ORDINALS (+16 more)

### Community 20 - "dialog.ts"
Cohesion: 0.09
Nodes (34): Out, RetryLaterError, canonicalVideoUrl(), CAPTION_LIMIT, embedCache, errorText(), firstVideoUrl(), isVideoPageUrl() (+26 more)

### Community 21 - "handlers/sale-agent.ts"
Cohesion: 0.11
Nodes (27): config, accountContext(), accountDocuments(), Act, actionsRule(), agentCore(), AgentDoc, ALLOWED_PATHS (+19 more)

### Community 22 - "deps.ts"
Cohesion: 0.17
Nodes (12): fail(), MODEL_SETTING, resolveLlm(), AUTO_MODEL, CUSTOM_PREFIX, CustomModel, MAX_CUSTOM_MODELS, MODEL_IDS (+4 more)

### Community 23 - "tools.ts"
Cohesion: 0.07
Nodes (34): TPL_GENERAL, emptyStats(), ExportMsg, flattenText(), IMPORT_TAG, ImportPlan, importSlice(), ImportStats (+26 more)

### Community 24 - "bot.ts"
Cohesion: 0.12
Nodes (20): clientFor(), fill(), RunRow, MessageInsert, isWorkingTime(), beginStart(), createBot(), ensureClient() (+12 more)

### Community 25 - "services.ts"
Cohesion: 0.11
Nodes (25): homeEn, servicesEn, ServiceText, accents, Advantage, AiBlock, AiBlockPoint, ModelId (+17 more)

### Community 26 - "framer-motion"
Cohesion: 0.19
Nodes (14): Accent, clsx, framer-motion, HomeHero(), ServiceHero(), Aurora(), HeroVideo(), Props (+6 more)

### Community 27 - "booking.test.ts"
Cohesion: 0.13
Nodes (30): config, config, handler(), exportJson(), input, leadText(), mockLlm(), setup() (+22 more)

### Community 28 - "App.tsx"
Cohesion: 0.14
Nodes (18): App(), CookieBanner(), Toggle(), CustomCursor(), trackClicks(), clearAnalyticsCookies(), Consent, OPEN_EVENT (+10 more)

### Community 29 - "dbSchema"
Cohesion: 0.11
Nodes (20): config, config, config, config, Db, handler(), OrderRow, CatalogButton (+12 more)

### Community 30 - "repo.ts"
Cohesion: 0.07
Nodes (42): config, config, config, config, config, config, config, config (+34 more)

### Community 31 - "CatalogPage.tsx"
Cohesion: 0.22
Nodes (11): blank(), CatalogButton, CatalogPage(), CatalogRow, Draft, Editor(), pageLabel(), PAGES (+3 more)

### Community 32 - "funnels/engine.ts"
Cohesion: 0.09
Nodes (39): config, config, runTick(), advance(), Btn, CondCtx, DOW, evalRule() (+31 more)

### Community 33 - "Support-agent/types.ts"
Cohesion: 0.12
Nodes (18): AgentAuditRow, CREDIT_PRICE_LABELS, CREDIT_PRICES_KEY, HIDDEN_WORKSPACE_FOLDER_NAMES, WORKSPACE_FOLDERS_KEY, WorkspaceFolder, WorkspaceFolderIndex, WorkspaceRoot (+10 more)

### Community 34 - "useLang"
Cohesion: 0.12
Nodes (33): 18. EN-версия кабинета, Footer(), Header(), Layout(), AiServices(), copy, ProducingGallery(), AgentSceneCard() (+25 more)

### Community 35 - "BookingPage.tsx"
Cohesion: 0.07
Nodes (36): active(), BookingPage(), CHIP, hhmm(), LinkTab(), Requests(), ScheduleTab(), SVC_COLORS (+28 more)

### Community 36 - "handlers/pay.ts"
Cohesion: 0.12
Nodes (25): config, adminEmail(), config, Db, handler(), Mode, MODES, Row (+17 more)

### Community 37 - "notify.ts"
Cohesion: 0.20
Nodes (18): config, config, handler(), buildIcs(), esc(), utc(), adminText(), chatOf() (+10 more)

### Community 38 - "llm.ts"
Cohesion: 0.10
Nodes (31): bookingUrl(), servicesBrief(), count(), MAX_TRANSLATE_CHARS, missingTokens(), tokens(), translateToEnglish(), DEFAULT_BASE_URL (+23 more)

### Community 39 - "bot.test.ts"
Cohesion: 0.13
Nodes (17): SITE_START_LOCK_MS, IN_HOURS, priv, setup(), staff, START_ENT, user, b64url() (+9 more)

### Community 40 - "Reveal"
Cohesion: 0.27
Nodes (17): OPERATOR, POLICY_DATE_LABEL, POLICY_DATE_LABEL_EN, 3. Новый документ: оферта / условия покупки, Reveal(), render(), SeoOptions, setAlternate() (+9 more)

### Community 41 - "handlers/pay-callback.ts"
Cohesion: 0.15
Nodes (17): config, config, Db, handler(), ok(), AcquiringConfig, BankStatus, CURRENCY_CODES (+9 more)

### Community 42 - "supabase.ts"
Cohesion: 0.15
Nodes (19): callApi(), draftFor(), EmailsPage(), Override, Check, ModelPicker(), Row(), SettingsPage() (+11 more)

### Community 43 - "Личный кабинет клиента ST96 — данные, миграция, API"
Cohesion: 0.10
Nodes (21): 10. Пакеты, периоды и кредиты, 11. Документы: счёт, акт, чек, 12. Уведомления, 13. Безопасность, 14. Тесты, 15. Фазы и приёмка, 16. Автоматические PDF: реализация, 17. Email через mail.ru: реализация (+13 more)

### Community 44 - "memoryRepo.ts"
Cohesion: 0.15
Nodes (11): seed(), LEAD, MemoryRepo, memoryRepo(), NoteInsert, summary, buildSaleKnowledge(), SALE_AGENT_EXTRA (+3 more)

### Community 45 - "CLAUDE.md"
Cohesion: 0.15
Nodes (12): AudienceClient, BroadcastRow, BroadcastStatus, canReceive(), FOOTER, inAudience(), isRateLimit(), MEDIA_CAPTION_LIMIT (+4 more)

### Community 46 - "docText.ts"
Cohesion: 0.18
Nodes (18): act, invoice, raw, docDate(), DocFacts, DocKind, docText(), documentsBlock() (+10 more)

### Community 47 - "Аудит ST96 и связанных проектов — 2026-10-31"
Cohesion: 0.19
Nodes (20): agent_audit_client_idx, agent_audit_project_idx, agent_scenarios_project_idx, agent_scenarios_updated, client_projects_client_idx, client_projects_updated, crm.agent_audit_log, crm.agent_scenarios (+12 more)

### Community 48 - "vite.config.ts"
Cohesion: 0.20
Nodes (20): crm.sale_agent_connectors, crm.sale_agent_conversations, crm.sale_agent_events, crm.sale_agent_knowledge, crm.sale_agent_leads, crm.sale_agent_messages, crm.sale_agent_usage, crm.sale_agents (+12 more)

### Community 49 - "build.mjs"
Cohesion: 0.16
Nodes (17): billing_documents_client_idx, billing_documents_order_idx, billing_documents_order_kind_uidx, cart_items_package_uidx, cart_items_topup_uidx, cart_items_updated, client_accounts_client_uidx, client_accounts_email_idx (+9 more)

### Community 50 - "Site Services Catalog"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 51 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, @breezystack/lamejs@^1.2.7, clsx@^2.1.1, framer-motion@^13.4.0, grammy@^1.46.0, libphonenumber-js@^1.13.15, lucide-react@^1.47.0, nodemailer@^10.6.1 (+9 more)

### Community 52 - "SolutionScene.tsx"
Cohesion: 0.15
Nodes (17): ACCENT_POS, COPY, EASE_OUT, EASE_SNAP, enter(), exit(), MOTIF_ROTATE, MOTIF_SCALE (+9 more)

### Community 53 - "Support-agent/agent.ts"
Cohesion: 0.20
Nodes (15): AgentInput, AuditEntry, buildPrompt(), Classification, Classify, decide(), Decision, isGratitude() (+7 more)

### Community 54 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, moduleResolution, noEmit (+9 more)

### Community 55 - "booking/types.ts"
Cohesion: 0.14
Nodes (11): FormatKey, ServiceKey, decideBooking(), isHttps(), loadMeetDefault(), setMeetUrl(), BOOKING_STATUS, BookingInsert (+3 more)

### Community 56 - "0015_crm_schema.sql"
Cohesion: 0.13
Nodes (8): crm.analytics_llm(), crm.analytics_templates(), crm.claim_broadcast_recipients(), crm.claim_jobs(), crm.clients_by_note_words(), crm.is_admin(), crm.has_role(), crm.is_staff()

### Community 57 - "3. Сценарии"
Cohesion: 0.05
Nodes (37): 1.1 Шапка сайта, 1.2 Каркас кабинета, 1.3 Защита маршрутов, 1. Каркас и навигация, 2.10 `/cabinet/documents` — «Документы», 2.11 `/cabinet/profile` — «Профиль», 2.1 `/support` — публичная страница «Поддержка» (изменения), 2.2 `/auth` — вход и регистрация (страница) (+29 more)

### Community 58 - "Design Audit Verdict"
Cohesion: 0.15
Nodes (16): react-dom@^19.2.8, react-dom, AgentScene(), COPY, Dst, DST_ICON, DST_ORDER, flight() (+8 more)

### Community 59 - "Mascot.tsx"
Cohesion: 0.14
Nodes (15): ACC, BLUSH, BODY, Expr, EXPR, Eyes(), FACE, FRAME (+7 more)

### Community 60 - "engine.test.ts"
Cohesion: 0.09
Nodes (22): blankGraph, demoGraph, Call, setup(), Incoming, norm(), pickFunnel(), ActionItem (+14 more)

### Community 61 - "Аудит ST96 и связанных проектов — 2026-10-31"
Cohesion: 0.22
Nodes (11): Аудит ST96 и связанных проектов — 2026-10-31, CLAUDE.md проекта, Секреты в .env внутри деплоя retouch-studio, Загрузка шрифтов главной: Google Fonts vs локальные woff2, Сквозной прогон воронки на тестовом клиенте, docs/VISUAL-GUIDE.md, PLATFORM.md — документация платформы (CRM, воронки, фильтры), Handoff to Human (+3 more)

### Community 62 - "design-is-2026-10-20/00-scope.md"
Cohesion: 0.12
Nodes (23): devDependencies, oxlint@^1.81.0, tailwindcss@^4.3.3, tsx@^4.23.15, @types/node@^24.13.3, @types/nodemailer@^8.0.2, @types/pg@^8.23.1, @types/react@^19.2.18 (+15 more)

### Community 63 - "handlers/lead.ts"
Cohesion: 0.23
Nodes (11): config, Attribution, clip(), config, handler(), json(), LeadPayload, sendAdEvents() (+3 more)

### Community 65 - "crm.orders"
Cohesion: 0.17
Nodes (11): crm.packages, packages_updated, crm.create_renewal_orders(), crm.order_items, crm.orders, order_items_order_idx, orders_client_idx, orders_one_open_project_idx (+3 more)

### Community 66 - "period.test.ts"
Cohesion: 0.25
Nodes (11): activatePeriod(), confirmInvoice(), monthRange(), spendCorrections(), spendCredits(), spendFeatures(), startPeriod(), DEFAULT_CREDIT_PRICES (+3 more)

### Community 67 - "build.mjs"
Cohesion: 0.18
Nodes (7): fit(), font, glyphs(), opentype, report, require, variants

### Community 68 - "ST96 Platform Components"
Cohesion: 0.27
Nodes (10): public.templates, public.touch_templates(), templates_touch, llm_usage_at, public.analytics_llm(), public.analytics_templates(), public.llm_usage, public.template_events (+2 more)

### Community 69 - "Design Handoff Prompt"
Cohesion: 0.17
Nodes (8): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, @vitejs/plugin-react, hasFiles(), pages

### Community 70 - "Funnel Execution & Meetings"
Cohesion: 0.23
Nodes (9): distDir, escapeHtml(), escapeRegExp(), Lang, localized(), patchHead(), PrerenderRoute, rootDir (+1 more)

### Community 71 - "Project Docs and Booking"
Cohesion: 0.30
Nodes (10): HERE, run(), STT_SCRIPT, synthesizeVoice(), synthesizeVoicePiper(), synthesizeVoiceYandex(), toSpeechText(), transcribeAudio() (+2 more)

### Community 72 - "Lint Configuration Rules"
Cohesion: 0.15
Nodes (6): Env, groupParts(), fakeTelegram(), graph, Sent, setup()

### Community 73 - "Build and Dev Scripts"
Cohesion: 0.22
Nodes (9): client_credit_topups_balance_idx, crm.cabinet_confirm_payment(), crm.client_credit_topups, crm.email_outbox, crm.expire_cabinet_orders(), crm.telegram_outbox, email_outbox_queue_idx, telegram_outbox_queue_idx (+1 more)

### Community 74 - "Медиа в блоках воронки: фото/видео/аудио/файл одним сообщением с подписью"
Cohesion: 0.50
Nodes (4): Медиа в блоках воронки: фото/видео/аудио/файл одним сообщением с подписью, Telegram 429 «retry after 8» при построении предпросмотра ссылки, Кружок Telegram (video note): запись, обрезка, лимит 12 МБ, Блок «Видео»: YouTube (обложка + мини-приложение) и другие видеосервисы

### Community 75 - "ClientPage.tsx"
Cohesion: 0.13
Nodes (25): deleteClient(), esc(), Highlight(), blank, Form, fromLead(), LeadEditor(), Saved (+17 more)

### Community 76 - "Evidence"
Cohesion: 0.25
Nodes (7): Copy & honesty, Evidence, Known gaps, Print production («states»), Structural, Visual, Weight & resource

### Community 77 - "parse.ts"
Cohesion: 0.16
Nodes (14): config, config, handler(), json(), clientKey(), FieldKey, LABELS, LeadOrigin (+6 more)

### Community 78 - "PaymentPage.tsx"
Cohesion: 0.28
Nodes (7): Cfg, CopyBtn(), Data, isLink(), LIVE_FIELDS, PaymentPage(), TEST_FIELDS

### Community 79 - "ST96 Platform (bot, CRM, booking, funnels)"
Cohesion: 0.25
Nodes (8): Gemini Agent (tasks, plan approval, translation), Token and Cost Analytics, Meeting Booking /book, Broadcasts and Templates, Funnel Engine and Visual Builder, ST96 Platform (bot, CRM, booking, funnels), Supabase Data Layer (leads, clients, migrations 0001–0011), Telegram Bot @st96_leads_bot

### Community 80 - "leads/ingest.ts"
Cohesion: 0.17
Nodes (12): GroupMessage, GroupResult, IngestCtx, ingestGroupMessage(), ingestLead(), originSource(), stripAt(), upsertClientFromLead() (+4 more)

### Community 81 - "5. Ключевые сценарии"
Cohesion: 0.29
Nodes (7): 5.1 Первая покупка (гость → клиент), 5.2 Возврат клиента, 5.3 Докупка кредитов, 5.4 Юридическое лицо, 5.5 Физическое лицо, 5.6 Задачи из Telegram, 5. Ключевые сценарии

### Community 82 - "Service Video Thumbnails"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 83 - "Video Player Page"
Cohesion: 0.29
Nodes (7): 8. Фазы и критерии приёмки, Фаза 0 — Данные и инфраструктура (core), Фаза 1 — Заявка и карточка (leads), Фаза 2 — Админка «Поддержка» (admin), Фаза 3 — Worker + агент (support, сервер), Фаза 4 — Бот и гейт человека (bot), Фаза 5 — Оплата и периоды (support + core)

### Community 84 - "Передача проекта ST96 в новую сессию"
Cohesion: 0.29
Nodes (7): Не в репозитории (специально), Передача проекта ST96 в новую сессию, Правила владельца, Секреты (только в Vercel, в код и чат не попадают), Что готово и выложено (всё проверено на проде), Что дальше (по приоритету, по согласованию с владельцем), Что это

### Community 85 - "0025_catalog.sql"
Cohesion: 0.70
Nodes (4): catalog_items_page_idx, catalog_items_slug_uidx, catalog_items_updated, crm.catalog_items

### Community 86 - "0013_filter_presets.sql"
Cohesion: 0.70
Nodes (4): crm.payments, payments_client_idx, payments_idem_idx, payments_md_order_idx

### Community 87 - "tsx / node --test — 117 серверных тестов"
Cohesion: 0.33
Nodes (6): Вход и регистрация в кабинете — страница /auth, Настройки Supabase (нужны один раз, делает владелец), Привязка Telegram из кабинета (необязательно, незаметно), Проверка после деплоя, Сервер, Что есть

### Community 88 - "Риск: .env с живыми ключами в исходниках деплоя retouch-studio"
Cohesion: 0.33
Nodes (6): 1. Что уже есть, 2. Правки политики (RU и EN), 4. Где разместить ссылки и согласия, 5. Что НЕ делаем сейчас, 6. Проверка, Юридические документы кабинета: что доработать на сайте

### Community 89 - "0030_email_templates.sql"
Cohesion: 0.83
Nodes (3): crm.email_templates, crm.touch_email_templates(), email_templates_touch

### Community 90 - "vercel.json"
Cohesion: 0.33
Nodes (6): 5.1 Подключение проекта, 5.2 Обращение клиента, 5.3 Оплата, 5.4 Человек в диалоге, 5.5 Смена пакета в середине периода, 5. Бизнес-процессы

### Community 92 - "App Settings Schema"
Cohesion: 0.33
Nodes (6): ST96 — сайт креативной студии, Запуск, Заявки с сайта в Telegram, Сборка, Стек, Структура

### Community 98 - "AI Assistants Video Poster"
Cohesion: 0.40
Nodes (4): Верхний уровень, Карта проекта и правила размещения файлов, Правила, Сборка и адреса

### Community 102 - "Кабинет: статус реализации"
Cohesion: 0.50
Nodes (4): Кабинет: статус реализации, Как включить, Осталось, Сделано

### Community 104 - "SaaS Video Thumbnail"
Cohesion: 0.50
Nodes (4): DESIGN-IS — методика дизайн-аудита (scope → evidence → scorecard → verdict → handoff-prompt → план), DESIGN-IS-2026-10-14/ — первый дизайн-аудит админки, DESIGN-IS-2026-10-20/ — второй дизайн-аудит и план редизайна, Playwright MCP — живая проверка интерфейса в браузере

### Community 106 - "Video Thumbnail Service"
Cohesion: 0.67
Nodes (4): Video thumbnail: AI Websites service (English), Video thumbnail: AI Websites service (Russian), Video thumbnail: Automation service (English), Video thumbnail: Automation service (Russian)

### Community 113 - "Личный кабинет клиента ST96 — дизайн и ТЗ"
Cohesion: 0.12
Nodes (17): 10. Что меняется на сайте и в админке, 11. Данные и API (кратко), 12. Безопасность и приватность, 13. Состояния и ошибки (обязательные), 14. Фазы и критерии приёмки, 15. Ответы владельца и что осталось уточнить, 16. Прототип, 1. Задача (+9 more)

### Community 114 - "handlers/auth.ts"
Cohesion: 0.22
Nodes (14): config, authClient(), clearSessionCookie(), config, Db, handler(), json(), originOf() (+6 more)

### Community 115 - "SaleWidget"
Cohesion: 0.22
Nodes (14): SaleWidget(), askAgent(), chatBody(), chipsRow(), composer(), messages(), note(), runActions() (+6 more)

### Community 121 - "handlers/cabinet-pdf.ts"
Cohesion: 0.18
Nodes (11): config, config, handler(), localizeTitle(), NodeReq, NodeRes, PKG_EN, send() (+3 more)

### Community 122 - "booking.test.ts"
Cohesion: 0.15
Nodes (9): input, NOW, S, S30, DayBooking, DayInfo, cleanNick(), MEET_SETTING (+1 more)

### Community 138 - "pdf.ts"
Cohesion: 0.17
Nodes (10): INTER_TTF_GZ_B64, ACID, DIM, INK, PdfInput, S, pdf-lib@^1.17.1, @pdf-lib/fontkit@^1.1.1 (+2 more)

### Community 139 - "server/catalog.ts"
Cohesion: 0.18
Nodes (12): CATALOG, detectServiceKey(), OFFER_STOP, offerByWords(), SERVICE_SLUGS, serviceByLabel(), SiteOffer, SiteService (+4 more)

### Community 140 - "2. Карта таблиц (все — данные CRM, схема `crm`)"
Cohesion: 0.15
Nodes (13): 1. Как устроено сейчас и куда идём, 2. Карта таблиц (все — данные CRM, схема `crm`), 3. Правила (не нарушать), 4. Переменные окружения базы, 5. Миграции, 6. Как применять миграцию схемы (шаги `0015`; для `0022`/`0023` хватает шага 2), База данных ST96, Воронки и очередь (+5 more)

### Community 141 - "Поддержка клиентов (ИИ-агент): ТЗ"
Cohesion: 0.15
Nodes (13): 10. Риски, 11. Что не входит в первую версию, 1. Цель и границы, 2. Принятые решения, 3. Архитектура, 4.1 Изменения существующих таблиц, 4.2 Новые таблицы, 4.3 Нумерация (+5 more)

### Community 142 - "CLAUDE.md"
Cohesion: 0.17
Nodes (10): graphify, .claude/skills/graphify/SKILL.md, graphify, Platform handoff, Per-Section Short Sessions, Короткие сессии по разделам (экономия лимитов), Раскладка папок, graphify-out/GRAPH_REPORT.md (+2 more)

### Community 143 - "graph-sections.py"
Cohesion: 0.31
Nodes (4): Стек и адреса, Как запустить и проверить, main(), section_of()

### Community 144 - "material.ts"
Cohesion: 0.36
Nodes (7): attachmentsSummary(), effectiveRequestText(), materialAskText(), MIME_EXT, needsMaterial(), photo, SupportAttachment

### Community 146 - "bootstrap"
Cohesion: 0.38
Nodes (7): bootstrap(), findClientByEmail(), loadAccount(), loadClient(), loadProfile(), toProfile(), visibleEmail()

### Community 147 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, dev, lint, prerender, preview, test:server

### Community 148 - "ST96 «нейросотрудник»: состояние проекта"
Cohesion: 0.33
Nodes (6): ST96 «нейросотрудник»: состояние проекта, Дальше (в порядке приоритета), Как это работает, Проверки, Секреты и доступы, Что строим

### Community 150 - "HANDOFF.md"
Cohesion: 0.33
Nodes (5): graphify-out/graph.json, Known Limitations and Loose Ends, Next Steps (prioritised), Owner Rules (privacy policy, pushes, brand, folders), Vercel Environment Secrets

### Community 151 - "music.ts"
Cohesion: 0.60
Nodes (4): DANCE_PHRASES, hasAudioAttachment(), MUSIC_REPLY, musicReplyText()

### Community 158 - "0006_agent.sql"
Cohesion: 0.83
Nodes (3): agent_tasks_status, agent_tasks_touch, public.agent_tasks

### Community 159 - "crm.client_auth_tokens"
Cohesion: 0.83
Nodes (3): client_auth_tokens_created_idx, client_auth_tokens_tg_idx, crm.client_auth_tokens

### Community 162 - "Запуск воронки (running/failed, tg_user_id, шаги после паузы)"
Cohesion: 0.67
Nodes (3): callback_data кнопок fb:<запуск>:<кнопка>:<блок>, Запуск воронки (running/failed, tg_user_id, шаги после паузы), Подтверждение встречи клиенту (.ics-файл с двумя напоминаниями)

## Knowledge Gaps
- **82 isolated node(s):** `st96-agent-core`, `Google/Gemini API — LLM агента, переводы, ретушь фото`, `Playwright MCP — живая проверка интерфейса в браузере`, `graphify (скилл + CLI) — граф кода, query/path/explain вместо чтения файлов`, `Node 24 / npm / Vite / TypeScript — сборка сайта и админки, tsc -b` (+77 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 915 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **60 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `Editor.tsx`, `BroadcastPage.tsx`, `ServicePage.tsx`, `Cabinet.tsx`, `LeadCapture.tsx`, `ClientsPage.tsx`, `SupportPage.tsx`, `framer-motion`, `App.tsx`, `CatalogPage.tsx`, `useLang`, `BookingPage.tsx`, `Reveal`, `supabase.ts`, `dependencies`, `SolutionScene.tsx`, `Design Audit Verdict`, `Mascot.tsx`, `design-is-2026-10-20/00-scope.md`, `ClientPage.tsx`, `PaymentPage.tsx`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **What connects `st96-agent-core`, `Google/Gemini API — LLM агента, переводы, ретушь фото`, `Playwright MCP — живая проверка интерфейса в браузере` to the rest of the system?**
  _82 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Editor.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.054069938289744345 - nodes in this community are weakly interconnected._
- **Why does `Repo` connect `Repo` to `funnels/engine.ts`, `Support-agent/types.ts`, `service.ts`, `manual.ts`, `notify.ts`, `Lint Configuration Rules`, `memoryRepo.ts`, `CLAUDE.md`, `handlers/telegram.ts`, `leads/ingest.ts`, `dialog.ts`, `booking/types.ts`, `deps.ts`, `tools.ts`, `bot.ts`, `booking.test.ts`, `engine.test.ts`, `repo.ts`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Should `BroadcastPage.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07547169811320754 - nodes in this community are weakly interconnected._
- **Why does `@supabase/supabase-js` connect `dbSchema` to `authSession.ts`, `handlers/pay.ts`, `react`, `handlers/pay-callback.ts`, `handlers/cabinet.ts`, `supabase.ts`, `Cabinet.tsx`, `AnalyticsPage.tsx`, `handlers/auth.ts`, `dependencies`, `design-is-2026-10-20/00-scope.md`, `handlers/cabinet-pdf.ts`, `repo.ts`?**
  _High betweenness centrality (0.074) - this node is a cross-community bridge._
- **Should `service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13306451612903225 - nodes in this community are weakly interconnected._