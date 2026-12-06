-- 0058: выравнивание данных существующих клиентов под кабинет v2.
-- 1) проект для клиентов с заказами, но без проекта;
-- 2) order_items.project_id / orders.project_id;
-- 3) client_credit_topups для оплаченных докупок.
-- Идемпотентна.

begin;

insert into crm.client_projects (client_id, title, status, auto_renew, settings)
select distinct o.client_id,
       coalesce(nullif(trim(c.company), ''), nullif(trim(c.name), ''), 'Мой проект'),
       'active', false, '{}'::jsonb
from crm.orders o
join crm.clients c on c.id = o.client_id
where o.client_id is not null
  and not exists (select 1 from crm.client_projects p where p.client_id = o.client_id);

update crm.order_items i
set project_id = coalesce(
  (select p.id from crm.client_projects p
    where p.client_id = o.client_id and p.id::text = (i.meta->>'project_id')
    limit 1),
  (select p.id from crm.client_projects p where p.client_id = o.client_id order by p.created_at limit 1)
)
from crm.orders o
where i.order_id = o.id and i.project_id is null and o.client_id is not null;

update crm.orders o
set project_id = (select p.id from crm.client_projects p where p.client_id = o.client_id order by p.created_at limit 1)
where o.project_id is null and o.client_id is not null
  and exists (select 1 from crm.client_projects p where p.client_id = o.client_id);

insert into crm.client_credit_topups (client_id, project_id, order_id, credits, credits_used)
select o.client_id, i.project_id, o.id, i.credits, 0
from crm.order_items i
join crm.orders o on o.id = i.order_id
where i.kind = 'topup'
  and o.status in ('paid', 'fulfilled')
  and o.client_id is not null and i.credits is not null
  and not exists (select 1 from crm.client_credit_topups t where t.order_id = o.id);

update crm.client_credit_topups t
set project_id = (select p.id from crm.client_projects p where p.client_id = t.client_id order by p.created_at limit 1)
where t.project_id is null
  and exists (select 1 from crm.client_projects p where p.client_id = t.client_id);

commit;
