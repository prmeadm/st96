-- 0053: Биллинг — структурированные реквизиты и очередь рендера документов.
-- Идемпотентна: повторный запуск безопасен.

begin;

-- 1) Клиент: структурированные банковские реквизиты (bank_details остаётся для совместимости).
alter table crm.clients add column if not exists iban text;
alter table crm.clients add column if not exists bic text;
alter table crm.clients add column if not exists bank_name text;

-- 2) Очередь рендера документов (автогенерация счёта/акта/чека + email).
create table if not exists crm.document_outbox (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references crm.billing_documents(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','rendered','failed')),
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  rendered_at timestamptz
);
create index if not exists document_outbox_queue_idx on crm.document_outbox (status, created_at);

-- RLS: только service_role/админы (как email_outbox/telegram_outbox).
alter table crm.document_outbox enable row level security;
drop policy if exists "admins full access" on crm.document_outbox;
create policy "admins full access" on crm.document_outbox for all to authenticated
  using (crm.is_admin()) with check (crm.is_admin());

-- 3) Реквизиты студии структурой (JSON) — единый источник для счёта и акта.
--    Формат: name, short, unp, okpo, address, iban, bank_name, swift,
--      bank_unp, bank_okpo, email, docs_email, phone, director, basis, vat.
insert into crm.app_settings (key, value) values
  ('support.studio_requisites_json', '{"name":"Общество с ограниченной ответственностью «КИНГСГАРДЕН»","short":"ООО «КИНГСГАРДЕН»","unp":"193999293","okpo":"511800215000","address":"220049, г. Минск, ул. Волгоградская, д. 13, каб. 213-155","iban":"BY06ALFA30122J89470010270000","bank_name":"ЗАО «АЛЬФА-БАНК», ул. Сурганова, 43-47, 220013 г.","swift":"ALFABY2X","bank_unp":"101541947","bank_okpo":"37526626","email":"hi@st96.by","docs_email":"support@st96.by","phone":"+375 (29) 954-51-51","director":"Карпов Дмитрий Игоревич (Карпов Д.И.)","basis":"действует на основании устава","vat":"без НДС"}'::jsonb)
on conflict (key) do nothing;

commit;
