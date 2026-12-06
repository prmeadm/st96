-- 0054: Подтверждение оплаты по каждой позиции заказа (несколько проектов).
-- Добавляет order_items.period_id (идемпотентность) и переписывает
-- cabinet_confirm_payment / cabinet_void_order на per-line обработку.
-- Идемпотентна: повторный запуск безопасен.

begin;

-- 1) Период, созданный для конкретной позиции заказа (идемпотентность подтверждения).
alter table crm.order_items
  add column if not exists period_id uuid references crm.package_periods(id) on delete set null;

-- 2) Подтверждение оплаты: каждая позиция пакета активирует свой период для своего проекта.
CREATE OR REPLACE FUNCTION crm.cabinet_confirm_payment(p_order_id uuid, p_admin uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'crm', 'public'
AS $function$
declare
  v_order crm.orders%rowtype;
  v_pkg crm.packages%rowtype;
  v_item record;
  v_client crm.clients%rowtype;
  v_period uuid;
  v_first_period uuid := null;
  v_current_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_number text;
  v_exists int;
  v_items int;
  v_project uuid;
  v_project_created boolean := false;
  v_period_ids uuid[] := '{}';
  v_project_ids uuid[] := '{}';
begin
  select * into v_order from crm.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_order.status = 'fulfilled' then return jsonb_build_object('ok', true, 'idempotent', true); end if;
  if v_order.status not in ('pending_payment', 'paid') then
    return jsonb_build_object('error', 'order_cannot_be_confirmed');
  end if;

  if v_order.invoice_id is null then return jsonb_build_object('error', 'invoice_missing'); end if;
  select count(*) into v_items from crm.order_items where order_id = v_order.id;
  if v_items = 0 then return jsonb_build_object('error', 'items_missing'); end if;

  update crm.orders set status = 'paid', paid_at = now() where id = v_order.id;

  -- Пакеты: по каждой позиции — свой период для своего проекта.
  for v_item in select * from crm.order_items where order_id = v_order.id and kind = 'package' loop
    v_project := coalesce(v_item.project_id, v_order.project_id);
    if v_project is null then
      insert into crm.client_projects (client_id, title, status)
      values (v_order.client_id, 'Мой проект', 'active')
      returning id into v_project;
      v_project_created := true;
      update crm.order_items set project_id = v_project where id = v_item.id;
      update crm.orders set project_id = v_project where id = v_order.id and project_id is null;
    end if;

    -- Идемпотентность: период уже создан для этой позиции.
    if v_item.period_id is not null then
      v_first_period := coalesce(v_first_period, v_item.period_id);
      v_period_ids := array_append(v_period_ids, v_item.period_id);
      v_project_ids := array_append(v_project_ids, v_project);
      continue;
    end if;

    select * into v_pkg from crm.packages where id = v_item.package_id;
    if not found then return jsonb_build_object('error', 'package_not_found'); end if;

    select max(period_end) into v_current_end from crm.package_periods
    where project_id = v_project and status in ('active', 'pending_activation');

    v_start := coalesce(v_current_end, now());
    v_end := v_start + make_interval(months => coalesce(v_item.months, 1));
    insert into crm.package_periods (
      project_id, package_id, period_start, period_end, status,
      credits_limit, corrections_limit, features_limit, requests_limit
    ) values (
      v_project, v_item.package_id, v_start, v_end,
      case when v_current_end is not null and v_current_end > now() then 'pending_activation' else 'active' end,
      v_pkg.credits, v_pkg.corrections_limit, v_pkg.features_limit, v_pkg.requests_limit
    ) returning id into v_period;

    update crm.order_items set period_id = v_period where id = v_item.id;
    update crm.client_projects set package_id = v_item.package_id where id = v_project;

    v_first_period := coalesce(v_first_period, v_period);
    v_period_ids := array_append(v_period_ids, v_period);
    v_project_ids := array_append(v_project_ids, v_project);
  end loop;

  -- Докупки: per-line project_id (или проект заказа).
  for v_item in select * from crm.order_items where order_id = v_order.id and kind = 'topup' loop
    if v_item.credits is not null and v_item.credits > 0 then
      v_project := coalesce(v_item.project_id, v_order.project_id, (v_item.meta->>'project_id')::uuid);
      select count(*) into v_exists from crm.client_credit_topups
      where order_id = v_order.id and credits = v_item.credits
        and project_id is not distinct from v_project;
      if v_exists = 0 then
        insert into crm.client_credit_topups (client_id, project_id, order_id, credits)
        values (v_order.client_id, v_project, v_order.id, v_item.credits);
      end if;
    end if;
  end loop;

  update crm.orders set period_id = coalesce(period_id, v_first_period) where id = v_order.id;

  update crm.invoices
  set status = 'paid_confirmed', confirmed_at = now(), confirmed_by = p_admin,
      period_id = coalesce(period_id, v_first_period)
  where id = v_order.invoice_id;

  if v_order.payer_type = 'legal' then
    if not exists (select 1 from crm.billing_documents where order_id = v_order.id and kind = 'act') then
      v_number := crm.next_document_number('АКТ');
      insert into crm.billing_documents (
        client_id, order_id, invoice_id, period_id, kind, number, amount, currency, status, created_by, meta
      ) values (
        v_order.client_id, v_order.id, v_order.invoice_id, v_first_period, 'act', v_number,
        v_order.amount, v_order.currency, 'draft', p_admin,
        jsonb_build_object('payer_type', 'legal', 'generated', 'payment_confirm')
      );
    end if;
  end if;

  select * into v_client from crm.clients where id = v_order.client_id;
  if not exists (select 1 from crm.email_outbox where template = 'paid' and payload->>'order_id' = v_order.id::text) then
    insert into crm.email_outbox (client_id, to_email, template, status, payload)
    values (v_order.client_id, v_client.email, 'paid',
      case when v_client.email is null then 'skipped' else 'queued' end,
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.number, 'amount', v_order.amount, 'currency', v_order.currency));
  end if;
  if v_client.tg_user_id is not null and not exists (select 1 from crm.telegram_outbox where template = 'paid' and payload->>'order_id' = v_order.id::text) then
    insert into crm.telegram_outbox (client_id, tg_user_id, template, payload)
    values (v_order.client_id, v_client.tg_user_id, 'paid',
      jsonb_build_object('order_id', v_order.id, 'order_number', v_order.number, 'amount', v_order.amount, 'currency', v_order.currency));
  end if;

  update crm.orders set status = 'fulfilled', fulfilled_at = now() where id = v_order.id;

  insert into crm.audit_log (admin_id, action, entity, entity_id, data)
  values (p_admin, 'cabinet.confirm_payment', 'order', v_order.id::text,
    jsonb_build_object('number', v_order.number, 'amount', v_order.amount,
                       'period_ids', to_jsonb(v_period_ids), 'project_ids', to_jsonb(v_project_ids),
                       'project_created', v_project_created));

  return jsonb_build_object('ok', true, 'period_ids', to_jsonb(v_period_ids),
                            'project_ids', to_jsonb(v_project_ids), 'project_created', v_project_created);
