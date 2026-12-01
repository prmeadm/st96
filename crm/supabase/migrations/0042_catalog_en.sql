-- 0042_catalog_en.sql
-- Английские поля контента каталога и тарифов: карточки, модалка товара, корзина и кабинет
-- должны полностью переключаться на EN (/en/catalog, /en/cabinet, ...), а не показывать
-- русский текст из БД. Поля добавляются рядом с русскими (источник правды — русский),
-- API отдаёт оба варианта, фронт выбирает по языку.
-- Идемпотентна: add column if not exists + update по ключу.

begin;

alter table crm.catalog_items
  add column if not exists title_en text,
  add column if not exists description_en text,
  add column if not exists details_en jsonb,
  add column if not exists advantages_en jsonb,
  add column if not exists how_it_works_en jsonb,
  add column if not exists for_whom_en jsonb,
  add column if not exists cta_title_en text,
  add column if not exists cta_text_en text;

alter table crm.packages
  add column if not exists title_en text,
  add column if not exists description_en text,
  add column if not exists limits_en jsonb;

update crm.catalog_items c set title_en = v.t, description_en = v.d
from (values
  ('producing', 'Producing', 'We take the whole path of a creative project — from meaning and concept to release and first revenue. Artists, media projects, collaborations, shows.'),
  ('promotion', 'Commercial promotion', 'We build promo campaigns that move business metrics, not just reach. Strategy, creative and media buying — in one pair of hands.'),
  ('production', 'Production', 'Full-cycle video, photo and content: script, shooting, editing, graphics. One team — from brief to the final file.'),
  ('ai', 'AI development', 'We design and build AI-based software: from process automation to our own AI products.'),
  ('ai-agents', 'AI agent for business', 'A digital employee: holds the dialogue, makes decisions and performs tasks inside your systems.'),
  ('ai-assistants', 'Personal AI assistant', 'A personal helper: email, calendar, tasks and research — in a single chat.'),
  ('custom-solutions', 'Custom AI solution', 'A solution built around your process and your data: not an off-the-shelf box, but a system assembled for the task.'),
  ('automation', 'Process automation with AI', 'AI takes over repetitive operations: document parsing, data entry, routing.'),
  ('ai-websites', 'Website with AI', 'A site that advises visitors, recommends a solution and collects leads.'),
  ('ai-shops', 'Online store with AI', 'A store with smart product matching, semantic search and a shopping assistant.'),
  ('telegram-mini-app', 'Telegram mini app', 'An app right inside Telegram: catalog, booking, payment and chat — no installation.'),
  ('web-apps', 'Web application', 'Full-featured web applications for your processes: client portals, CRM, internal services.'),
  ('saas', 'SaaS service', 'Your subscription service: multi-tenancy, plans, payments and analytics — from scratch.'),
  ('plugins', 'AI-powered plugin', 'Extensions for open-source and other software: they add AI where you already work.'),
  ('dashboards', 'AI dashboard', 'Live analytics where AI explains the numbers, spots anomalies and suggests actions.'),
  ('ai-servers', 'Server environment for AI', 'Infrastructure for models: deployment, API, security and cost control.')
) as v(slug, t, d)
where c.slug = v.slug;

update crm.catalog_items set
  title_en = 'Support',
  description_en = 'We launched an AI-powered support system. Your site, catalog, online store or landing page is updated on a single request — in minutes, without contractors or waiting.',
  cta_title_en = 'Set up support',
  cta_text_en = 'Make changes with a single request — in minutes.'
where slug = 'support';

