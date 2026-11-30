-- Откат 0031_security_lockdown.sql (восстанавливает исходные гранты из 0015).
-- Использовать только если после отзыва прав что-то сломалось и нужно быстро вернуть доступ.

grant usage on schema crm to anon, authenticated;
grant all on all tables in schema crm to anon, authenticated;
grant all on all sequences in schema crm to anon, authenticated;
grant execute on all functions in schema crm to anon, authenticated;

alter default privileges in schema crm grant all on tables to anon, authenticated;
alter default privileges in schema crm grant all on sequences to anon, authenticated;
alter default privileges in schema crm grant execute on functions to anon, authenticated;