end $function$;

-- 3) Аннулирование: откатываем все периоды/докупки по позициям.
CREATE OR REPLACE FUNCTION crm.cabinet_void_order(p_order_id uuid, p_admin uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'crm', 'public'
AS $function$
declare
  v_order crm.orders%rowtype;
  v_item record;
  v_period crm.package_periods%rowtype;
begin
  select * into v_order from crm.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_order.status = 'fulfilled' then return jsonb_build_object('error', 'fulfilled_order'); end if;

  update crm.orders set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now()) where id = v_order.id;

  delete from crm.client_credit_topups where order_id = v_order.id;

  for v_item in select * from crm.order_items where order_id = v_order.id and period_id is not null loop
    select * into v_period from crm.package_periods where id = v_item.period_id;
    if found then
      if v_period.status = 'pending_activation' then
        delete from crm.package_periods where id = v_period.id;
      else
        update crm.package_periods set status = 'expired' where id = v_period.id;
      end if;
    end if;
    update crm.order_items set period_id = null where id = v_item.id;
  end loop;

  -- Наследие: период на самом заказе (старые заказы до per-line).
  if v_order.period_id is not null and not exists (
    select 1 from crm.order_items where order_id = v_order.id and period_id = v_order.period_id
  ) then
    select * into v_period from crm.package_periods where id = v_order.period_id;
    if found then
      if v_period.status = 'pending_activation' then
        delete from crm.package_periods where id = v_period.id;
      else
        update crm.package_periods set status = 'expired' where id = v_period.id;
      end if;
    end if;
  end if;
  update crm.orders set period_id = null where id = v_order.id;

  update crm.billing_documents set status = 'void' where order_id = v_order.id;
  if v_order.invoice_id is not null then
    update crm.invoices set status = 'cancelled' where id = v_order.invoice_id;
  end if;
  delete from crm.email_outbox where payload->>'order_id' = v_order.id::text;
  delete from crm.telegram_outbox where payload->>'order_id' = v_order.id::text;

  insert into crm.audit_log (admin_id, action, entity, entity_id, data)
  values (p_admin, 'cabinet.void_order', 'order', v_order.id::text,
    jsonb_build_object('number', v_order.number, 'amount', v_order.amount));

  return jsonb_build_object('ok', true);
end $function$;

revoke all on function crm.cabinet_confirm_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function crm.cabinet_void_order(uuid, uuid) from public, anon, authenticated;
grant execute on function crm.cabinet_confirm_payment(uuid, uuid) to service_role;
grant execute on function crm.cabinet_void_order(uuid, uuid) to service_role;

commit;