update crm.catalog_items set
  title_en = 'Sale AI Agent',
  description_en = 'An AI salesperson with the Mosquito mascot: it embeds on your site in 10 minutes, picks products, answers questions and turns visitors into leads — 24/7.',
  details_en = $j$"Sale AI Agent is an interactive salesperson that lives on your site as a widget and sells for you around the clock. Its face is the Mosquito mascot: a friendly character that greets the visitor, holds the dialogue and never lets anyone leave without an answer.\n\nThe agent identifies what the buyer needs, matches 2–3 suitable products or services with a reason for each, handles objections and leads to a request, a purchase or a meeting.\n\nEverything is configured without code: the sales methodology (SPIN, AIDA, PAS and others), tone of voice, scenarios and behaviour. The agent speaks the customer's language — Russian, English or Belarusian.\n\nA complex or wholesale request is handed over to a human manager together with a summary of the dialogue — no warm lead is lost."$j$::jsonb,
  advantages_en = $j$[{"title":"Live in 10 minutes","text":"One <script> line on your site — no access to your code or database. Auto-parsing of the catalog makes the agent work right away."},{"title":"Sells by the book","text":"SPIN, AIDA, PAS, Challenger or your own prompt: the agent drives to the scenario goal instead of just answering questions."},{"title":"Works 24/7","text":"Replies instantly at any hour, never gets tired and never goes on holiday — sales do not stop at night or at weekends."},{"title":"Speaks the customer's language","text":"Russian, English and Belarusian. Tone and character are configurable: from a friendly consultant to a persistent salesperson."},{"title":"Hands over to a human when needed","text":"A complex, wholesale or negative request — the agent collects the contact and a summary and passes it to a manager in Telegram, email or CRM."},{"title":"Measurable payback","text":"Dialogs, leads, conversion and cost per lead — visible in real time, not somewhere on the site in the background."}]$j$::jsonb,
  how_it_works_en = $j$[{"step":"01","title":"We connect the widget","text":"One <script> line on your site. The agent appears as a floating button and greets the visitor."},{"step":"02","title":"The agent learns the catalog","text":"Auto-parsing of products, prices, descriptions and FAQ — the agent knows what it sells and answers by the facts."},{"step":"03","title":"We set up selling","text":"Methodology, tone, scenarios, escalation to a human and business hours — without code, with sensible presets."},{"step":"04","title":"The agent sells","text":"It matches products, answers questions, handles objections and leads to a request, a purchase or a meeting."}]$j$::jsonb,
  for_whom_en = $j$["Online stores","Corporate websites and landing pages","Services and SaaS products","Companies with a sales team","Anyone who wants to convert traffic into leads without hiring 24/7 operators"]$j$::jsonb,
  cta_title_en = 'Want an agent that sells while you sleep?',
  cta_text_en = 'We will connect Sale AI Agent with the Mosquito mascot and tune it to your funnel — the first lead on the day it goes live.'
where slug = 'sale-ai-agent';

update crm.packages p set title_en = v.t, description_en = v.d, limits_en = v.l::jsonb
from (values
  ('agent-start', 'Sale AI Agent — Start', '14 days free', '{"sites":1,"messages":500,"scenarios":"matching + FAQ","integrations":"parsing"}'),
  ('agent-basic', 'Sale AI Agent — Basic', '1 site · self-service', '{"sites":1,"messages":3000,"scenarios":"+ quiz, lead gen","integrations":"parsing + feeds"}'),
  ('agent-professional', 'Sale AI Agent — Professional', '3 sites · setup included', '{"sites":3,"messages":15000,"scenarios":"all + upsell + cart","integrations":"+ API/DB","extra":"A/B, priority"}'),
  ('agent-business', 'Sale AI Agent — Business', '10 sites · white-label', '{"sites":10,"messages":100000,"scenarios":"all + custom","integrations":"+ plugin, CRM","extra":"white-label, own brand"}'),
  ('basic', 'Basic', 'Minimal support', '{}'),
  ('standard', 'Standard', 'Standard support', '{}'),
  ('professional', 'Professional', 'Maximum support', '{}'),
  ('ultimate', 'Ultimate', 'Maximum support', '{}')
) as v(code, t, d, l)
where p.code = v.code;

commit;
