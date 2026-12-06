# Сайт st96.by

Публичный сайт (RU/EN): страницы услуг, форма заявки, аналитика и согласие на cookie.

Граф раздела: `graphify-out/sections/site/graph.json` (445 узлов, 1236 внутренних связей).

## С чего начать сессию

1. Прочитать этот файл (и только его, не весь проект).
2. Найти нужное место в графе раздела: `graphify explain "<имя>" --graph graphify-out/sections/site/graph.json` или путь между узлами: `graphify path "A" "B" --graph graphify-out/sections/site/graph.json`.
3. Открывать только файлы и строки, которые показал граф.
4. Проверка: `npx tsc -b && npm run build`.

## Файлы

- `site/src/components/sale-agent/SaleWidget.tsx` — 26 узл.
- `site/src/components/catalog/catalog.ts` — 26 узл.
- `site/src/pages/Cabinet.tsx` — 24 узл.
- `site/src/lib/auth.ts` — 20 узл.
- `crm/shared/data/services.ts` — 18 узл.
- `site/src/components/ui/AgentScene.tsx` — 16 узл.
- `crm/shared/cabinet/docText.ts` — 16 узл.
- `site/src/components/sale-agent/Mascot.tsx` — 15 узл.
- `site/src/components/ui/SolutionScene.tsx` — 14 узл.
- `crm/shared/cabinet.ts` — 10 узл.
- `site/src/lib/attribution.ts` — 9 узл.
- `site/src/data/home.ts` — 8 узл.
- `site/src/pages/Auth.tsx` — 8 узл.
- `site/src/lib/i18n.ts` — 8 узл.
- `site/src/lib/consent.ts` — 8 узл.
- `site/src/lib/analytics.ts` — 7 узл.
- `crm/shared/ui/PhoneField.tsx` — 7 узл.
- `crm/shared/data/privacy.ts` — 6 узл.
- `site/src/data/solutionScenes.ts` — 6 узл.
- `site/src/components/sections/Pricing.tsx` — 6 узл.
- `site/src/components/ui/Reveal.tsx` — 5 узл.
- `site/src/hooks/useSeo.ts` — 5 узл.
- `site/src/pages/Succes.tsx` — 5 узл.
- `site/src/components/sections/CatalogSection.tsx` — 5 узл.
- `site/src/lib/theme.ts` — 5 узл.
- `site/src/components/sections/LeadCapture.tsx` — 4 узл.
- `site/src/components/ui/ModelIcon.tsx` — 4 узл.
- `site/src/components/ui/MagneticButton.tsx` — 4 узл.
- `site/src/data/content.ts` — 4 узл.
- `site/src/pages/Privacy.tsx` — 4 узл.
- `crm/shared/data/saleAgentKnowledge.ts` — 4 узл.
- `site/src/data/aiServices.ts` — 4 узл.
- `crm/shared/data/content.en.ts` — 4 узл.
- `site/src/components/ui/SectionHeading.tsx` — 3 узл.
- `site/src/components/ui/RevealText.tsx` — 3 узл.
- `site/src/components/layout/Footer.tsx` — 3 узл.
- `site/src/data/ui.ts` — 3 узл.
- `site/src/components/sections/Advantages.tsx` — 3 узл.
- `site/src/pages/CatalogPage.tsx` — 3 узл.
- `site/src/pages/ServicePage.tsx` — 3 узл.
- `site/src/components/ui/CookieBanner.tsx` — 3 узл.
- `site/src/components/ui/Marquee.tsx` — 3 узл.
- `site/index.html` — 3 узл.
- `site/src/components/sections/ProcessTabs.tsx` — 3 узл.
- `site/src/components/ui/KeywordOrbit.tsx` — 3 узл.
- `site/src/components/ui/AnimatedCounter.tsx` — 3 узл.
- `site/src/components/sections/ProducingGallery.tsx` — 3 узл.
- `site/src/components/layout/Header.tsx` — 3 узл.
- `site/src/components/sections/Results.tsx` — 3 узл.
- `site/src/lib/internal.ts` — 3 узл.
- `site/src/components/ui/HeroVideo.tsx` — 3 узл.
- `site/src/components/ui/Aurora.tsx` — 2 узл.
- `site/src/pages/PrivacyEn.tsx` — 2 узл.
- `site/src/components/sections/HomeHero.tsx` — 2 узл.
- `site/src/pages/ProductPage.tsx` — 2 узл.
- `site/src/components/ui/ThemeToggle.tsx` — 2 узл.
- `site/src/components/sections/AiServices.tsx` — 2 узл.
- `site/src/pages/Home.tsx` — 2 узл.
- `site/src/components/ui/CustomCursor.tsx` — 2 узл.
- `site/src/pages/Offer.tsx` — 2 узл.
- `site/src/components/sections/AiImplementation.tsx` — 2 узл.
- `site/src/components/sections/ServicesGrid.tsx` — 2 узл.
- `site/src/components/catalog/CatalogItemCard.tsx` — 2 узл.
- `site/src/lib/prerender.ts` — 2 узл.
- `site/src/components/catalog/CatalogModal.tsx` — 2 узл.
- `site/public/yt.html` — 2 узл.
- `site/src/entry-server.tsx` — 2 узл.
- `site/src/App.tsx` — 2 узл.
- `site/src/pages/OfferEn.tsx` — 2 узл.
- `site/src/components/catalog/CartDrawer.tsx` — 2 узл.
- `site/src/pages/PrivacyRoute.tsx` — 2 узл.
- `site/src/components/layout/Layout.tsx` — 2 узл.
- `site/src/components/catalog/CatalogScene.tsx` — 2 узл.
- `site/src/components/sections/ServiceHero.tsx` — 2 узл.
- `site/public/favicon.svg` — 1 узл.
- `site/public/video/ai-services/ai-servers-ru.jpg` — 1 узл.
- `site/public/video/ai-services/ai-websites-en.jpg` — 1 узл.
- `site/public/video/ai-services/automation-ru.jpg` — 1 узл.
- `site/public/video/ai-services/plugins-en.jpg` — 1 узл.
- `site/public/video/ai-services/ai-servers-en.jpg` — 1 узл.
- `site/public/video/ai-services/ai-websites-ru.jpg` — 1 узл.
- `site/public/video/ai-hero-poster.jpg` — 1 узл.
- `site/public/video/ai-services/automation-en.jpg` — 1 узл.
- `site/src/main.tsx` — 1 узл.
- `site/public/video/ai-services/telegram-mini-app-ru.jpg` — 1 узл.
- `site/public/video/ai-services/dashboards-ru.jpg` — 1 узл.
- `site/public/robots.txt` — 1 узл.
- `site/public/video/ai-services/ai-shops-en.jpg` — 1 узл.
- `site/public/video/ai-services/ai-assistants-ru.jpg` — 1 узл.
- `site/public/video/ai-services/plugins-ru.jpg` — 1 узл.
- `site/public/video/production-hero-poster.jpg` — 1 узл.
- `site/public/video/ai-services/telegram-mini-app-en.jpg` — 1 узл.
- `site/public/video/ai-services/web-apps-en.jpg` — 1 узл.
- `site/public/og-image.png` — 1 узл.
- `site/public/video/ai-services/ai-assistants-en.jpg` — 1 узл.
- `site/public/video/ai-services/ai-agents-ru.jpg` — 1 узл.
- `site/public/video/ai-services/saas-en.jpg` — 1 узл.
- `site/public/video/ai-services/saas-ru.jpg` — 1 узл.
- `site/public/video/ai-services/ai-agents-en.jpg` — 1 узл.
- `site/public/video/ai-services/web-apps-ru.jpg` — 1 узл.
- `site/public/video/ai-services/custom-solutions-ru.jpg` — 1 узл.
- `site/public/video/ai-services/ai-shops-ru.jpg` — 1 узл.
- `site/public/video/ai-services/custom-solutions-en.jpg` — 1 узл.
- `site/public/video/ai-services/dashboards-en.jpg` — 1 узл.

