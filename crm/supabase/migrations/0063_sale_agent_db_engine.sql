-- 0063_sale_agent_db_engine.sql
-- Движок БД клиента для техрежима каталога: PostgreSQL или MySQL/MariaDB.
-- Для MySQL запрос техспециалиста должен возвращать один JSON-столбец `row_json`
-- (например, JSON_OBJECT('id', p.id, 'name', p.name, ...)), потому что панель
-- не знает типов колонок произвольного SELECT.

begin;
alter table crm.sale_agent_db_sources
  add column if not exists engine text not null default 'postgres'
  check (engine in ('postgres', 'mysql'));
commit;
