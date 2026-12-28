-- 0076: RLS для каталога и отзыв анонимного execute у security-definer функций.
-- Каталог читается только через серверный API (service_role), поэтому анонимный доступ не нужен.
begin;

alter table crm.catalog_items enable row level security;

revoke all on function crm.claim_broadcast_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function crm.claim_broadcast_recipients(uuid, integer) to service_role;

commit;
