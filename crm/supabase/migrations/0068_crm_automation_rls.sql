-- 0068: закрыть таблицы CRM-автоматизации от anon/authenticated.
--
-- Причина: 0067 создала crm.crm_automation_rules и crm.crm_automation_log без RLS. В схеме crm
-- anon/authenticated имеют права по умолчанию, а anon-ключ Supabase публичен (лежит в клиентском коде).
-- Значит правила роботов (Telegram chat_id, тексты уведомлений) и журнал срабатываний (lead_id, ошибки)
-- читались и правились любым желающим. Политик RLS ни на одной из таблиц нет намеренно: доступ только
-- у service_role, как у остальных таблиц Sale AI-агента (см. 0051).

alter table crm.crm_automation_rules enable row level security;
alter table crm.crm_automation_log enable row level security;

revoke all on crm.crm_automation_rules, crm.crm_automation_log from anon, authenticated;
grant all on crm.crm_automation_rules, crm.crm_automation_log to service_role;
