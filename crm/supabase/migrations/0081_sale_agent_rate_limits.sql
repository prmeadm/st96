-- 0081_sale_agent_rate_limits.sql
-- Лимиты публичного API Sale AI-агента по IP: минутное и суточное окна.
-- Счётчики атомарно инкрементируются функцией crm.sale_agent_rate_bump;
-- таблица и функция доступны только service_role (как и остальные внутренние таблицы).

create table if not exists crm.sale_agent_rate (
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  scope text not null,
  key text not null,
  bucket timestamptz not null,
  n int not null default 0,
  primary key (agent_id, scope, key, bucket)
);

create index if not exists sale_agent_rate_bucket_idx on crm.sale_agent_rate (bucket);

-- Атомарный инкремент: возвращает новое значение счётчика в окне.
-- Изредка чистит старые окна (старше 2 суток), чтобы таблица не росла бесконечно.
create or replace function crm.sale_agent_rate_bump(
  p_agent_id uuid,
  p_scope text,
  p_key text,
  p_bucket timestamptz
)
returns int
language plpgsql
security definer
set search_path = crm, public
as $$
declare
  v_n int;
begin
  insert into crm.sale_agent_rate(agent_id, scope, key, bucket, n)
  values (p_agent_id, p_scope, p_key, p_bucket, 1)
  on conflict (agent_id, scope, key, bucket)
  do update set n = crm.sale_agent_rate.n + 1
  returning n into v_n;

  if random() < 0.01 then
    delete from crm.sale_agent_rate where bucket < now() - interval '2 days';
  end if;

  return v_n;
end $$;

alter table crm.sale_agent_rate enable row level security;
revoke all on crm.sale_agent_rate from anon, authenticated;
grant all on crm.sale_agent_rate to service_role;

revoke all on function crm.sale_agent_rate_bump(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function crm.sale_agent_rate_bump(uuid, text, text, timestamptz) to service_role;
