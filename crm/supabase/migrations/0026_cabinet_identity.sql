-- 0026: идентификация кабинета — дедупликация карточек и уникальность email.
-- Причина: bootstrap кабинета не был идемпотентен под гонкой (два параллельных запроса создавали
-- две карточки с одним email). Здесь: (1) чистим уже накопившиеся дубли, (2) ставим частичный
-- уникальный индекс, чтобы гонка больше не создавала дубли (bootstrap подхватывает 23505).
begin;

-- 1. Дедупликация: для каждого email с несколькими карточками оставляем ту, на которую ссылается
--    client_accounts (иначе — самую раннюю), пустые дубли удаляем с записью в client_merges.
do $$
declare
  grp record;
  keep uuid;
  loser uuid;
  exists_merge boolean;
begin
  for grp in
    select lower(email) e, array_agg(id order by created_at asc nulls last) ids
    from crm.clients
    where email is not null
    group by lower(email)
    having count(*) > 1
  loop
    keep := null;
    foreach loser in array grp.ids loop
      if keep is null and exists (select 1 from crm.client_accounts where client_id = loser) then
        keep := loser;
      end if;
    end loop;
    if keep is null then
      keep := grp.ids[1];
    end if;

    foreach loser in array grp.ids loop
      if loser <> keep then
        -- удаляем только действительно пустую карточку; непустые дубли пропускаем целиком (без записи слияния) — их разбирает админ вручную.
        if not exists (select 1 from crm.client_projects where client_id = loser)
           and not exists (select 1 from crm.support_jobs where client_id = loser)
           and not exists (select 1 from crm.orders where client_id = loser)
           and not exists (select 1 from crm.invoices where client_id = loser)
           and not exists (select 1 from crm.cart_items where client_id = loser)
           and not exists (select 1 from crm.leads where client_id = loser)
           and not exists (select 1 from crm.messages where client_id = loser)
           and not exists (select 1 from crm.client_accounts where client_id = loser) then
          select exists(select 1 from crm.client_merges where from_client_id = loser and to_client_id = keep) into exists_merge;
          if not exists_merge then
            insert into crm.client_merges (from_client_id, to_client_id, reason, payload)
            values (loser, keep, 'email_duplicate', jsonb_build_object('email', grp.e, 'source', 'dedup_migration'));
          end if;
          delete from crm.clients where id = loser;
        end if;
      end if;
    end loop;
  end loop;
end $$;

-- 2. Один клиент на один непустой email (по нижнему регистру).
create unique index if not exists clients_lower_email_uidx
  on crm.clients (lower(email))
  where email is not null;

commit;
