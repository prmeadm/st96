-- 0029: Telegram больше не обязателен — дефолт онбординга теперь complete.
-- Значение telegram_required остаётся допустимым (старые строки), но новые аккаунты
-- и все пути вставки уже ставят complete явно.
alter table crm.client_accounts alter column onboarding_status set default 'complete';
