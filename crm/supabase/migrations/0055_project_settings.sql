-- 0055: Настройки проекта (кабинет v2): переименование и клиентские параметры модулей.
-- settings — произвольный JSONB: тема, каналы поддержки, контакты, флаги. Мержится на сервере.
-- Идемпотентна.

begin;

alter table crm.client_projects
  add column if not exists settings jsonb not null default '{}'::jsonb;

commit;
