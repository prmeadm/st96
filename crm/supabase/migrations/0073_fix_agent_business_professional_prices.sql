-- 0073: исправление цен пакетов Sale AI-агента — Бизнес и Профессиональный были перепутаны.
-- Итог: Старт 100/333, Базовый 245/817, Профессиональный 480/1 600, Бизнес 780/2 600.
-- Всем пакетам Sale AI-агента — 1 сайт по умолчанию; скидка на второй сайт только у
-- Профессионального (−35%) и Бизнеса (−25%).
-- Идемпотентна: повторный запуск безопасен.

begin;

update crm.packages p set
  price          = v.price,
  credits        = v.credits,
  requests_limit = v.credits,
  description    = v.d,
  description_en = v.d_en,
  limits         = jsonb_set(jsonb_set(coalesce(p.limits, '{}'::jsonb), '{credits}', to_jsonb(v.credits)), '{sites}', '1'::jsonb),
  limits_en      = jsonb_set(jsonb_set(coalesce(p.limits_en, '{}'::jsonb), '{credits}', to_jsonb(v.credits)), '{sites}', '1'::jsonb),
  updated_at     = now()
from (values
  ('agent-professional', 480, 1600, '1 600 кредитов/мес', '1,600 credits/mo'),
  ('agent-business',     780, 2600, '2 600 кредитов/мес', '2,600 credits/mo')
) as v(code, price, credits, d, d_en)
where p.code = v.code and p.kind = 'agent';

update crm.packages set
  limits    = jsonb_set(coalesce(limits, '{}'::jsonb), '{sites}', '1'::jsonb),
  limits_en = jsonb_set(coalesce(limits_en, '{}'::jsonb), '{sites}', '1'::jsonb),
  updated_at = now()
where kind = 'agent';

commit;
