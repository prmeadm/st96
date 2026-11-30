-- 0032_staff_roles.sql
-- Гранулярные роли сотрудников (owner/manager/support/analyst/billing) + проверка роли для сервера.
-- Миграция аддитивная и безопасная: существующие owner/manager продолжают работать.
-- Применяется ВМЕСТЕ с фазой 2 (админка на серверном API), но сама по себе ничего не ломает.

-- 1) расширить допустимые роли (inline check-ограничение таблицы admins)
alter table crm.admins
  drop constraint if exists admins_role_check;

alter table crm.admins
  add constraint admins_role_check
  check (role in ('owner', 'manager', 'support', 'analyst', 'billing'));

-- 2) проверка роли по явному user_id (сервер передаёт id админа; auth.uid() недоступен под service_role)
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

-- 3) колоночный доступ (маскирование телефона/email/УНП/реквизитов для ролей ниже owner/billing)
--    реализуется в серверном API: отдельный вызов «полные реквизиты» только с правом.
--    В БД закрепляется представлением crm.clients_redacted (следующий этап).
