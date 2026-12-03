-- 0047: Sale AI-агент переходит на кредиты — 1 сообщение = 1 кредит.
-- Пакеты: Старт — 100 кредитов на 7 дней (триал), Базовый — 1 000, Профессиональный — 3 000,
-- Бизнес — 6 000 кредитов в месяц. Цена пересчитана от розничного курса кредита (0,30 BYN):
-- пакеты дают скидку за объём, докупка идёт по базовому курсу (support.topup_rate = 0,30).
-- limits.messages → limits.credits: карточка каталога и админка показывают кредиты, не «сообщения».
--
-- Идемпотентна: повторное применение перезаписывает те же значения.

begin;

update crm.packages p set
  description    = v.d,
  description_en = v.d_en,
  price          = v.price,
  credits        = v.credits,
  requests_limit = v.credits,
  limits         = v.l::jsonb,
  limits_en      = v.l_en::jsonb,
  updated_at     = now()
from (values
  ('agent-start',
   '100 кредитов на 7 дней', '100 credits for 7 days', 0, 100,
   '{"sites":1,"credits":100,"scenarios":"подбор + FAQ","integrations":"парсинг"}',
   '{"sites":1,"credits":100,"scenarios":"matching + FAQ","integrations":"parsing"}'),
  ('agent-basic',
   '1 000 кредитов/мес', '1,000 credits/mo', 299, 1000,
   '{"sites":1,"credits":1000,"scenarios":"+ квиз, лидоген","integrations":"парсинг + фиды"}',
   '{"sites":1,"credits":1000,"scenarios":"+ quiz, lead gen","integrations":"parsing + feeds"}'),
  ('agent-professional',
   '3 000 кредитов/мес', '3,000 credits/mo', 799, 3000,
   '{"sites":3,"credits":3000,"scenarios":"все + upsell + корзина","integrations":"+ API/БД","extra":"A/B, приоритет"}',
   '{"sites":3,"credits":3000,"scenarios":"all + upsell + cart","integrations":"+ API/DB","extra":"A/B, priority"}'),
  ('agent-business',
   '6 000 кредитов/мес', '6,000 credits/mo', 1490, 6000,
   '{"sites":10,"credits":6000,"scenarios":"все + кастомные","integrations":"+ плагин, CRM","extra":"white-label, свой бренд"}',
   '{"sites":10,"credits":6000,"scenarios":"all + custom","integrations":"+ plugin, CRM","extra":"white-label, own brand"}')
) as v(code, d, d_en, price, credits, l, l_en)
where p.code = v.code;

commit;
