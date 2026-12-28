-- 0072: Sale AI-агент — новые цены, кредиты от 0,30 BYN, второй сайт −35%/−25%, годовые лимиты.
-- Цены/кредиты: цена пакета делится на стоимость 1 кредита 0,30 BYN (с учётом скидок она
-- снижается вместе с ценой, поэтому количество кредитов = цена / 0,30):
--   Старт 100 → 333, Базовый 245 → 817, Бизнес 480 → 1 600, Профессиональный 780 → 2 600.
-- На второй сайт (второй агент) — Профессиональный −35%, Бизнес −25%; применяется автоматически.
-- Годовой период (12 месяцев) получает в 12 раз больше кредитов и лимитов.
-- Идемпотентна: повторный запуск безопасен.

begin;

-- 1) Пакеты Sale AI-агента: новые цены, кредиты, лимиты и описания.
update crm.packages p set
  description    = v.d,
  description_en = v.d_en,
  price          = v.price,
  credits        = v.credits,
  requests_limit = v.credits,
  limits         = v.l::jsonb,
  limits_en      = v.l_en::jsonb,
  updated_at     = now()
from (values
  ('agent-start',
   '333 кредита/мес', '333 credits/mo', 100, 333,
   '{"sites":1,"credits":333,"scenarios":"подбор + FAQ","integrations":"парсинг"}',
   '{"sites":1,"credits":333,"scenarios":"matching + FAQ","integrations":"parsing"}'),
  ('agent-basic',
   '817 кредитов/мес', '817 credits/mo', 245, 817,
   '{"sites":1,"credits":817,"scenarios":"+ квиз, лидоген","integrations":"парсинг + фиды"}',
   '{"sites":1,"credits":817,"scenarios":"+ quiz, lead gen","integrations":"parsing + feeds"}'),
  ('agent-professional',
   '2 600 кредитов/мес', '2,600 credits/mo', 780, 2600,
   '{"extra":"A/B, приоритет","sites":1,"credits":2600,"scenarios":"все + upsell + корзина","integrations":"+ API/БД"}',
   '{"extra":"A/B, priority","sites":1,"credits":2600,"scenarios":"all + upsell + cart","integrations":"+ API/DB"}'),
  ('agent-business',
   '1 600 кредитов/мес', '1,600 credits/mo', 480, 1600,
   '{"extra":"white-label, свой бренд","sites":1,"credits":1600,"scenarios":"все + кастомные","integrations":"+ плагин, CRM"}',
   '{"extra":"white-label, own brand","sites":1,"credits":1600,"scenarios":"all + custom","integrations":"+ plugin, CRM"}')
) as v(code, d, d_en, price, credits, l, l_en)
where p.code = v.code and p.kind = 'agent';

-- 2) Новогодняя скидка −27% — на все пакеты Sale AI-агента, включая теперь платный Старт.
update crm.discounts d
   set package_ids = array(select id from crm.packages where code in ('agent-start', 'agent-basic', 'agent-professional', 'agent-business')),
       updated_at = now()
 where d.title = 'Новогодние скидки';

-- 3) package_period_amount: дополнительный процент (скидка второго сайта) складывается с остальными.
drop function if exists crm.package_period_amount(numeric, int, uuid);
create or replace function crm.package_period_amount(p_price numeric, p_months int, p_package_id uuid, p_extra_percent int default 0)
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
          - case when p_months = 12 then 0.2 else 0 end
          - greatest(0, coalesce(p_extra_percent, 0)) / 100.0),
      greatest(0, p_price - coalesce((select max(d.value) from crm.discounts d
          where d.is_active and d.kind = 'amount'
            and d.starts_at <= now() and (d.ends_at is null or d.ends_at > now())
            and (d.scope = 'all' or (d.scope = 'packages' and p_package_id = any(d.package_ids)))), 0))
        * (case when p_months = 12 then 12 else 1 end)
        * greatest(0, 1
          - case when p_months = 12 then 0.2 else 0 end
          - greatest(0, coalesce(p_extra_percent, 0)) / 100.0)
    ), 2)
  end
$fn$;
revoke all on function crm.package_period_amount(numeric, int, uuid, int) from public, anon, authenticated;
grant execute on function crm.package_period_amount(numeric, int, uuid, int) to service_role;

