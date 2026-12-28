-- 0078: функция проверки существования email больше не вызывается из публичного API
-- (сброс пароля отвечает одинаково). Убираем execute у anon/authenticated.
begin;

revoke all on function public.auth_user_exists(text) from public, anon, authenticated;
grant execute on function public.auth_user_exists(text) to service_role;

commit;
