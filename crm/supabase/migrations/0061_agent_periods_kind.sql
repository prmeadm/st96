-- 0061: периоды Sale AI-агента — только пакеты kind='agent'.
--
-- Проблема: баланс, списание кредитов и выбор периода агента искали «активный период проекта»
-- без учёта типа пакета. Почти у каждого клиента проекта есть активный период пакета поддержки
-- («Базовый» и т. п.), и он подменял период агента: карточка продукта показывала чужой пакет,
-- а сообщения списывали кредиты поддержки вместо кредитов агента.
--
-- Идемпотентна: create or replace, повторный запуск безопасен.

begin;

-- ───────── 1. Баланс кредитов агента ─────────
create or replace function crm.sale_agent_balance(p_agent_id uuid)
returns jsonb
language plpgsql security definer set search_path = crm, public as $$
declare
  v_agent crm.sale_agents%rowtype;
  v_period_left int := 0;
  v_period_end timestamptz;
  v_topup_left int := 0;
begin
  select * into v_agent from crm.sale_agents where id = p_agent_id;
  if not found then return jsonb_build_object('error', 'agent_not_found'); end if;

  if v_agent.project_id is not null then
    select coalesce(pp.credits_limit, 0) - coalesce(pp.credits_used, 0), pp.period_end
      into v_period_left, v_period_end
    from crm.package_periods pp
    join crm.packages p on p.id = pp.package_id and p.kind = 'agent'
    where pp.project_id = v_agent.project_id
      and pp.status = 'active'
      and pp.period_end > now()
    order by pp.period_end desc
    limit 1;
    v_period_left := greatest(coalesce(v_period_left, 0), 0);
  end if;

  select coalesce(sum(greatest(t.credits - t.credits_used, 0)), 0) into v_topup_left
  from crm.client_credit_topups t
  where t.client_id = v_agent.client_id
    and (t.project_id is null or t.project_id is not distinct from v_agent.project_id)
    and t.credits_used < t.credits;

  return jsonb_build_object(
    'period_left', v_period_left,
    'topup_left', greatest(coalesce(v_topup_left, 0), 0),
    'total_left', greatest(coalesce(v_period_left, 0), 0) + greatest(coalesce(v_topup_left, 0), 0),
    'period_end', v_period_end
  );
end $$;

-- ───────── 2. Атомарное списание кредитов ─────────
create or replace function crm.sale_agent_charge(p_agent_id uuid, p_credits int default 1)
returns jsonb
language plpgsql security definer set search_path = crm, public as $$
declare
  v_agent crm.sale_agents%rowtype;
  v_need int := greatest(coalesce(p_credits, 1), 1);
  v_period record;
  v_period_left int := 0;
  v_take int := 0;
  v_from_period int := 0;
  v_from_topup int := 0;
  v_remaining int;
  v_topup record;
  v_balance jsonb;
begin
  select * into v_agent from crm.sale_agents where id = p_agent_id;
  if not found then return jsonb_build_object('error', 'agent_not_found'); end if;
  if v_agent.project_id is null then return jsonb_build_object('error', 'project_missing'); end if;

  -- Блокируем активный период пакета агента (пакеты поддержки не считаются).
  select pp.id, pp.credits_limit, pp.credits_used
    into v_period
  from crm.package_periods pp
  join crm.packages p on p.id = pp.package_id and p.kind = 'agent'
  where pp.project_id = v_agent.project_id
    and pp.status = 'active'
    and pp.period_end > now()
  order by pp.period_end desc
  limit 1
  for update of pp;

  if found then
    v_period_left := greatest(coalesce(v_period.credits_limit, 0) - coalesce(v_period.credits_used, 0), 0);
  end if;

  v_balance := crm.sale_agent_balance(p_agent_id);
  if coalesce((v_balance->>'total_left')::int, 0) < v_need then
    return jsonb_build_object('error', 'insufficient_credits', 'balance', v_balance);
  end if;

  -- 1) период агента
  if v_period.id is not null and v_period_left > 0 then
    v_take := least(v_need, v_period_left);
    update crm.package_periods set credits_used = credits_used + v_take where id = v_period.id;
    v_from_period := v_take;
  end if;

  -- 2) докупленные кредиты
  v_remaining := v_need - v_from_period;
  if v_remaining > 0 then
    for v_topup in
      select t.id, t.credits, t.credits_used
      from crm.client_credit_topups t
      where t.client_id = v_agent.client_id
        and (t.project_id is null or t.project_id is not distinct from v_agent.project_id)
        and t.credits_used < t.credits
      order by t.created_at asc, t.id asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, greatest(v_topup.credits - v_topup.credits_used, 0));
      if v_take > 0 then
        update crm.client_credit_topups set credits_used = credits_used + v_take where id = v_topup.id;
        v_remaining := v_remaining - v_take;
        v_from_topup := v_from_topup + v_take;
      end if;
    end loop;
  end if;

  v_balance := crm.sale_agent_balance(p_agent_id);
  return jsonb_build_object(
    'ok', true,
    'charged', v_from_period + v_from_topup,
    'source', case when v_from_period > 0 and v_from_topup > 0 then 'mixed'
                   when v_from_period > 0 then 'period' else 'topup' end,
    'balance', v_balance
  );
end $$;

revoke all on function crm.sale_agent_balance(uuid) from public, anon, authenticated;
revoke all on function crm.sale_agent_charge(uuid, int) from public, anon, authenticated;
grant execute on function crm.sale_agent_balance(uuid) to service_role;
grant execute on function crm.sale_agent_charge(uuid, int) to service_role;

commit;
