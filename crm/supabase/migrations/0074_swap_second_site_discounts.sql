-- 0074: скидка второго сайта — Профессиональный −25%, Бизнес −35% (были перепутаны).
-- Обновляет только crm.create_renewal_orders(): автопродление считает скидку второго сайта
-- по новым процентам. Идемпотентна: повторный запуск безопасен.

begin;

-- Автопродление: учитывает скидку второго сайта для Профессионального (−25%) и Бизнеса (−35%).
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
      v_second := case r.code when 'agent-professional' then 25 else 35 end;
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