## Главные узлы (больше всего связей)

- `useLang()` (site/src/lib/i18n.ts:L24)
- `localePath()` (site/src/lib/i18n.ts:L19)
- `useUi()` (site/src/lib/i18n.ts:L28)
- `SaleWidget()` (site/src/components/sale-agent/SaleWidget.tsx:L174)
- `useSeo()` (site/src/hooks/useSeo.ts:L28)
- `Reveal()` (site/src/components/ui/Reveal.tsx:L13)
- `Auth()` (site/src/pages/Auth.tsx:L222)
- `ProductPage()` (site/src/pages/ProductPage.tsx:L27)
- `CatalogModal()` (site/src/components/catalog/CatalogModal.tsx:L11)
- `LeadCapture()` (site/src/components/sections/LeadCapture.tsx:L26)
- `MagneticButton()` (site/src/components/ui/MagneticButton.tsx:L18)
- `App()` (site/src/App.tsx:L18)

## Кто зависит от раздела (менять осторожно)

- **Запись на встречу** (8): `POLICY_PATH`, `PhoneField()`, `PhoneField.tsx`, `privacy.ts`
- **Заявки и клиенты** (6): `PhoneField()`, `PhoneField.tsx`
- **Данные и инфраструктура** (4): `content.en.ts`, `services`, `services.ts`, `servicesEn`
- **Оболочка админки** (2): `services`, `services.ts`

## Типичные задачи этого раздела

- тексты и страницы
- форма заявки
- аналитика

Если задача задевает несколько разделов, вести её по одному разделу за сессию: сначала тот, от которого зависят остальные (см. «Кто зависит от раздела»).
