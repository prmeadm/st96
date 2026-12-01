-- 0040_catalog_agent_packages.sql
-- Тарифы (пакеты) Sale AI-агента в каталоге: цены и лимиты из docs/SALE-AGENT-SPEC.md §9.
-- Пакеты живут в crm.packages (kind='agent') — единый источник цены для корзины/заказа/счёта,
-- а карточка каталога ссылается на них по коду через crm.catalog_items.packages.
-- Миграция идемпотентна: применяется повторно без дублей.

begin;

-- 1) Лимиты пакета (сайты / сообщения / сценарии / интеграции) — для карточки каталога и админки.
alter table crm.packages
  add column if not exists limits jsonb not null default '{}'::jsonb;

-- 2) Пакеты Sale AI-агента (kind='agent').
--    price — BYN за месяц; requests_limit — сообщений в месяц; description — короткая подпись.
insert into crm.packages
  (code, title, description, price, currency, period, credits, requests_limit, is_active, sort_order, kind, limits)
values
  ('agent-start', 'Sale AI-агент — Старт', '14 дней бесплатно', 0, 'BYN', 'month', 0, 500, true, 1, 'agent',
   '{"sites":1,"messages":500,"scenarios":"подбор + FAQ","integrations":"парсинг"}'::jsonb),
  ('agent-basic', 'Sale AI-агент — Базовый', '1 сайт · самообслуживание', 149, 'BYN', 'month', 0, 3000, true, 2, 'agent',
   '{"sites":1,"messages":3000,"scenarios":"+ квиз, лидоген","integrations":"парсинг + фиды"}'::jsonb),
  ('agent-professional', 'Sale AI-агент — Профессиональный', '3 сайта · настройка включена', 449, 'BYN', 'month', 0, 15000, true, 3, 'agent',
   '{"sites":3,"messages":15000,"scenarios":"все + upsell + корзина","integrations":"+ API/БД","extra":"A/B, приоритет"}'::jsonb),
  ('agent-business', 'Sale AI-агент — Бизнес', '10 сайтов · white-label', 1490, 'BYN', 'month', 0, 100000, true, 4, 'agent',
   '{"sites":10,"messages":100000,"scenarios":"все + кастомные","integrations":"+ плагин, CRM","extra":"white-label, свой бренд"}'::jsonb)
on conflict (code) do update set
  title = excluded.title,
  description = excluded.description,
  price = excluded.price,
  currency = excluded.currency,
  period = excluded.period,
  credits = excluded.credits,
  requests_limit = excluded.requests_limit,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order,
  kind = excluded.kind,
  limits = excluded.limits,
  updated_at = now();

-- 3) Какие пакеты предлагает карточка каталога: массив кодов в нужном порядке.
alter table crm.catalog_items
  add column if not exists packages jsonb not null default '[]'::jsonb;

update crm.catalog_items
   set packages = '["agent-start","agent-basic","agent-professional","agent-business"]'::jsonb,
       updated_at = now()
 where slug = 'sale-ai-agent';

commit;
