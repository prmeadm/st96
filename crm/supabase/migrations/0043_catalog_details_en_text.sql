-- 0043: выравниваем тип details_en с details (text).
-- 0042 создал details_en как jsonb (по образцу advantages), но details — это свободный
-- текст с абзацами, а не массив строк. Хранится единственная JSON-строка, поэтому
-- приводим к text через #>> '{}'. API (/api/catalog normalize) уже ждёт строку.
--
-- Идемпотентность: ALTER TYPE всегда вычисляет USING-выражение (даже если тип не
-- меняется), а text #>> '{}' невалидно — поэтому оборачиваем в guard по data_type.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'crm'
      and table_name = 'catalog_items'
      and column_name = 'details_en'
      and data_type = 'jsonb'
  ) then
    alter table crm.catalog_items
      alter column details_en type text
      using (details_en #>> '{}');
  end if;
end $$;
