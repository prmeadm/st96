-- 0027: вход через Telegram — одноразовые токены авторизации.
-- Сценарий: на странице /auth нажимают «Авторизоваться через Telegram» → сервер создаёт токен
-- и deep-link бота → бот подтверждает токен (tga_) → страница опрашивает статус и получает
-- сессию Supabase через одноразовую magic-link (hashed token). Токен живёт 15 минут.
begin;

create table if not exists crm.client_auth_tokens (
  token text primary key,
  kind text not null default 'telegram_auth' check (kind in ('telegram_auth')),
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  language text not null default 'ru' check (language in ('ru', 'en')),
  tg_user_id bigint,
  tg_username text,
  tg_first_name text,
  user_id uuid references auth.users(id) on delete set null,
  client_id uuid references crm.clients(id) on delete set null,
  expires_at timestamptz not null default now() + interval '15 minutes',
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists client_auth_tokens_created_idx on crm.client_auth_tokens (created_at desc);
create index if not exists client_auth_tokens_tg_idx on crm.client_auth_tokens (tg_user_id) where tg_user_id is not null;

-- Доступ только через service_role (Edge API и бот), клиентам таблица не видна.
alter table crm.client_auth_tokens enable row level security;

commit;
