-- 0028: одноразовое погашение Telegram-токена входа.
-- После выдачи сессии токен помечается used и повторно сессию не выдаёт.
begin;

alter table crm.client_auth_tokens drop constraint if exists client_auth_tokens_status_check;
alter table crm.client_auth_tokens
  add constraint client_auth_tokens_status_check
  check (status in ('pending', 'confirmed', 'used'));

commit;
