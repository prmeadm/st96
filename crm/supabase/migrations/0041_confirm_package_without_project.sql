-- 0041_confirm_package_without_project.sql
-- Оплаченный пакет у клиента без проекта не активировался: crm.cabinet_confirm_payment возвращал
-- 'project_required', а crm/server/paymentConfirm.ts в этом случае только помечал заказ оплаченным.
-- Итог: деньги/чек есть, пакета нет (пример в проде: ST-2026-000004, физлицо, 320 BYN, project_id=null).
-- Типовой путь из каталога: клиент регистрируется и сразу выбирает тариф агента — у него ещё 0 проектов.
--
-- Теперь функция сама заводит проект клиента и привязывает заказ, дальше активация идёт обычным путём
-- (package_periods, invoices -> paid_confirmed, акт для юрлица, письма). Физлицо и юрлицо — одинаково.
-- Идемпотентна: fulfilled-заказ возвращает ok сразу; повторный вызов не дублирует проект/период.

begin;

create or replace function crm.cabinet_confirm_payment(p_order_id uuid, p_admin uuid default null)
returns jsonb
language plpgsql security definer set search_path = crm, public as $$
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
    v_end := v_start + interval '1 month';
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
end $$;

revoke all on function crm.cabinet_confirm_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function crm.cabinet_confirm_payment(uuid, uuid) to service_role;

commit;
