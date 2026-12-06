-- 0051: Sale AI-агент как управляемый продукт — экземпляры под каждого клиента,
-- публичные ключи, каналы доставки заявок, учёт кредитов, журнал доставок и техошибки.
--
-- Принципы:
--  1) один клиент → один или несколько проектов (`client_projects`), на каждый сайт — свой
--     экземпляр агента (`sale_agents`); ключ и ресурсы изолированы по агенту;
--  2) все данные, которые видит клиент в кабинете, лежат в `crm` и доступны поддержке в карточке
--     клиента; технические ошибки клиенту не показываются — только в `sale_agent_errors` (админка);
--  3) заявки агента уходят клиенту в его каналы (email / Telegram / его бот / webhook), в ST96
--     не пересылаются;
--  4) кредиты списываются атомарно из активного периода, затем из докупленных кредитов.
--
-- Идемпотентна: колонки/таблицы/функции пересоздаются безопасно.

begin;

-- ───────── 1. Экземпляр агента: ключ, настройки, доставка, секреты, лимиты ─────────
alter table crm.sale_agents add column if not exists public_key text;
alter table crm.sale_agents add column if not exists delivery jsonb not null default '{}'::jsonb;
alter table crm.sale_agents add column if not exists secrets_enc jsonb not null default '{}'::jsonb;
alter table crm.sale_agents add column if not exists limits jsonb not null default '{}'::jsonb;
alter table crm.sale_agents add column if not exists knowledge_text text;
alter table crm.sale_agents add column if not exists last_seen_at timestamptz;
alter table crm.sale_agents add column if not exists paused_reason text;

-- Старые строки (если появятся) получают ключ; новые — default.
update crm.sale_agents
set public_key = 'sa_' || replace(gen_random_uuid()::text, '-', '')
where public_key is null;
alter table crm.sale_agents alter column public_key set default ('sa_' || replace(gen_random_uuid()::text, '-', ''));
alter table crm.sale_agents alter column public_key set not null;

create unique index if not exists sale_agents_public_key_uidx on crm.sale_agents (public_key);
create unique index if not exists sale_agents_project_uidx on crm.sale_agents (project_id) where project_id is not null;
create index if not exists sale_agents_client_created_idx on crm.sale_agents (client_id, created_at desc);

-- ───────── 2. Лид: контакты, согласие, контекст ─────────
-- contact jsonb уже существует (0033): {phone|email|telegram|raw}; contact_text — удобная
-- строковая копия для списков в кабинете и админке.
alter table crm.sale_agent_leads add column if not exists name text;
alter table crm.sale_agent_leads add column if not exists contact_text text;
alter table crm.sale_agent_leads add column if not exists source_page text;
alter table crm.sale_agent_leads add column if not exists utm jsonb not null default '{}'::jsonb;
alter table crm.sale_agent_leads add column if not exists consent_at timestamptz;
create index if not exists sale_agent_leads_client_idx on crm.sale_agent_leads (agent_id, created_at desc);

-- ───────── 3. Диалог: активность и списанные кредиты ─────────
alter table crm.sale_agent_conversations add column if not exists last_message_at timestamptz;
alter table crm.sale_agent_conversations add column if not exists credits_charged int not null default 0;
create index if not exists sale_agent_conversations_visitor_idx
  on crm.sale_agent_conversations (agent_id, visitor_id, last_message_at desc);

-- ───────── 4. Агрегат: диалоги ─────────
alter table crm.sale_agent_usage add column if not exists conversations int not null default 0;
alter table crm.sale_agent_usage add column if not exists credits int not null default 0;

