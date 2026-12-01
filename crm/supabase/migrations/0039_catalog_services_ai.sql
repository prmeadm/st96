-- 0039: каталог — видео для услуг + сервис «Поддержка» + AI-решения со страницы /ai
-- Услуги: вместо баннеров — видео с первых экранов их страниц (media_type = 'video').
-- AI-решения: отдельные товары с баннерами, заголовки в единственном числе.

-- 1. Видео для услуг (первый экран страницы)
update crm.catalog_items set media_type='video', media_url='/video/catalog/producing.mp4', gallery='["/video/catalog/producing.jpg"]'::jsonb, video_url='/video/catalog/producing.mp4', sort=1, updated_at=now() where slug='producing';
update crm.catalog_items set media_type='video', media_url='/video/catalog/promotion.mp4', gallery='["/video/catalog/promotion.jpg"]'::jsonb, video_url='/video/catalog/promotion.mp4', sort=2, updated_at=now() where slug='promotion';
update crm.catalog_items set media_type='video', media_url='/video/catalog/production.mp4', gallery='["/video/catalog/production.jpg"]'::jsonb, video_url='/video/catalog/production.mp4', sort=3, updated_at=now() where slug='production';
update crm.catalog_items set media_type='video', media_url='/video/ai-hero.mp4', gallery='["/video/catalog/ai.jpg"]'::jsonb, video_url='/video/ai-hero.mp4', sort=4, updated_at=now() where slug='ai';
update crm.catalog_items set sort=6, updated_at=now() where slug='sale-ai-agent';

-- 2. Сервис «Поддержка» (автоматизированная поддержка на базе AI)
insert into crm.catalog_items (kind, slug, title, description, media_type, media_url, page, sort, active, gallery, video_url, cta_title, cta_text)
values ('service','support','Поддержка','Запустили автоматизированную систему поддержки на базе AI. Сайт, каталог, интернет-магазин или лендинг обновляется по одному запросу — за минуты, без подрядчиков и ожидания.','video','/video/catalog/support.mp4','home',5,true,'["/video/catalog/support.jpg"]'::jsonb,'/video/catalog/support.mp4','Подключить поддержку','Вносите правки по одному запросу — за минуты.')
on conflict (slug) do update set kind=excluded.kind, title=excluded.title, description=excluded.description, media_type=excluded.media_type, media_url=excluded.media_url, page=excluded.page, sort=excluded.sort, active=excluded.active, gallery=excluded.gallery, video_url=excluded.video_url, cta_title=excluded.cta_title, cta_text=excluded.cta_text, updated_at=now();

-- 3. AI-решения со страницы /ai — отдельные товары с баннерами (заголовки в единственном числе)
insert into crm.catalog_items (kind, slug, title, description, media_type, media_url, page, sort, active, gallery) values
('product','ai-agents','AI-агент для бизнеса','Цифровой сотрудник: сам ведёт диалог, принимает решения и выполняет задачи в ваших системах.','photo','/catalog/ai/ai-agents.jpg','catalog',100,true,'[]'::jsonb),
('product','ai-assistants','Личный AI-ассистент','Персональный помощник: почта, календарь, задачи и поиск информации — в одном чате.','photo','/catalog/ai/ai-assistants.jpg','catalog',101,true,'[]'::jsonb),
('product','custom-solutions','Индивидуальное AI-решение','Решение под ваш процесс и ваши данные: не коробка, а система, собранная под задачу.','photo','/catalog/ai/custom-solutions.jpg','catalog',102,true,'[]'::jsonb),
('product','automation','Автоматизация процесса с AI','ИИ берёт на себя повторяющиеся операции: разбор документов, ввод данных, маршрутизацию.','photo','/catalog/ai/automation.jpg','catalog',103,true,'[]'::jsonb),
('product','ai-websites','Сайт с AI','Сайт, который сам консультирует посетителей, подбирает решение и собирает заявки.','photo','/catalog/ai/ai-websites.jpg','catalog',104,true,'[]'::jsonb),
('product','ai-shops','Интернет-магазин с AI','Магазин с умным подбором товаров, поиском по смыслу и помощником покупателя.','photo','/catalog/ai/ai-shops.jpg','catalog',105,true,'[]'::jsonb),
('product','telegram-mini-app','Mini-app для Telegram','Приложение прямо внутри Telegram: каталог, запись, оплата и чат — без установки.','photo','/catalog/ai/telegram-mini-app.jpg','catalog',106,true,'[]'::jsonb),
('product','web-apps','Web-приложение','Полноценные веб-приложения под ваши процессы: кабинеты, CRM, внутренние сервисы.','photo','/catalog/ai/web-apps.jpg','catalog',107,true,'[]'::jsonb),
('product','saas','SaaS-сервис','Ваш сервис по подписке: мультиарендность, тарифы, оплата и аналитика — с нуля.','photo','/catalog/ai/saas.jpg','catalog',108,true,'[]'::jsonb),
('product','plugins','Плагин на базе AI','Расширения для open-source и других программ: добавляют ИИ туда, где вы уже работаете.','photo','/catalog/ai/plugins.jpg','catalog',109,true,'[]'::jsonb),
('product','dashboards','AI-дашборд','Живая аналитика, где ИИ объясняет цифры, находит аномалии и подсказывает действия.','photo','/catalog/ai/dashboards.jpg','catalog',110,true,'[]'::jsonb),
('product','ai-servers','Серверное окружение для AI','Инфраструктура под модели: развёртывание, API, безопасность и контроль затрат.','photo','/catalog/ai/ai-servers.jpg','catalog',111,true,'[]'::jsonb)
on conflict (slug) do update set kind=excluded.kind, title=excluded.title, description=excluded.description, media_type=excluded.media_type, media_url=excluded.media_url, page=excluded.page, sort=excluded.sort, active=excluded.active, gallery=excluded.gallery, updated_at=now();