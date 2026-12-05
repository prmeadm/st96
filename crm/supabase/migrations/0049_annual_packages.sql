-- 0049: годовая оплата пакетов — период в месяцах и скидка 20 процентов.
-- Корзина и заказ хранят months (1 — месяц, 12 — год): цена пакета = месячная × months,
-- при 12 месяцах — ×0,8. Подтверждение оплаты продлевает период на months месяцев,
-- автопродление сохраняет годовой период.
--
-- Идемпотентна: колонки и индекс создаются с if not exists, функции пересоздаются.

begin;

-- 1) Период пакета в корзине и заказе.
alter table crm.cart_items add column if not exists months int not null default 1;
alter table crm.cart_items drop constraint if exists cart_items_months_check;
alter table crm.cart_items add constraint cart_items_months_check check (months in (1, 12));

alter table crm.order_items add column if not exists months int not null default 1;
alter table crm.order_items drop constraint if exists order_items_months_check;
alter table crm.order_items add constraint order_items_months_check check (months in (1, 12));

-- 2) В корзине может быть и месячный, и годовой вариант одного пакета.
drop index if exists crm.cart_items_package_uidx;
create unique index if not exists cart_items_package_uidx
  on crm.cart_items (client_id, package_id, months) where kind = 'package';

-- 3) Подтверждение оплаты: период = months месяцев из позиции заказа.

