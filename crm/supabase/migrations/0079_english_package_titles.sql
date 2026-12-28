-- 0079: названия пакетов по умолчанию — на английском (Start/Basic/Pro/Business,
-- Basic/Standard/Professional/Ultimate; Sale AI Agent — ...).
-- Русские варианты остаются только историческими снимками в старых заказах.
-- Идемпотентна: повторный запуск безопасен.

begin;

update crm.packages
   set title = title_en,
       updated_at = now()
 where kind in ('agent', 'support')
   and title_en is not null
   and title is distinct from title_en;

commit;
