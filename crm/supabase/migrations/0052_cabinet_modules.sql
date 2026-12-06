-- 0052: Модули продуктов и услуг; повторная покупка — несколько проектов на заказ.
-- Принципы:
--  1) корзина и заказ поддерживают несколько позиций одного пакета для разных проектов;
--  2) проект фиксируется на уровне позиции заказа (order_items.project_id);
--  3) «один открытый заказ на проект» больше не блокирует повторные покупки;
--  4) renewal остаётся уникальным (одно продление на проект).
-- Идемпотентна: повторный запуск безопасен.

begin;

-- 1) Корзина: убираем «один пакет/объём на клиента».
--    0049 создала cart_items_package_uidx (client_id, package_id, months);
--    дубликаты гасим в cart_add, а не уникальным индексом.
drop index if exists crm.cart_items_package_uidx;
drop index if exists crm.cart_items_topup_uidx;

-- 2) Проект — на уровень позиции заказа (заказ может содержать несколько проектов).
alter table crm.order_items
  add column if not exists project_id uuid references crm.client_projects(id) on delete set null;

-- 3) Убираем «один открытый заказ на проект» (мешает повторным покупкам).
drop index if exists crm.orders_one_open_project_idx;

-- 4) Обратная совместимость: заполняем project_id у существующих позиций из заказа.
update crm.order_items oi
set project_id = o.project_id
from crm.orders o
where oi.order_id = o.id and oi.project_id is null and o.project_id is not null;

-- 5) Индекс для агрегации модулей по проекту.
create index if not exists order_items_project_idx
  on crm.order_items (project_id) where project_id is not null;

commit;
