-- 0059: аудит акцепта публичной оферты.
-- Версия оферты пишется в заказ при оформлении и в crm.offer_acceptances:
--   source='checkout' — клиент оформил заказ (принял оферту),
--   source='payment'  — заказ перешёл в paid/fulfilled (акцепт оплатой).
-- Идемпотентна.

begin;

alter table crm.orders add column if not exists offer_version text;

create table if not exists crm.offer_acceptances (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references crm.clients(id) on delete cascade,
  order_id uuid references crm.orders(id) on delete set null,
  offer_version text not null,
  payer_type text not null default 'individual',
  source text not null default 'checkout',
  accepted_at timestamptz not null default now(),
  ip text,
  user_agent text
);

create index if not exists offer_acceptances_client_idx on crm.offer_acceptances (client_id, accepted_at desc);
create unique index if not exists offer_acceptances_uidx
  on crm.offer_acceptances (order_id, offer_version, source)
  where order_id is not null;

alter table crm.offer_acceptances enable row level security;
drop policy if exists "admins full access" on crm.offer_acceptances;
create policy "admins full access" on crm.offer_acceptances for all to authenticated
  using (crm.is_admin()) with check (crm.is_admin());

create or replace function crm.log_offer_acceptance() returns trigger
language plpgsql security definer set search_path = crm, public as $$
declare
  v text := coalesce(nullif(new.offer_version, ''), '2026-12-06');
begin
  if new.status in ('paid', 'fulfilled') and new.status is distinct from old.status then
    if not exists (
      select 1 from crm.offer_acceptances
      where order_id = new.id and offer_version = v and source = 'payment'
    ) then
      insert into crm.offer_acceptances (client_id, order_id, offer_version, payer_type, source, accepted_at)
      values (new.client_id, new.id, v, coalesce(new.payer_type, 'individual'), 'payment', now());
    end if;
  end if;
  return new;
end $$;

drop trigger if exists orders_log_offer_acceptance on crm.orders;
create trigger orders_log_offer_acceptance
after update of status on crm.orders
for each row execute function crm.log_offer_acceptance();

commit;
