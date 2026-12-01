-- 0038: богатая карточка каталога (галерея, видео, продающее описание, преимущества,
-- «как работает», «для кого», CTA) + продукт «Sale AI-агент» (живые демо-картинки маскота Москита в галерее).
-- Расширяет catalog_items из 0025; ничего не ломает, все новые колонки nullable/default.
begin;

-- ───────── 1. Новые поля карточки ─────────
alter table crm.catalog_items
  add column if not exists gallery jsonb not null default '[]'::jsonb,      -- [url, …] — дополнительные фото
  add column if not exists video_url text,                                  -- видео (mp4/webm)
  add column if not exists details text,                                    -- подробное продающее описание (абзацы через пустую строку)
  add column if not exists advantages jsonb not null default '[]'::jsonb,   -- [{title, text}]
  add column if not exists how_it_works jsonb not null default '[]'::jsonb, -- [{step, title, text}]
  add column if not exists for_whom jsonb not null default '[]'::jsonb,     -- [строка, …]
  add column if not exists cta_title text,                                  -- призыв к действию (заголовок)
  add column if not exists cta_text text,                                   -- призыв к действию (текст)
  add column if not exists mascot boolean not null default false;           -- визуал = живой маскот (Sale AI-агент)

-- ───────── 2. Продукт «Sale AI-агент» ─────────
insert into crm.catalog_items (
  kind, slug, title, description, details, price, currency, buttons,
  media_type, media_url, gallery, video_url,
  advantages, how_it_works, for_whom, cta_title, cta_text,
  page, sort, active, mascot
) values (
  'product',
  'sale-ai-agent',
  'Sale AI-агент',
  'AI-продавец с маскотом Москитом: встраивается на ваш сайт за 10 минут, сам подбирает товары, отвечает на вопросы и доводит посетителя до заявки — 24/7.',
  'Sale AI-агент — это интерактивный продавец, который живёт на вашем сайте в виде виджета и продаёт за вас круглосуточно. Его лицо — маскот Москит: дружелюбный персонаж, который встречает посетителя, ведёт диалог и не даёт уйти без ответа.

Агент сам выявляет потребность покупателя, подбирает 2–3 подходящих товара или услуги с обоснованием «почему этот», снимает возражения и доводит до заявки, покупки или записи на встречу.

Всё настраивается без кода: методика продаж (SPIN, AIDA, PAS и другие), тон общения, сценарии и поведение. Агент говорит на языке клиента — русский, английский или белорусский.

Сложный или оптовый запрос агент передаёт живому менеджеру вместе с саммари диалога — ни один тёплый лид не теряется.',
  null, 'BYN',
  '[{"label":"Оформить заказ","action":"cart"},{"label":"Обсудить проект","action":"discuss"}]'::jsonb,
  'photo', '/catalog/sale-ai-agent-hero.png', '["/catalog/sale-ai-agent-widget.png","/catalog/sale-ai-agent-launcher.png","/catalog/sale-ai-agent-happy.png","/catalog/sale-ai-agent-looks.png","/catalog/sale-ai-agent-dark.png","/catalog/sale-ai-agent-pink.png","/catalog/sale-ai-agent-sleepy.png"]'::jsonb, null,
  '[{"title":"Подключение за 10 минут","text":"Одна строка <script> на сайт — без доступа к коду и базе данных. Авто-парсинг каталога делает агента рабочим сразу."},{"title":"Продаёт по методике","text":"SPIN, AIDA, PAS, Challenger или свой промпт: агент ведёт к цели сценария, а не просто отвечает на вопросы."},{"title":"Работает 24/7","text":"Отвечает мгновенно в любое время, не устаёт и не уходит в отпуск — продажи не останавливаются ночью и в выходные."},{"title":"Говорит на языке клиента","text":"Русский, английский и белорусский. Тон и характер настраиваются: от дружелюбного консультанта до настойчивого продавца."},{"title":"Передаёт человеку, когда нужно","text":"Сложный, оптовый или негативный запрос — агент собирает контакт и саммари и передаёт менеджеру в Telegram/email/CRM."},{"title":"Измеримая окупаемость","text":"Диалоги, лиды, конверсия и стоимость лида — видно в реальном времени, а не «где-то на сайте что-то отвечает»."}]'::jsonb,
  '[{"step":"01","title":"Подключаем виджет","text":"Одна строка <script> на ваш сайт. Агент появляется как плавающая кнопка и встречает посетителя."},{"step":"02","title":"Агент изучает каталог","text":"Авто-парсинг товаров, цен, описаний и FAQ — агент знает, что продаёт, и отвечает по факту."},{"step":"03","title":"Настраиваем продажи","text":"Методика, тон, сценарии, эскалация на человека и рабочие часы — без кода, с пресетами по умолчанию."},{"step":"04","title":"Агент продаёт","text":"Подбирает, отвечает на вопросы, снимает возражения и ведёт к заявке, покупке или записи на встречу."}]'::jsonb,
  '["Интернет-магазины","Корпоративные сайты и лендинги","Сервисы и SaaS-продукты","Компании с отделом продаж","Кто хочет конвертировать трафик в заявки, не нанимая операторов 24/7"]'::jsonb,
  'Хотите агента, который продаёт, пока вы спите?',
  'Подключим Sale AI-агента с маскотом Москитом и настроим его под вашу воронку — первая заявка уже в день подключения.',
  'catalog', 1, true, false
) on conflict (slug) do update set
  title = excluded.title,
  description = excluded.description,
  details = excluded.details,
  buttons = excluded.buttons,
  media_type = excluded.media_type,
  media_url = excluded.media_url,
  gallery = excluded.gallery,
  video_url = excluded.video_url,
  advantages = excluded.advantages,
  how_it_works = excluded.how_it_works,
  for_whom = excluded.for_whom,
  cta_title = excluded.cta_title,
  cta_text = excluded.cta_text,
  page = excluded.page,
  sort = excluded.sort,
  active = true,
  mascot = excluded.mascot;

commit;
