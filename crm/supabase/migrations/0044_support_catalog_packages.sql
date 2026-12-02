-- 0044: пакеты «Поддержки» в каталоге — цена и лимиты из единого источника (crm.packages)
-- и привязка карточки «Поддержка» к ним через catalog_items.packages.
--
-- Раньше карточка товара «Поддержка» в каталоге была «пустой»: catalog_items.packages
-- оставался '[]' (миграция 0040 привязала пакеты только к «Sale AI-агент»), а у пакетов
-- поддержки (basic/standard/professional/ultimate из 0016/0022) не была задана цена.
-- Страница /support показывала цены из жёстко зашитых данных сайта (services.ts), а карточка —
-- ничего. Теперь цена и лимиты живут в crm.packages (вкладка «Пакеты» в админке /support),
-- и их читают и страница /support, и карточка каталога.
--
-- Идемпотентна: повторное применение не создаёт дублей.

begin;

-- ───────── 1. Цена и лимиты пакетов поддержки (единый источник) ─────────
-- price — месячная цена в BYN (совпадает с розничными ценами сайта);
-- limits — для блока «Что входит» на карточке: projects / corrections / features / consultations.
update crm.packages set price = 320,  limits = '{"projects":1,"corrections":10,"consultations":3}'::jsonb where code = 'basic';
update crm.packages set price = 560,  limits = '{"projects":1,"corrections":20,"features":5,"consultations":5}'::jsonb where code = 'standard';
update crm.packages set price = 720,  limits = '{"projects":2,"corrections":30,"features":10,"consultations":10}'::jsonb where code = 'professional';
update crm.packages set price = 1025, limits = '{"projects":3,"corrections":60,"features":15,"consultations":"∞"}'::jsonb where code = 'ultimate';

-- ───────── 2. Карточка «Поддержка» ссылается на эти пакеты (порядок = порядок на странице) ─────────
update crm.catalog_items
   set packages = '["basic","standard","professional","ultimate"]'::jsonb,
       updated_at = now()
 where slug = 'support';

commit;
