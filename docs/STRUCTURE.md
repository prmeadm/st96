# Карта проекта и правила размещения файлов

> Обновлено 2026-12-05. Правило одно: **файл лежит в папке того продукта, который
> его использует**. Если файл нужен двум продуктам — он идёт в `crm/shared/`
> (общие данные и UI лежат в CRM и используются сайтом).

## Верхний уровень

| Папка / файл | Что это | Кто использует |
| --- | --- | --- |
| `site/` | сайт `st96.by`: `index.html`, `src/`, `public/`, `VISUAL-GUIDE.md` (статичная часть сайта) | сайт |
| `crm/` | CRM: `admin/` (админка `/admin`), `book/` (запись `/book`), `booking/`, `server/` (заявки, воронки, рассылки, кабинет, каталог, репозиторий), `shared/` (общее с сайтом: `ui/PhoneField`, `data/` услуг, целей, политики и текстов EN), `supabase/` (SQL), `prototypes/`, `docs/`, `VISUAL-GUIDE.md` | админка, сервер, сайт |
| `st96_leads_bot/` | Telegram-бот `@st96_leads_bot` и агенты: `bot/` (диалог/вебхук/рассылка), `Support-agent/` (агент поддержки), `Consalt-agent/` (LLM-агент/консультант) | бот, сервер, админка |
| `API-ST96/` | `handlers/` — обработчики `/api/*` (серверная логика, реэкспорт из `api/`) | Vercel edge-функции |
| `api/` | точки входа Vercel (`/api/*`) — в корне, иначе Vercel их не находит: по 2 строки (`export const config` + реэкспорт из `API-ST96/handlers/`). Vercel собирает только `/api/*` (см. `vercel.json`) | API |
| `site/public/embed/` | `sale-agent.js` — встраиваемый виджет Sale AI-агента для сайтов клиентов (Shadow DOM, без сборки) и `demo.html` для локальной проверки | сайты клиентов |
| `brand/` | бренд и печать: `avatar/`, `design-is-2026-10-14/` (аудит визиток), `print/` (в архиве на Диске) | вне сборки |
| `docs/` | `PLATFORM.md` (архитектура и статус), `DATABASE.md` (база), `STRUCTURE.md` (этот файл), `AUDIT-2026-10-31.md`, `TOOLING.md`, `VISUAL-GUIDE.md` (индекс гидов) | все |
| `scripts/` | деплой (`deploy-static.sh`, `deploy-vercel-origin.sh`, `smoke-deploy.sh`), прогоны воронки, `graph-sections.py` | разработка и деплой |
| `dist/`, `node_modules/`, `graphify-out/` | артефакты: сборка, зависимости, граф кода | не редактировать руками |
| `CLAUDE.md`, `README.md`, `HANDOFF.md` | правила для агента, описание проекта, передача состояния | все |

## Правила

1. **Новый файл сайта** — в `site/src` или `site/public`. **CRM** — в `crm/`.
   **API-роут** — обработчик в `API-ST96/handlers/<имя>.ts`, в корне `api/<имя>.ts` — две строки
   (Vercel собирает функции только из корневого `api/`): `export const config = { runtime: 'edge' }`
   и `export { default } from '../API-ST96/handlers/<имя>'`.
   **Бот/агенты** — `st96_leads_bot/bot/`, `st96_leads_bot/Support-agent/`, `st96_leads_bot/Consalt-agent/`.
2. **Общий компонент или данные** (услуги, телефон, политика, RU/EN-тексты) —
   в `crm/shared/`, не копировать в `site/` и другие папки `crm/`.
3. **Документ о дизайне интерфейса** — рядом с интерфейсом: гид сайта в `site/`,
   гид админки и `/book` в `crm/`. Общая бренд-основа — `docs/VISUAL-GUIDE.md`.
4. **Дизайн-аудит** — в папку продукта (`crm/docs/design-is-<дата>/`), аудит
   печати — в `brand/`.
5. **SQL-миграции** — только в `crm/supabase/migrations/` с порядковым номером;
   применённые миграции не переименовывать и не редактировать (история).
6. **Прототипы** — `crm/prototypes/<name>.html`, в сборку не входят.
7. **Печать и бренд** — `brand/`, в статическую сборку не попадают.
8. Ничего нового в корне, кроме `README.md`, `CLAUDE.md`, `HANDOFF.md`,
   конфигов сборки (`package.json`, `tsconfig*.json`, `vite.config.ts`,
   `vercel.json`, `.oxlintrc.json`), двух новых корневых папок
   `st96_leads_bot/` (бот и агенты) и `API-ST96/` (обработчики `/api/*`) и пустой
   `vercel-api-only/` (`outputDirectory` Vercel: API-only, без статической сборки).

## Сборка и адреса

Одна сборка Vite (`vite.config.ts`) берёт три страницы: `site/index.html` →
`/`, `crm/admin/index.html` → `/admin`, `crm/book/index.html` → `/book`.
`api/*.ts` в корне — точки входа Vercel (по 2 строки), сами обработчики — `API-ST96/handlers/`.
`vercel.json` собирает и раздаёт только `/api/*`; статику (`dist/`) выкладывает
`bash scripts/deploy-static.sh` на VPS Hoster.by в `/var/www/st96.by`. `brand/`, `docs/`, `crm/docs/`,
`crm/prototypes/` в прод не попадают.
