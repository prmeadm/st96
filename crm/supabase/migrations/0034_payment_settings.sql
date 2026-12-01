-- 0034_payment_settings.sql
-- Настройки приёма оплаты (интернет-эквайринг Альфа-Банк) для админки, раздел «Оплата».
--
-- Тестовые доступы мерчанта — среда разработки банка (abby.rbsuat.com), они не являются
-- секретом и лежат в открытом виде: владелец сам передал их для тестового контура.
-- Боевые доступы в открытом виде НЕ хранятся: они шифруются на сервере (AES-GCM, ключ
-- PAYMENTS_SECRET) и в браузер не возвращаются никогда.
--
-- Таблица доступна только service_role: RLS включён без политик, anon/authenticated отозваны.

begin;

create table if not exists crm.payment_settings (
  id boolean primary key default true check (id),
  provider text not null default 'alfabank',
  mode text not null default 'test' check (mode in ('test', 'live')),
  test_config jsonb not null default '{}'::jsonb,
  live_config_enc text,
  live_configured boolean not null default false,
  live_updated_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by text
);

revoke all on crm.payment_settings from anon, authenticated;
alter table crm.payment_settings enable row level security;

insert into crm.payment_settings (id, provider, mode, test_config)
values (
  true,
  'alfabank',
  'test',
  jsonb_build_object(
    'merchant', 'ST96.BY',
    'api_login', 'ST96.BY-api',
    'operator_login', 'ST96.BY-operator',
    'password', 'ST96.BY',
    'api_base_url', 'https://abby.rbsuat.com/payment/rest',
    'portal_url', 'https://abby.rbsuat.com/mportal3/auth/login',
    'docs_url', 'https://sandbox.alfabank.by/sandbox/'
  )
)
on conflict (id) do update set
  test_config = crm.payment_settings.test_config || excluded.test_config,
  updated_at = now();

commit;