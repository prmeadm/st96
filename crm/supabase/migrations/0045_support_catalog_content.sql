-- 0045: наполняем карточку каталога «Поддержка» контентом со страницы /support.
-- Источник — crm/shared/data/services.ts (RU) и content.en.ts (EN): преимущества,
-- «как это работает», «для кого», CTA и подробное описание. Раньше карточка была
-- минимальной (только title + description + видео), теперь показывает тот же
-- продающий контент, что и страница услуги.
--
-- Идемпотентна: повторное применение просто перезаписывает те же значения.

begin;

update crm.catalog_items
set
  details = $txt$Запустили автоматизированную систему поддержки на базе AI. Сайт, каталог, интернет-магазин или лендинг обновляется по одному запросу — за минуты, без подрядчиков и ожидания.

Поддержка — это не «найти свободного разработчика», а система, которая вносит правки сразу.$txt$,
  advantages = $json$[
    {"title":"Правки любого уровня — за минуты","text":"Правки и доработки любой сложности вносятся по одному запросу, без очередей и ожидания неделями."},
    {"title":"Доступная стоимость пакетов","text":"Прозрачные пакеты по адекватной цене — дешевле штатного разработчика и разовых подрядчиков."},
    {"title":"Без рутины и поиска специалистов","text":"Не нужно искать подрядчика, ставить задачи и вникать в разработку — система и AI берут рутину на себя."},
    {"title":"Без длинных брифов и согласований","text":"Один запрос вместо многостраничного ТЗ: описываете задачу простым языком — получаете готовый результат."},
    {"title":"Экономия бюджета на развитие","text":"Оптимизируете затраты на разработку, развитие и сопровождение ваших цифровых инструментов."},
    {"title":"Точность и качество","text":"Высочайшая точность выполнения работ и контроль качества на каждом этапе."}
  ]$json$::jsonb,
  how_it_works = $json$[
    {"step":"01","title":"Подключаем систему","text":"Проводим аудит вашего сайта или продукта и настраиваем AI-систему поддержки под вашу платформу."},
    {"step":"02","title":"Один запрос","text":"Описываете задачу простым языком — без брифа, ТЗ и долгих согласований."},
    {"step":"03","title":"AI вносит правку","text":"Система выполняет правку за считанные минуты, с контролем качества на каждом этапе."},
    {"step":"04","title":"Результат и развитие","text":"Получаете готовую правку, а дальше — сопровождение и развитие без остановки работы."}
  ]$json$::jsonb,
  for_whom = $json$["Лендинги и небольшие сайты","Каталоги и интернет-магазины","Растущие проекты","Платформы и сложные продукты"]$json$::jsonb,
  cta_title = 'Нужна поддержка, которая не тормозит?',
  cta_text = 'Подключим систему поддержки и внесём первую правку уже в день обращения.',

  details_en = $txt$We launched an AI-powered support system. Your site, catalog, online store or landing page is updated on a single request — in minutes, without contractors or waiting.

Support is not "finding an available developer" — it is a system that makes edits immediately.$txt$,
  advantages_en = $json$[
    {"title":"Edits of any level — in minutes","text":"Edits and improvements of any complexity are made from a single request, with no queues and no waiting for weeks."},
    {"title":"Affordable plan pricing","text":"Transparent plans at a fair price — cheaper than an in-house developer and one-off contractors."},
    {"title":"No routine, no searching for specialists","text":"No need to find a contractor, assign tasks or dive into development — the system and AI take the routine off your hands."},
    {"title":"No long briefs and approvals","text":"One request instead of a multi-page spec: describe the task in plain words and get a finished result."},
    {"title":"Budget savings on growth","text":"You optimize spending on the development, growth and maintenance of your digital tools."},
    {"title":"Precision and quality","text":"The highest precision of execution and quality control at every stage."}
  ]$json$::jsonb,
  how_it_works_en = $json$[
    {"step":"01","title":"We connect the system","text":"We audit your website or product and set up the AI support system for your platform."},
    {"step":"02","title":"One request","text":"You describe the task in plain words — no brief, no spec and no long approval chain."},
    {"step":"03","title":"AI makes the edit","text":"The system makes the edit within minutes, with quality control at every stage."},
    {"step":"04","title":"Result and growth","text":"You get the finished edit, then continuous maintenance and growth without downtime."}
  ]$json$::jsonb,
  for_whom_en = $json$["Landing pages and small sites","Catalogs and online stores","Growing projects","Platforms and complex products"]$json$::jsonb,
  cta_title_en = 'Need support that keeps up?',
  cta_text_en = 'We will connect the support system and make your first edit the same day you reach out.',

  updated_at = now()
where slug = 'support';

commit;
