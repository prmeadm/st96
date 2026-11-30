-- 0031_security_lockdown.sql
-- Отзывает права у анонимов и authenticated; данные доступны ТОЛЬКО через серверный service_role.
--
-- ⚠️ ВАЖНО — порядок применения:
--   Эту миграцию применять ПОСЛЕДНЕЙ, после перевода АДМИНКИ на серверный API (фаза 2, SECURITY.md §5.2).
--   Сейчас админка (crm/admin) читает данные напрямую через PostgREST под ролью authenticated,
--   поэтому если отозвать права до перевода админки — она перестанет читать данные.
--   Клиентский кабинет и публичный сайт уже ходят только через серверный API (service_role) — им
--   отзыв прав не вредит.
--
-- Миграция идемпотентна: повторный запуск безвреден (revoke несуществующего гранта — no-op).

-- 1) отозвать всё у анонимов и authenticated на схеме crm
revoke all on all tables in schema crm from anon, authenticated;
revoke all on all sequences in schema crm from anon, authenticated;
revoke all on all functions in schema crm from anon, authenticated;
revoke usage on schema crm from anon, authenticated;

-- 2) сбросить default privileges, чтобы новые объекты НЕ наследовали гранты
alter default privileges in schema crm revoke all on tables from anon, authenticated;
alter default privileges in schema crm revoke all on sequences from anon, authenticated;
alter default privileges in schema crm revoke execute on functions from anon, authenticated;

-- 3) гранты остаются только у service_role (сервер Vercel).
--    В Supabase → Settings → API → Exposed schemas убрать схему crm, оставить только public
--    (public пуста) — тогда PostgREST вообще не публикует crm.
