-- 0035_payments.sql
-- Платежи интернет-эквайринга: регистрация заказа в банке, ссылка на оплату, статус.
-- Суммы — в минорных единицах (копейки), чтобы не терять точность.
-- Доступ только service_role: RLS включён без политик, anon/authenticated отозваны.

begin;

create table if not exists crm.payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references crm.clients(id) on delete set null,
  order_id uuid references crm.orders(id) on delete set null,
  provider text not null default 'alfabank',
  mode text not null default 'test' check (mode in ('test', 'live')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'BYN',
  description text,
  status text not null default 'created'
    check (status in ('created', 'registered', 'paid', 'failed', 'canceled', 'refunded')),
  md_order_id text,
  form_url text,
  bank_status smallint,
  error_code text,
  error_message text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  raw jsonb not null default '{}'::jsonb
);

create index if not exists payments_client_idx on crm.payments (client_id, created_at desc);
create unique index if not exists payments_md_order_idx on crm.payments (md_order_id) where md_order_id is not null;
create unique index if not exists payments_idem_idx on crm.payments (idempotency_key) where idempotency_key is not null;

revoke all on crm.payments from anon, authenticated;
alter table crm.payments enable row level security;

commit;