-- 0076: пакет Sale AI-агента «Профессиональный» переименован в «Про».
-- Код пакета (agent-professional) не меняется — только отображаемое название.
-- Идемпотентна: повторный запуск безопасен.

begin;

update crm.packages
   set title = 'Sale AI-агент — Про',
       title_en = 'Sale AI Agent — Pro',
       updated_at = now()
 where code = 'agent-professional' and kind = 'agent';

commit;
