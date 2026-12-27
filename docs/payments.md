# Платежи ST96: интернет-эквайринг (Альфа-Банк)

> Состояние на 2026-12-01. Тестовый контур проверен живьём, боевой контур ещё не включался.

## Зачем
Владелец ST96 принимает оплаты от физических лиц прямо на сайте (интернет-эквайринг),
чтобы клиент мог оплатить заявку/пакет из кабинета, а агент продаж — прислать ссылку на оплату.
Банк — Альфа-Банк (RBS/bePaid), тестовый контур `abby.rbsuat.com`, документация `sandbox.alfabank.by`.

## Поток оплаты
1. Клиент в кабинете («Мои заявки») нажимает **«Оплатить»** (только неоплаченная заявка, сумма > 0).
2. Фронт: `POST /api/pay?action=start` с `{amount, orderId, description}`.
3. Сервер: проверяет сессию клиента → берёт настройки эквайринга из `crm.payment_settings`
   (режим `test` → `test_config`, режим `live` → расшифровка `live_config_enc`) → пишет строку в `crm.payments`
   (status `created`) → вызывает `register.do` → сохраняет `md_order_id`, `form_url`, status `registered` → отдаёт `{id, url}`.
4. Фронт уводит браузер на `form_url` (страница банка).
5. Банк возвращает клиента на `/api/pay?action=return&id=…` → 303 на `/cabinet?payment=<id>`
   (`failed=1` → `&payment_failed=1`).
6. Кабинет показывает баннер статуса и спрашивает `POST /api/pay?action=status {id}`;
   сервер перепроверяет статус в банке (`getOrderStatusExtended.do`) и обновляет `crm.payments`.
7. Дополнительно банк может дёрнуть `/api/pay-callback` — телу не доверяем: берём только `mdOrder`,
   статус перепроверяем запросом к банку от нашего имени.
8. Когда банк подтверждает `paid`, сервер вызывает `crm.cabinet_confirm_payment(order_id)` — ту же
   транзакцию, что и ручное «Подтвердить оплату» в админке: заказ → `paid`/`fulfilled`,
   активация пакета/кредитов, счёт → `paid_confirmed`, акт для юрлица, уведомления email/telegram.
   Если заказ не готов (нет проекта/счёта/позиций) — минимум помечается `paid`, админ доводит вручную.

## Файлы
| Файл | Роль |
| --- | --- |
| `crm/server/acquiring.ts` | клиент REST банка: `registerPayment`, `paymentStatus`, `toMinor`, `formatMinor`, `currencyCode`, `mapBankStatus` |
| `crm/server/acquiring.test.ts` | 4 теста: деньги/валюта, успех и подмена ссылки, ошибки банка и сети, статус и маппинг |
| `API-ST96/handlers/pay.ts` | edge-хэндлер `/api/pay`: `start`, `status`, `return`, `list` |
| `API-ST96/handlers/pay-callback.ts` | edge-хэндлер `/api/pay-callback`: колбэк банка |
| `api/pay.ts`, `api/pay-callback.ts` | тонкие обёртки (Vercel раздаёт только `api/*.ts`) |
| `crm/supabase/migrations/0035_payments.sql` | таблица `crm.payments` |
| `API-ST96/handlers/admin-payments.ts` + `api/admin-payments.ts` | админка: тестовые/боевые доступы, режим |
| `crm/server/paymentSecrets.ts` | AES-GCM для боевых доступов (`PAYMENTS_SECRET`) |
| `crm/server/paymentConfirm.ts` | после `paid` банком → `cabinet_confirm_payment` (заказ оплачен/активирован), фолбэк `paid` |
| `crm/server/paymentSummary.ts` | подтягивает оплату к заказу (paid предпочтительнее свежей) для кабинета и админки |
| `cabinet.ts` `orderExtras` | названия услуг (order_items.title) и id чека (billing_documents.kind='receipt') по заказу |
| `crm/admin/pages/PaymentPage.tsx`, `payments.css` | вкладка «Оплата» в админке |
| `site/src/pages/Cabinet.tsx` | кнопка «Оплатить», баннер статуса после возврата, deep-links разделов |

## База данных (все миграции применены)
- `crm.payment_settings` (миграция 0034) — singleton `id = true`: `provider`, `mode` (`test`|`live`),
  `test_config jsonb`, `live_config_enc text`, `live_configured`, `live_updated_at`, `updated_by`, `updated_at`.
  RLS включён без политик + `revoke all from anon, authenticated` → доступ только `service_role`.
  В `test_config` сидируются демо-доступы банка (мерчант `ST96.BY`, API-логин `ST96.BY-api`, пароль `ST96.BY`).
  Логин оператора (`ST96.BY-operator`) прав на платежи НЕ имеет (банк отвечает `errorCode=5`).
- `crm.payments` (миграция 0035) — `client_id`, `order_id`, `provider`, `mode`, `amount_minor` (копейки),
  `currency` (BYN), `description`, `status` (`created`|`registered`|`paid`|`failed`|`canceled`|`refunded`),
  `md_order_id`, `form_url`, `bank_status`, `error_code`, `error_message`, `idempotency_key`, `raw`, `paid_at`.
  Индексы: `(client_id, created_at desc)`, unique `md_order_id`, unique `idempotency_key`. RLS без политик.

