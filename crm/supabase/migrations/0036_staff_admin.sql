-- 0036_staff_admin.sql
-- Раздел «Права» админки: сотрудники (роли owner/manager/support/analyst/billing),
-- приглашения с логином/паролем и email-уведомления администраторам о заявках и оплатах.

-- 1) контактные данные сотрудника (денормализация из auth.users для списков и рассылок)
alter table crm.admins
  add column if not exists email text,
  add column if not exists name text,
  add column if not exists surname text,
  add column if not exists phone text,
  add column if not exists invited_at timestamptz;

-- 2) идемпотентно: первый администратор (владелец) по email, если auth-пользователь уже существует.
--    Если пользователя ещё нет — строка не создаётся (добавляется через «Права» → приглашение).
insert into crm.admins (user_id, role, email, name, surname, phone)
select id, 'owner', 'st96adm@gmail.com', 'Администратор', 'студия96', '+375(29)970-55-66'
from auth.users where lower(email) = 'st96adm@gmail.com'
on conflict (user_id) do update
  set role = 'owner',
      email = excluded.email,
      name = excluded.name,
      surname = excluded.surname,
      phone = excluded.phone;
