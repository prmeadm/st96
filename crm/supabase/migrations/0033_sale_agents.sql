-- 0033_sale_agents.sql
-- Sale AI-агент: таблицы, индексы, RLS и packages.kind.
-- Фундамент реализации docs/SALE-AGENT-SPEC.md (пункт 2 плана владельца).
--
-- Доступ ТОЛЬКО серверу (service_role): клиент и админ работают через серверный API
-- (/api/sale-agent, /api/sale-agent-admin). Это согласуется с SECURITY.md (0031): даже
-- до её применения новые таблицы закрыты для anon/authenticated (RLS + revoke).
-- Владелец применяет миграцию вручную в Supabase SQL Editor.

begin;

-- 1) packages.kind — разделяет пакеты поддержки и пакеты агента
alter table crm.packages
  add column if not exists kind text not null default 'support'
  check (kind in ('support', 'agent'));

-- 2) агент
create table if not exists crm.sale_agents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references crm.clients(id) on delete cascade,
  project_id uuid references crm.client_projects(id) on delete set null,
  name text not null default 'AI-агент',
  site_url text,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'error')),
  config jsonb not null default '{}'::jsonb,
  plan_code text,
  auto_renew boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists sale_agents_updated on crm.sale_agents;
create trigger sale_agents_updated before update on crm.sale_agents
  for each row execute function crm.set_updated_at();

-- 3) коннекторы знаний (источник каталога)
create table if not exists crm.sale_agent_connectors (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  type text not null check (type in ('parse', 'feed', 'api', 'db', 'plugin', 'manual')),
  config jsonb not null default '{}'::jsonb,
  last_sync_at timestamptz,
  sync_status text not null default 'idle' check (sync_status in ('idle', 'running', 'ok', 'error')),
  sync_error text,
  created_at timestamptz not null default now()
);

-- 4) нормализованный каталог знаний
create table if not exists crm.sale_agent_knowledge (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  connector_id uuid references crm.sale_agent_connectors(id) on delete set null,
  kind text not null check (kind in ('product', 'service', 'faq', 'page')),
  external_id text,
  title text not null,
  description text,
  price numeric(12, 2),
  currency text default 'BYN',
  image_url text,
  url text,
  availability text,
  category text,
  attrs jsonb not null default '{}'::jsonb,
  version int not null default 1,
  active boolean not null default true,
  changed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 5) диалоги
create table if not exists crm.sale_agent_conversations (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  visitor_id text,
  source_page text,
  utm jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome text,
  messages_count int not null default 0
);

-- 6) сообщения
create table if not exists crm.sale_agent_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references crm.sale_agent_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  text text,
  kind text not null default 'text' check (kind in ('text', 'product', 'cta', 'form', 'system')),
  meta jsonb not null default '{}'::jsonb,
  tokens int,
  created_at timestamptz not null default now()
);

-- 7) лиды
create table if not exists crm.sale_agent_leads (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  conversation_id uuid references crm.sale_agent_conversations(id) on delete set null,
  contact jsonb not null default '{}'::jsonb,
  context text,
  status text not null default 'new' check (status in ('new', 'qualified', 'sent', 'won', 'lost')),
  sent_to text,
  created_at timestamptz not null default now()
);

-- 8) события аналитики
create table if not exists crm.sale_agent_events (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  conversation_id uuid references crm.sale_agent_conversations(id) on delete set null,
  kind text not null check (kind in ('view', 'open', 'message', 'lead', 'click', 'sale')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 9) агрегат по агенту и периоду
create table if not exists crm.sale_agent_usage (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references crm.sale_agents(id) on delete cascade,
  period_start date not null,
  messages int not null default 0,
  tokens int not null default 0,
  leads int not null default 0,
  cost numeric(12, 4) not null default 0,
  updated_at timestamptz not null default now(),
  unique (agent_id, period_start)
);

-- 10) индексы
create index if not exists sale_agents_client_idx on crm.sale_agents (client_id);
create index if not exists sale_agents_status_idx on crm.sale_agents (status);
create index if not exists sale_agent_connectors_agent_idx on crm.sale_agent_connectors (agent_id);
create index if not exists sale_agent_connectors_agent_type_idx on crm.sale_agent_connectors (agent_id, type);
create index if not exists sale_agent_knowledge_agent_idx on crm.sale_agent_knowledge (agent_id);
create index if not exists sale_agent_knowledge_kind_idx on crm.sale_agent_knowledge (agent_id, kind, active);
create index if not exists sale_agent_knowledge_external_idx on crm.sale_agent_knowledge (agent_id, external_id);
create index if not exists sale_agent_conversations_agent_idx on crm.sale_agent_conversations (agent_id, started_at);
create index if not exists sale_agent_messages_conv_idx on crm.sale_agent_messages (conversation_id, created_at);
create index if not exists sale_agent_leads_agent_idx on crm.sale_agent_leads (agent_id, created_at);
create index if not exists sale_agent_events_agent_idx on crm.sale_agent_events (agent_id, created_at);

-- 11) RLS закрыт по умолчанию (доступ только service_role)
alter table crm.sale_agents enable row level security;
alter table crm.sale_agent_connectors enable row level security;
alter table crm.sale_agent_knowledge enable row level security;
alter table crm.sale_agent_conversations enable row level security;
alter table crm.sale_agent_messages enable row level security;
alter table crm.sale_agent_leads enable row level security;
alter table crm.sale_agent_events enable row level security;
alter table crm.sale_agent_usage enable row level security;

-- 12) гранты: только серверу
revoke all on crm.sale_agents, crm.sale_agent_connectors, crm.sale_agent_knowledge,
  crm.sale_agent_conversations, crm.sale_agent_messages, crm.sale_agent_leads,
  crm.sale_agent_events, crm.sale_agent_usage from anon, authenticated;

grant all on crm.sale_agents, crm.sale_agent_connectors, crm.sale_agent_knowledge,
  crm.sale_agent_conversations, crm.sale_agent_messages, crm.sale_agent_leads,
  crm.sale_agent_events, crm.sale_agent_usage to service_role;

commit;