## Безопасность
- Боевые логины/пароли шифруются на сервере: AES-GCM, ключ = SHA-256(`PAYMENTS_SECRET`), `iv` 12 байт на сохранение,
  формат `base64(iv).base64(ciphertext)`. В браузер **никогда** не возвращаются — только имена полей.
- `PAYMENTS_SECRET` лежит в Vercel (Production), значение сгенерировано агентом, в репозитории и чате его нет.
- `set_mode live` требует `live_configured` + непустой секрет + успешную расшифровку блоба текущим ключом
  (иначе `400 live_credentials_unreadable`); `GET` отдаёт `live.healthy`, вкладка при `configured && !healthy`
  показывает красную плашку «введите доступы заново».
- `/api/pay` — только с сессией клиента (`readSession`), статус смотрит только свои платежи (`client_id`); `start` проверяет, что `order_id` принадлежит клиенту (404 `order_not_found` если чужой).
- `formUrl` от банка сверяется с хостом банка из настроек (`isBankHost`: тот же хост или поддомен, https обязателен) — ссылка на чужой домен отклоняется `bad_form_url`.
- `/api/pay-callback` — без авторизации (так работает банк), но телу не доверяем: только `mdOrder`, статус — из банка; терминальные `paid`/`failed` не перезаписываются.
- Сумма и валюта из ответа банка сверяются с нашим платежом (`bankPaymentMatches`): при расхождении заказ не активируется, фиксируется `error_code=amount_mismatch`, админам уходит одно уведомление.
- `/api/pay?action=start` принимает только точную сумму заказа (`amount === orders.amount`), ключ идемпотентности хранится с префиксом `client_id` (чужой клиент не может прочитать/освободить платёж) и привязан к тому же заказу/сумме.
- `/api/pay?action=status` проверяет платёж в том контуре банка, где он создан (`payments.mode`), а не в текущем режиме настроек.
- Автоподтверждение после оплаты — только для физлиц: `paymentConfirm.ts` + RPC `crm.cabinet_confirm_payment` (миграция 0069) отказывают при `p_admin IS NULL` и `payer_type <> 'individual'` (`payer_requires_admin`). Юрлицо активирует только администратор вручную; ручной вызов без `p_admin` теперь невозможен (401).
- Повторная попытка для физлиц: при сетевой ошибке RPC — 2 попытки; если заказ остался `paid`, его добирает cron `/api/jobs` (`reconcileIndividualPaidOrders`) и открытие кабинета. Юрлиц reconcile не трогает.
- Тестовые доступы в открытом виде — осознанно: это демо-контур банка, не секрет.

## Проверено (2026-12-01)
- Живой тестовый контур: `register.do` → `orderId` + `formUrl` на домене `abby.rbsuat.com`;
  `getOrderStatusExtended.do` → `orderStatus=0`, `amount=100` (1.00 BYN), `currency=933`.
- Прод: `/api/pay?action=start|status` без сессии → `401 auth_required`;
  `action=return` → `303 /cabinet?payment=abc`; `/api/pay-callback` с мусорным `mdOrder` → `200 OK` без изменений.
- Прод-UI (Playwright со стабами): кнопка «Оплатить» есть, клик уводит на страницу банка;
  баннеры «Оплата подтверждена банком» и «Платёж не прошёл» рендерятся.
- `npx tsc -b` = 0, `npm run test:server` = 310 pass / 0 fail, `npm run build` = 0.

## Что осталось (нужен владелец)
1. ~~Оплатить тестовой картой~~ — сделано (2026-12-01). Выявило, что `paid` не проталкивался в заказ; исправлено.
2. В кабинете мерчанта указать callback-URL `https://st96.by/api/pay-callback`
   (без него статус узнаётся при возврате клиента на сайт + опросе `status`; колбэк — резерв).
3. Внести боевые доступы во вкладке «Оплата» и переключить режим на боевой.
4. ~~После оплаты: счёт/акт, активация пакета~~ — сделано через `crm.cabinet_confirm_payment` (`paymentConfirm.ts`).
   Пакеты Sale AI-агента дополнительно провижинятся автоматически: после успешной оплаты
   `paymentConfirm.ts` и `/api/cabinet-admin?action=confirm_payment` вызывают
   `ensureAgentForOrder` → `crm.sale_agent_provision` (идемпотентно; агент появляется в кабинете без шага админа).
5. Связка с агентом продаж: агент собирает корзину → подтверждение в чате → ссылка на оплату.

## Грабли (не наступать снова)
- Новый серверный эндпоинт требует ОБЁРТКУ в `api/<name>.ts` — иначе Vercel отдаёт на этот путь `index.html` (200 с HTML).
- Деплой: push в `refactor/layout` → Vercel собирает Preview (~3.5 мин) → `vercel promote <url> --yes` → ~2.5 мин до прода.
- Эффект разбора `?payment=` в кабинете нельзя вешать на `summary` с cleanup: опрос summary перезапускает эффект
  и гасит применение ответа — используется `payHandledRef` и без cleanup.
- Суммы только в минорных единицах (копейки): банк принимает `amount` как целое число минорных единиц.
- `vercel env` в этом проекте фактически «Production»: промоут preview-сборки получает прод-переменные.
