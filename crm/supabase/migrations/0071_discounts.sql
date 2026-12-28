-- 0071: Скидки и акции (Маркетинг → Скидки), применение на сайте и в биллинге.
-- Скидка: процент или сумма, действует в даты starts_at..ends_at (ends_at null — бессрочно),
-- на выбранные пакеты (scope='packages'), товары/услуги каталога (scope='catalog') или всё (scope='all').
-- Годовая скидка пакетов 20% складывается с процентной скидкой.
-- Идемпотентна: повторный запуск безопасен.

begin;

create table if not exists crm.discounts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('percent', 'amount')),
  value numeric(12, 2) not null check (value > 0),
  scope text not null default 'packages' check (scope in ('all', 'packages', 'catalog')),
  package_ids uuid[] not null default '{}',
  catalog_item_ids uuid[] not null default '{}',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists discounts_active_idx on crm.discounts (is_active, starts_at, ends_at);
drop trigger if exists discounts_updated on crm.discounts;
create trigger discounts_updated before update on crm.discounts for each row execute function crm.set_updated_at();

alter table crm.discounts enable row level security;
drop policy if exists "admins full access" on crm.discounts;
create policy "admins full access" on crm.discounts for all to authenticated
  using (crm.is_admin()) with check (crm.is_admin());
grant all on crm.discounts to service_role;

-- Цена пакета за период (1 или 12 месяцев) с учётом активных скидок — SQL-зеркало crm/shared/discounts.ts.
create or replace function crm.package_period_amount(p_price numeric, p_months int, p_package_id uuid)
returns numeric
language sql
stable
as $fn$
  select case
    when p_price is null or p_price <= 0 then p_price
    else round(least(
      p_price * (case when p_months = 12 then 12 else 1 end)
        * greatest(0, 1
          - coalesce((select max(d.value) from crm.discounts d
              where d.is_active and d.kind = 'percent'
                and d.starts_at <= now() and (d.ends_at is null or d.ends_at > now())
                and (d.scope = 'all' or (d.scope = 'packages' and p_package_id = any(d.package_ids)))), 0) / 100
          - case when p_months = 12 then 0.2 else 0 end),
      greatest(0, p_price - coalesce((select max(d.value) from crm.discounts d
          where d.is_active and d.kind = 'amount'
            and d.starts_at <= now() and (d.ends_at is null or d.ends_at > now())
            and (d.scope = 'all' or (d.scope = 'packages' and p_package_id = any(d.package_ids)))), 0))
        * (case when p_months = 12 then 12 else 1 end)
        * (case when p_months = 12 then 0.8 else 1 end)
    ), 2)
  end
$fn$;
revoke all on function crm.package_period_amount(numeric, int, uuid) from public, anon, authenticated;
grant execute on function crm.package_period_amount(numeric, int, uuid) to service_role;

-- Автопродление: сумма заказа считается с учётом активных скидок.
CREATE OR REPLACE FUNCTION crm.create_renewal_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'crm', 'public'
AS $function$
declare
  r record;
  v_order uuid;
  v_invoice uuid;
  v_count int := 0;
  v_number text;
  v_months int;
  v_amount numeric;
begin
  for r in
    select cp.id as project_id, cp.client_id, cp.package_id, pk.title, pk.price, pk.currency,
           c.client_kind, p.period_end, p.period_start
    from crm.client_projects cp
    join crm.clients c on c.id = cp.client_id
    join crm.packages pk on pk.id = cp.package_id
    join lateral (
      select period_end, period_start from crm.package_periods
      where project_id = cp.id and status = 'active'
      order by period_end desc limit 1
    ) p on true
    where cp.auto_renew = true
      and cp.status = 'active'
      and pk.price is not null
      and p.period_end > now() + interval '7 days'
      and p.period_end < now() + interval '30 days'
      and not exists (
        select 1 from crm.orders o
        where o.project_id = cp.id
          and (o.status = 'pending_payment' or (o.kind = 'renewal' and o.status = 'paid'))
      )
  loop
    -- Годовой период продлевается на год со скидкой 20 процентов, месячный — на месяц; активные скидки применяются сверху.
    v_months := case when (r.period_end - r.period_start) > interval '6 months' then 12 else 1 end;
    v_amount := crm.package_period_amount(r.price, v_months, r.package_id);

    insert into crm.orders (client_id, project_id, kind, payer_type, amount, currency, buyer, meta, expires_at)
    values (
      r.client_id, r.project_id, 'renewal', coalesce(r.client_kind, 'individual'),
      v_amount, r.currency, '{}'::jsonb,
      jsonb_build_object('source', 'auto_renew', 'renewal', true, 'period_end', r.period_end, 'months', v_months),
      now() + make_interval(days => coalesce((select nullif(trim(both '"' from value::text), '')::int
        from crm.app_settings where key = 'support.payment_deadline_days'), 5))
    )
    returning id into v_order;

    insert into crm.order_items (order_id, kind, package_id, title, unit_price, quantity, amount, meta, months)
    values (v_order, 'package', r.package_id, case when v_months = 12 then r.title || ' · год' else r.title end,
            v_amount, 1, v_amount, jsonb_build_object('months', v_months), v_months);

    insert into crm.invoices (client_id, project_id, kind, amount, currency, status, link_or_file)
    values (r.client_id, r.project_id, 'period', v_amount, r.currency, 'sent', 'auto-renewal')
    returning id into v_invoice;

    update crm.orders set invoice_id = v_invoice where id = v_order;

    -- Счёт для юрлица — сразу; PDF выпустит воркер/админ.
    if r.client_kind = 'legal' then
      v_number := crm.next_document_number('СЧ');
      insert into crm.billing_documents (client_id, order_id, invoice_id, kind, number, amount, currency, status, meta)
      values (r.client_id, v_order, v_invoice, 'invoice', v_number, v_amount, r.currency, 'draft', jsonb_build_object('generated', 'auto_renew', 'months', v_months));
    end if;

    insert into crm.email_outbox (client_id, to_email, template, status, payload)
    select r.client_id, c.email, 'renewal_soon',
           case when c.email is null then 'skipped' else 'queued' end,
           jsonb_build_object('order_id', v_order, 'project_id', r.project_id, 'amount', v_amount, 'months', v_months)
    from crm.clients c where c.id = r.client_id;

    insert into crm.telegram_outbox (client_id, tg_user_id, template, payload)
    select r.client_id, c.tg_user_id, 'renewal_soon',
           jsonb_build_object('order_id', v_order, 'project_id', r.project_id, 'amount', v_amount, 'months', v_months)
    from crm.clients c
    where c.id = r.client_id and c.tg_user_id is not null;

    v_count := v_count + 1;
  end loop;
  return v_count;
end $function$;

revoke all on function crm.create_renewal_orders() from public, anon, authenticated;
grant execute on function crm.create_renewal_orders() to service_role;

-- Карточка новогодней акции: −27% на пакеты Sale AI-агента, до 13 января 2027 (включительно, UTC+3).
insert into crm.discounts (title, kind, value, scope, package_ids, starts_at, ends_at, is_active)
select 'Новогодние скидки', 'percent', 27, 'packages',
       array(select id from crm.packages where code in ('agent-basic', 'agent-professional', 'agent-business')),
       now(), '2027-01-13T23:59:59+03:00'::timestamptz, true
where not exists (select 1 from crm.discounts where title = 'Новогодние скидки');

commit;
