-- 0067_crm_kanban.sql
-- Раздел CRM: канбан по заявкам/записям, сумма лида, правила автоматизации (роботы).
--
-- 1) leads.amount — сумма заявки (в канбане и в карточке клиента «Продукты/услуги»).
-- 2) crm_automation_rules — роботы CRM: триггер (новая заявка / новая запись / смена стадии),
--    условия и действия (уведомление в Telegram, письмо, смена стадии, заметка).
--    Исполнение — серверный код (crm/server/crmAutomation.ts), а не клиент, чтобы правила
--    срабатывали и для заявок, пришедших ботом/сайтом.
--
-- Идемпотентна.

begin;

-- ───────── 1. Сумма заявки ─────────
alter table crm.leads add column if not exists amount numeric(12, 2) not null default 0;
comment on column crm.leads.amount is 'Ожидаемая сумма заявки, BYN. Считается в канбане CRM и в «Продуктах» клиента';

-- ───────── 2. Роботы CRM ─────────
create table if not exists crm.crm_automation_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  enabled boolean not null default true,
  -- когда запускать
  trigger text not null check (trigger in ('lead_created', 'booking_created', 'stage_changed')),
  -- условия: { source?, service?, status_to?, status_from?, min_amount? }
  conditions jsonb not null default '{}'::jsonb,
  -- действия: [{ type: 'tg_notify'|'email_notify'|'set_status'|'add_note', ... }]
  actions jsonb not null default '[]'::jsonb,
  sort int not null default 0,
  runs int not null default 0,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists crm_automation_rules_updated on crm.crm_automation_rules;
create trigger crm_automation_rules_updated before update on crm.crm_automation_rules
  for each row execute function crm.set_updated_at();

create index if not exists crm_automation_rules_trigger_idx
  on crm.crm_automation_rules (trigger, enabled, sort);

grant all on crm.crm_automation_rules to service_role;

-- Записи роботов в журнале: что и когда сработало (видно в админке).
create table if not exists crm.crm_automation_log (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references crm.crm_automation_rules(id) on delete cascade,
  lead_id uuid references crm.leads(id) on delete set null,
  booking_id uuid references crm.bookings(id) on delete set null,
  trigger text not null,
  status text not null default 'ok' check (status in ('ok', 'error')),
  error text,
  created_at timestamptz not null default now()
);
create index if not exists crm_automation_log_created_idx on crm.crm_automation_log (created_at desc);
grant all on crm.crm_automation_log to service_role;

commit;
