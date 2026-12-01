-- 0037_password_reset.sql
-- Восстановление пароля кабинета: проверка существования пользователя по email (для честного
-- ответа «такого пользователя нет») + отправка ссылки сброса через Supabase Auth.

create or replace function public.auth_user_exists(p_email text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from auth.users where lower(email) = lower(p_email))
$$;

grant execute on function public.auth_user_exists(text) to anon, authenticated;
