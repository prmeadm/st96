-- 0056: Автоочередь рендера/отправки документов.
-- Любой новый billing_documents (счёт/акт/чек) автоматически попадает в document_outbox.
-- Идемпотентна.

begin;

create unique index if not exists document_outbox_document_uidx
  on crm.document_outbox (document_id);

create or replace function crm.queue_document_render() returns trigger
language plpgsql security definer set search_path = crm, public as $$
begin
  insert into crm.document_outbox (document_id) values (new.id)
  on conflict (document_id) do nothing;
  return new;
end $$;

drop trigger if exists billing_documents_queue_render on crm.billing_documents;
create trigger billing_documents_queue_render after insert on crm.billing_documents
for each row execute function crm.queue_document_render();

commit;
