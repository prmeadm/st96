-- 0057: Ответственное лицо Заказчика (должность + ФИО) для акта.
-- Заполняется в форме заказа, попадает в карточку клиента и в документы.
-- Идемпотентна.

begin;

alter table crm.clients add column if not exists contact_position text;
alter table crm.clients add column if not exists contact_name text;

commit;