CREATE OR REPLACE FUNCTION crm.cabinet_confirm_payment(p_order_id uuid, p_admin uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'crm', 'public'
AS $function$
declare
  v_order crm.orders%rowtype;
  v_pkg crm.packages%rowtype;
  v_item record;
  v_client crm.clients%rowtype;
  v_period uuid;
  v_current_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_number text;
  v_exists int;
  v_items int;
  v_has_package boolean := false;
  v_project uuid;
  v_project_created boolean := false;
begin
  select * into v_order from crm.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_order.status = 'fulfilled' then return jsonb_build_object('ok', true, 'idempotent', true); end if;
  if v_order.status not in ('pending_payment', 'paid') then
    return jsonb_build_object('error', 'order_cannot_be_confirmed');
  end if;

  -- Preconditions до любых записей.
  if v_order.invoice_id is null then return jsonb_build_object('error', 'invoice_missing'); end if;
  select count(*) into v_items from crm.order_items where order_id = v_order.id;
  if v_items = 0 then return jsonb_build_object('error', 'items_missing'); end if;

  select * into v_item from crm.order_items
  where order_id = v_order.id and kind = 'package' limit 1;
  if found then
    v_has_package := true;
    -- Пакет без проекта: клиент ещё не завёл сайт (типовой вход из каталога). Заводим проект и
    -- привязываем заказ, иначе период некуда активировать и оплаченный заказ зависает.
    if v_order.project_id is null then
      insert into crm.client_projects (client_id, title, status)
      values (v_order.client_id, 'Мой проект', 'active')
      returning id into v_project;
      v_project_created := true;
      update crm.orders set project_id = v_project where id = v_order.id;
      v_order.project_id := v_project;
    end if;
    select * into v_pkg from crm.packages where id = v_item.package_id;
    if not found then return jsonb_build_object('error', 'package_not_found'); end if;
    if v_order.period_id is null then
      select max(period_end) into v_current_end from crm.package_periods
      where project_id = v_order.project_id and status = 'active';
    end if;
  end if;

  update crm.orders set status = 'paid', paid_at = now() where id = v_order.id;

  if v_has_package and v_order.period_id is null then
    v_start := coalesce(v_current_end, now());
    v_end := v_start + make_interval(months => coalesce(v_item.months, 1));
    insert into crm.package_periods (
      project_id, package_id, period_start, period_end, status,
      credits_limit, corrections_limit, features_limit, requests_limit
    ) values (
      v_order.project_id, v_item.package_id, v_start, v_end,
      case when v_current_end is not null and v_current_end > now() then 'pending_activation' else 'active' end,
      v_pkg.credits, v_pkg.corrections_limit, v_pkg.features_limit, v_pkg.requests_limit
    ) returning id into v_period;
    update crm.orders set period_id = v_period where id = v_order.id;
    update crm.client_projects set package_id = v_item.package_id where id = v_order.project_id;
  else
    v_period := v_order.period_id;
  end if;

  for v_item in select * from crm.order_items where order_id = v_order.id and kind = 'topup' loop
    if v_item.credits is not null and v_item.credits > 0 then
      select count(*) into v_exists from crm.client_credit_topups
      where order_id = v_order.id and credits = v_item.credits
        and project_id is not distinct from coalesce(v_item.meta->>'project_id', v_order.project_id)::uuid;
      if v_exists = 0 then
        insert into crm.client_credit_topups (client_id, project_id, order_id, credits)
        values (v_order.client_id, coalesce(v_item.meta->>'project_id', v_order.project_id)::uuid, v_order.id, v_item.credits);
      end if;
    end if;
  end loop;

  update crm.invoices
  set status = 'paid_confirmed', confirmed_at = now(), confirmed_by = p_admin, period_id = v_period
  where id = v_order.invoice_id;

  if v_order.payer_type = 'legal' then
    if not exists (select 1 from crm.billing_documents where order_id = v_order.id and kind = 'act') then
      v_number := crm.next_document_number('АКТ');
      insert into crm.billing_documents (
        client_id, order_id, invoice_id, period_id, kind, number, amount, currency, status, created_by, meta
      ) values (
        v_order.client_id, v_order.id, v_order.invoice_id, v_period, 'act', v_number,
        v_order.amount, v_order.currency, 'draft', p_admin,
        jsonb_build_object('payer_type', 'legal', 'generated', 'payment_confirm')
      );
    end if;
  end if;

  select * into v_client from crm.clients where id = v_order.client_id;
  if not exists (
    select 1 from crm.email_outbox
    where template = 'paid' and payload->>'order_id' = v_order.id::text
  ) then
    insert into crm.email_outbox (client_id, to_email, template, status, payload)
    values (
      v_order.client_id, v_client.email, 'paid',
      case when v_client.email is null then 'skipped' else 'queued' end,
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.number, 'amount', v_order.amount, 'currency', v_order.currency)
    );
  end if;
  if v_client.tg_user_id is not null and not exists (
    select 1 from crm.telegram_outbox
    where template = 'paid' and payload->>'order_id' = v_order.id::text
  ) then
    insert into crm.telegram_outbox (client_id, tg_user_id, template, payload)
    values (v_order.client_id, v_client.tg_user_id, 'paid',
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.number, 'amount', v_order.amount, 'currency', v_order.currency));
  end if;

  update crm.orders set status = 'fulfilled', fulfilled_at = now() where id = v_order.id;

  insert into crm.audit_log (admin_id, action, entity, entity_id, data)
  values (p_admin, 'cabinet.confirm_payment', 'order', v_order.id::text,
    jsonb_build_object('number', v_order.number, 'amount', v_order.amount, 'period_id', v_period,
                       'project_id', v_order.project_id, 'project_created', v_project_created));

  return jsonb_build_object('ok', true, 'project_id', v_order.project_id,
                            'period_id', v_period, 'project_created', v_project_created);
end $function$;

-- 4) Автопродление: годовой период продлевается на год со скидкой.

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
      and p.period_end between now() + interval '7 days' and now() + interval '8 days'
      and not exists (
        select 1 from crm.orders o
        where o.project_id = cp.id
          and (o.status = 'pending_payment' or (o.kind = 'renewal' and o.status = 'paid'))
      )
  loop
    -- Годовой период продлевается на год со скидкой 20 процентов, месячный — на месяц по обычной цене.
    v_months := case when (r.period_end - r.period_start) > interval '6 months' then 12 else 1 end;
    v_amount := round(r.price * v_months * (case when v_months = 12 then 0.8 else 1 end), 2);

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

commit;
