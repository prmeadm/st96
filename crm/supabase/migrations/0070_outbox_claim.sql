-- 0070: захват строк исходящих очередей, чтобы одно письмо не ушло дважды.
--
-- Причина: воркер /api/mail читал email_outbox / telegram_outbox / document_outbox простым
-- select ... limit N и ничего не закреплял. Два наложившихся запуска (тик cron + ручной вызов
-- или запуск дольше минуты) получали один и тот же список и каждое письмо уходило дважды.
--
-- Решение: строка закрепляется за запуском в момент выборки (locked_at), пока она закреплена —
-- её не берёт никто другой. После отправки воркер ставит sent/rendered/skipped или возвращает
-- в очередь (queued/failed) со счётчиком попыток. Захват на случай падения воркера освобождается
-- сам: строка, закреплённая дольше 5 минут, считается брошенной и доступна следующему запуску.
-- Счётчик попыток увеличивает воркер, а не захват: брошенная строка не расходует попытки.
--
-- Доступ: только service_role (по умолчанию в схеме crm функции доступны anon/authenticated,
-- а anon-ключ публичен).

begin;

alter table crm.email_outbox add column if not exists locked_at timestamptz;
alter table crm.telegram_outbox add column if not exists locked_at timestamptz;
alter table crm.document_outbox add column if not exists locked_at timestamptz;

create or replace function crm.claim_email_outbox(p_limit int default 20)
returns setof crm.email_outbox language sql security definer set search_path = crm, public as $$
  update crm.email_outbox o set locked_at = now()
  where o.id in (
    select id from crm.email_outbox
    where status in ('queued', 'failed') and attempts < 5
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by created_at limit p_limit for update skip locked)
  returning o.*
$$;

create or replace function crm.claim_telegram_outbox(p_limit int default 20)
returns setof crm.telegram_outbox language sql security definer set search_path = crm, public as $$
  update crm.telegram_outbox t set locked_at = now()
  where t.id in (
    select id from crm.telegram_outbox
    where status = 'queued' and attempts < 5
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by created_at limit p_limit for update skip locked)
  returning t.*
$$;

create or replace function crm.claim_document_outbox(p_limit int default 10)
returns setof crm.document_outbox language sql security definer set search_path = crm, public as $$
  update crm.document_outbox d set locked_at = now()
  where d.id in (
    select id from crm.document_outbox
    where status in ('queued', 'failed') and attempts < 5
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by created_at limit p_limit for update skip locked)
  returning d.*
$$;

revoke all on function crm.claim_email_outbox(int) from public, anon, authenticated;
revoke all on function crm.claim_telegram_outbox(int) from public, anon, authenticated;
revoke all on function crm.claim_document_outbox(int) from public, anon, authenticated;
grant execute on function crm.claim_email_outbox(int) to service_role;
grant execute on function crm.claim_telegram_outbox(int) to service_role;
grant execute on function crm.claim_document_outbox(int) to service_role;

commit;