-- 4) Годовой период пакета (12 месяцев) — лимиты и кредиты за весь период, а не за месяц.
create or replace function crm.package_period_scale_annual()
returns trigger
language plpgsql
as $fn$
begin
  if NEW.period_end - NEW.period_start >= interval '6 months' then
    NEW.credits_limit := case when NEW.credits_limit is null then null else NEW.credits_limit * 12 end;
    NEW.requests_limit := case when NEW.requests_limit is null then null else NEW.requests_limit * 12 end;
    NEW.corrections_limit := case when NEW.corrections_limit is null then null else NEW.corrections_limit * 12 end;
    NEW.features_limit := case when NEW.features_limit is null then null else NEW.features_limit * 12 end;
  end if;
  return NEW;
end $fn$;
revoke all on function crm.package_period_scale_annual() from public, anon, authenticated;
grant execute on function crm.package_period_scale_annual() to service_role;
drop trigger if exists package_periods_scale_annual on crm.package_periods;
create trigger package_periods_scale_annual
  before insert on crm.package_periods
  for each row execute function crm.package_period_scale_annual();

-- 5) Автопродление: учитывает скидку второго сайта для Профессионального (−35%) и Бизнеса (−25%).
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
  v_second int;
  v_target_start timestamptz;
begin
  for r in
    select cp.id as project_id, cp.client_id, cp.package_id, pk.title, pk.price, pk.currency, pk.code, pk.kind,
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

    -- Второй сайт: проект — второй (более поздний), если у клиента есть другой активный агент на проекте с более ранним периодом.
    v_second := 0;
    if r.kind = 'agent' and r.code in ('agent-professional', 'agent-business') then
      v_second := case r.code when 'agent-professional' then 35 else 25 end;
      select min(pp.period_start) into v_target_start
        from crm.package_periods pp
        join crm.packages p2 on p2.id = pp.package_id and p2.kind = 'agent'
       where pp.project_id = r.project_id;
      if not exists (
        select 1 from crm.client_projects cp2
        join crm.package_periods pp2 on pp2.project_id = cp2.id
        join crm.packages p2 on p2.id = pp2.package_id and p2.kind = 'agent'
        where cp2.client_id = r.client_id and cp2.id <> r.project_id
          and pp2.status in ('active', 'pending_activation') and pp2.period_end > now()
        group by cp2.id
        having v_target_start is null or min(pp2.period_start) < v_target_start
      ) then
        v_second := 0;
      end if;
    end if;

    v_amount := crm.package_period_amount(r.price, v_months, r.package_id, v_second);

    insert into crm.orders (client_id, project_id, kind, payer_type, amount, currency, buyer, meta, expires_at)
    values (
      r.client_id, r.project_id, 'renewal', coalesce(r.client_kind, 'individual'),
      v_amount, r.currency, '{}'::jsonb,
      jsonb_build_object('source', 'auto_renew', 'renewal', true, 'period_end', r.period_end, 'months', v_months, 'second_site_percent', v_second),
      now() + make_interval(days => coalesce((select nullif(trim(both '"' from value::text), '')::int
        from crm.app_settings where key = 'support.payment_deadline_days'), 5))
    )
    returning id into v_order;

    insert into crm.order_items (order_id, kind, package_id, title, unit_price, quantity, amount, meta, months)
    values (v_order, 'package', r.package_id, case when v_months = 12 then r.title || ' · год' else r.title end,
            v_amount, 1, v_amount, jsonb_build_object('months', v_months, 'second_site_percent', v_second), v_months);

    insert into crm.invoices (client_id, project_id, kind, amount, currency, status, link_or_file)
    values (r.client_id, r.project_id, 'period', v_amount, r.currency, 'sent', 'auto-renewal')
    returning id into v_invoice;

    update crm.orders set invoice_id = v_invoice where id = v_order;

    -- Счёт для юрлица — сразу; PDF выпустит воркер/админ.
    if r.client_kind = 'legal' then
      v_number := crm.next_document_number('СЧ');
      insert into crm.billing_documents (client_id, order_id, invoice_id, kind, number, amount, currency, status, meta)
      values (r.client_id, v_order, v_invoice, 'invoice', v_number, v_amount, r.currency, 'draft', jsonb_build_object('generated', 'auto_renew', 'months', v_months, 'second_site_percent', v_second));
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

commit;
