-- 0062_sale_agent_db_sources.sql
-- Подключение каталога из базы данных сайта клиента (режим catalog.mode='database').
-- Настраивает ТОЛЬКО технический специалист ST96 в Rust-панели; в кабинет клиента
-- реквизиты не отдаются (RLS + revoke, доступ у service_role).
--
-- Пароль хранится в этой таблице в открытом виде: доступ к ней есть только у
-- service_role (панель/сервер), клиентские роли не читают. Техспециалист должен
-- выдавать read-only пользователя БД с ограничением по таблицам.

begin;

create table if not exists crm.sale_agent_db_sources (
  agent_id uuid primary key references crm.sale_agents(id) on delete cascade,
  host text not null,
  port int not null default 5432 check (port between 1 and 65535),
  database_name text not null,
  username text not null,
  password text not null,
  sslmode text not null default 'require' check (sslmode in ('disable', 'prefer', 'require')),
  query text not null,
  mapping jsonb not null default '{}'::jsonb,
  last_sync_at timestamptz,
  sync_status text not null default 'idle' check (sync_status in ('idle', 'running', 'ok', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists sale_agent_db_sources_updated on crm.sale_agent_db_sources;
create trigger sale_agent_db_sources_updated before update on crm.sale_agent_db_sources
  for each row execute function crm.set_updated_at();

alter table crm.sale_agent_db_sources enable row level security;
revoke all on crm.sale_agent_db_sources from anon, authenticated;
grant all on crm.sale_agent_db_sources to service_role;

commit;
