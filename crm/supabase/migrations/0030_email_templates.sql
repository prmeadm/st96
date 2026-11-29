-- 0030: шаблоны писем ST96, редактируемые в админке (переопределение дефолтов из crm/server/emailTemplates.ts).
-- Строка в таблице = активное переопределение: нет строки — используется ST96-шаблон по умолчанию.
create table if not exists crm.email_templates (
  key text primary key,
  subject text not null default '',
  html text not null default '',
  updated_at timestamptz not null default now()
);

-- Совместимость: в первой версии миграции была колонка enabled, теперь она не нужна.
alter table crm.email_templates drop column if exists enabled;

alter table crm.email_templates enable row level security;
drop policy if exists "admins full access" on crm.email_templates;
create policy "admins full access" on crm.email_templates for all to authenticated
  using (crm.is_admin()) with check (crm.is_admin());

create or replace function crm.touch_email_templates() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists email_templates_touch on crm.email_templates;
create trigger email_templates_touch before update on crm.email_templates for each row execute function crm.touch_email_templates();

comment on table crm.email_templates is 'Переопределения шаблонов писем; пусто = дефолт из crm/server/emailTemplates.ts';
