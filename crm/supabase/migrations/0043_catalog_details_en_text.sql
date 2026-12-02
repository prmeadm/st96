-- 0043: выравниваем тип details_en с details (text).
-- 0042 создал details_en как jsonb (по образцу advantages), но details — это свободный
-- текст с абзацами, а не массив строк. Хранится единственная JSON-строка, поэтому
-- приводим к text через #>> '{}'. API (/api/catalog normalize) уже ждёт строку.
ALTER TABLE crm.catalog_items
  ALTER COLUMN details_en TYPE text
  USING (details_en #>> '{}');

-- Проверка после применения: тип должен стать text, значения без кавычек.
