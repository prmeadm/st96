-- 0066: Личные ссылки записи — с UUID клиента (?c=) на невыговариваемые токены (?k=).
-- Рекомендация №3 аудита: UUID в ссылке — приватность, он утекает через referer/логи,
-- и любой, кто знает UUID, получает персонализированную страницу записи клиента.
-- Токен (32 hex, crypto random) генерируется в приложении, НЕ в базе.
-- Совместимость: старые ссылки ?c=<uuid> продолжают работать (30+ дней, пока
-- старые ссылки живут в переписках); приём токена — resolveBookingToken на сервере.

begin;

create table crm.booking_links (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references crm.clients (id),
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- Один токен на клиента: getOrCreateBookingToken идемпотентен (on conflict по client_id),
-- параллельные запросы получают один и тот же токен.
create unique index booking_links_client_id_idx on crm.booking_links (client_id);

-- Таблица только для service_role: anon/authenticated ничего не видят и не меняют.
alter table crm.booking_links enable row level security;
revoke all on crm.booking_links from anon, authenticated;
grant select, insert, update on crm.booking_links to service_role;

commit;