-- ───────── 5. Журнал доставки заявок клиенту ─────────
create table if not exists crm.sale_agent_deliveries (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  lead_id uuid references crm.sale_agent_leads(id) on delete cascade,
  channel text not null check (channel in ('email', 'telegram', 'webhook')),
  target text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists sale_agent_deliveries_updated on crm.sale_agent_deliveries;
create trigger sale_agent_deliveries_updated before update on crm.sale_agent_deliveries
  for each row execute function crm.set_updated_at();
create index if not exists sale_agent_deliveries_lead_idx on crm.sale_agent_deliveries (lead_id, created_at);
create index if not exists sale_agent_deliveries_agent_idx on crm.sale_agent_deliveries (agent_id, status, created_at desc);

-- ───────── 6. Технические ошибки (только админка, клиенту не показываем) ─────────
create table if not exists crm.sale_agent_errors (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'error' check (level in ('info', 'warning', 'error')),
  scope text not null,
  code text,
  message text,
  client_id uuid references crm.clients(id) on delete set null,
  agent_id uuid references crm.sale_agents(id) on delete set null,
  lead_id uuid references crm.sale_agent_leads(id) on delete set null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sale_agent_errors_created_idx on crm.sale_agent_errors (created_at desc);
create index if not exists sale_agent_errors_client_idx on crm.sale_agent_errors (client_id, created_at desc);
create index if not exists sale_agent_errors_agent_idx on crm.sale_agent_errors (agent_id, created_at desc);
create index if not exists sale_agent_errors_scope_idx on crm.sale_agent_errors (scope, code, created_at desc);

-- ───────── 7. Баланс кредитов агента ─────────
-- Период (пакет) + докупленные кредиты, привязанные к проекту агента или общие для клиента.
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

-- ───────── 8. Атомарное списание кредитов ─────────
-- Сначала активный период, затем докупленные кредиты (FIFO по дате покупки).
-- Возвращает {'ok':true,'charged':N,'source':'period'|'topup'|'mixed','balance':{...}}
-- или {'error':'insufficient_credits','balance':{...}} без частичного списания.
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

  -- Блокируем активный период.
  select pp.id, pp.credits_limit, pp.credits_used
    into v_period
  from crm.package_periods pp
  where pp.project_id = v_agent.project_id
    and pp.status = 'active'
    and pp.period_end > now()
  order by pp.period_end desc
  limit 1
  for update;

  if found then
    v_period_left := greatest(coalesce(v_period.credits_limit, 0) - coalesce(v_period.credits_used, 0), 0);
  end if;

  v_balance := crm.sale_agent_balance(p_agent_id);
  if coalesce((v_balance->>'total_left')::int, 0) < v_need then
    return jsonb_build_object('error', 'insufficient_credits', 'balance', v_balance);
  end if;

  -- 1) период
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

-- ───────── 9. Автопровижининг агента по оплаченному пакету ─────────
-- Идемпотентно: если у проекта уже есть агент — вернуть его. Создаём только когда у проекта
-- есть активный/ожидающий период пакета kind='agent'.
create or replace function crm.sale_agent_provision(p_project_id uuid)
returns uuid
language plpgsql security definer set search_path = crm, public as $$
declare
  v_client uuid;
  v_agent uuid;
begin
  select cp.client_id into v_client from crm.client_projects cp where cp.id = p_project_id;
  if v_client is null then return null; end if;

  select sa.id into v_agent from crm.sale_agents sa
  where sa.project_id = p_project_id
  order by sa.created_at asc
  limit 1;
  if v_agent is not null then return v_agent; end if;

  if not exists (
    select 1
    from crm.package_periods pp
    join crm.packages p on p.id = pp.package_id
    where pp.project_id = p_project_id
      and pp.status in ('active', 'pending_activation')
      and p.kind = 'agent'
  ) then
    return null;
  end if;

  insert into crm.sale_agents (client_id, project_id, name, status)
  values (v_client, p_project_id, 'Sale AI-агент', 'draft')
  returning id into v_agent;
  return v_agent;
end $$;

-- ───────── 10. Доступ: только service_role ─────────
alter table crm.sale_agent_deliveries enable row level security;
alter table crm.sale_agent_errors enable row level security;
revoke all on crm.sale_agent_deliveries, crm.sale_agent_errors from anon, authenticated;
grant all on crm.sale_agent_deliveries, crm.sale_agent_errors to service_role;

revoke all on function crm.sale_agent_balance(uuid) from public, anon, authenticated;
revoke all on function crm.sale_agent_charge(uuid, int) from public, anon, authenticated;
revoke all on function crm.sale_agent_provision(uuid) from public, anon, authenticated;
grant execute on function crm.sale_agent_balance(uuid) to service_role;
grant execute on function crm.sale_agent_charge(uuid, int) to service_role;
grant execute on function crm.sale_agent_provision(uuid) to service_role;

commit;
