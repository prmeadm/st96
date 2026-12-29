-- 0080_staff_roles_and_lockdown.sql
-- Живая БД отставала от 0032: constraint admins_role_check разрешал только owner/manager,
-- поэтому роли support/analyst/billing нельзя было выдать. Здесь добавляем их и функции
-- проверки роли; execute отзываем у public/anon/authenticated (функции нужны только серверу).

alter table crm.admins drop constraint if exists admins_role_check;
alter table crm.admins
  add constraint admins_role_check
  check (role in ('owner', 'manager', 'support', 'analyst', 'billing'));

create or replace function crm.is_staff(p_admin_id uuid)
returns boolean
language sql
stable
security definer
set search_path = crm, public
as $$
  select exists (select 1 from crm.admins a where a.user_id = p_admin_id);
$$;

create or replace function crm.has_role(p_admin_id uuid, allowed text[])
returns boolean
language sql
stable
security definer
set search_path = crm, public
as $$
  select exists (select 1 from crm.admins a where a.user_id = p_admin_id and a.role = any(allowed));
$$;

revoke all on function crm.is_staff(uuid) from public, anon, authenticated;
revoke all on function crm.has_role(uuid, text[]) from public, anon, authenticated;
grant execute on function crm.is_staff(uuid) to service_role;
grant execute on function crm.has_role(uuid, text[]) to service_role;
