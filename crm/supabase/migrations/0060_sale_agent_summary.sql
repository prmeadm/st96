-- 0060: ежедневная сводка работы Sale AI-агентов в каналы клиентов.
-- Настройки агента (платформа, методика продаж, персона, настойчивость, глубина, запреты)
-- и флаг сводки лежат в jsonb `sale_agents.config` / `sale_agents.delivery` — новых колонок не нужно.
-- Сводку рассылает /api/sa-summary (pg_cron → net.http_post) раз в сутки; сам эндпоинт
-- «безопасно открыт» (ничего не принимает, шлёт только самим клиентам) — по образцу /api/jobs.

begin;

select cron.unschedule('st96-agent-summary') where exists (select 1 from cron.job where jobname = 'st96-agent-summary');

select cron.schedule(
  'st96-agent-summary',
  '30 8 * * *',
  $$select net.http_post(url := 'https://st96.by/api/sa-summary', headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb)$$
);

commit;
