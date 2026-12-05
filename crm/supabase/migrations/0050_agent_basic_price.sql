-- 0050: цена Базового пакета Sale AI-агента — 250 BYN (ровно 200 BYN/мес при годовой оплате).
-- При 249 BYN месячная цена со скидкой 20% давала 199,2 — некрасивая сумма в счёте.
--
-- Идемпотентна.

begin;

update crm.packages set price = 250, updated_at = now() where code = 'agent-basic';

commit;
