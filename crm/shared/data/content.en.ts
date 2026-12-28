import type { Advantage, ProcessStep, Service, Stat } from './services.js'

type ServiceText = Pick<
  Service,
  | 'navLabel'
  | 'kicker'
  | 'title'
  | 'tagline'
  | 'heroNote'
  | 'heroVideo'
  | 'keywords'
  | 'offersTitle'
  | 'offersLead'
  | 'offers'
  | 'advantagesLead'
  | 'advantages'
  | 'processLead'
  | 'process'
  | 'stats'
  | 'quote'
  | 'ctaTitle'
  | 'ctaText'
  | 'aiBlock'
  | 'pricing'
>

export const servicesEn: Record<string, ServiceText> = {
  producing: {
    navLabel: 'Producing',
    kicker: 'Project producing',
    title: ['We turn an idea', 'into a project', 'that pays off'],
    tagline:
      'We take on the entire path of a creative project — from meaning and concept to release and first revenue. Artists, media projects, collaborations, shows.',
    heroNote: 'From idea to release — turnkey',
    heroVideo: { src: '/video/producing/offers-en.mp4', poster: '/video/producing/offers-en.jpg', portrait: true },
    keywords: ['Strategy', 'Casting', 'Budget', 'Team', 'Release', 'Monetization'],
    offersTitle: 'Producing services',
    offersLead:
      'Eight directions — from script and strategy to launching a business and automating sales. Take one, or put the whole project together.',
    offers: [
      {
        key: 'producing-scripts',
        title: 'Creative script development',
        text: 'Content plan, advertising, sales videos.',
      },
      {
        key: 'producing-strategies',
        title: 'Creative strategy development',
        text: 'Marketing, project, growth, management and scaling strategies, plus personal brand development.',
      },
      {
        key: 'producing-visual',
        title: 'Visual concept development',
        text: 'Brand book, visual guide, social media design.',
      },
      {
        key: 'producing-business',
        title: 'Business project producing',
        text: 'Turnkey business development: owner unpacking, deep research, product packaging.',
        points: [
          'Archetyping',
          'Positioning',
          'Conceptual design',
          'Communication strategy',
          'Inside/outside interaction tools',
          'Monetization',
          'Scaling',
        ],
      },
      {
        key: 'producing-media',
        title: 'Media project producing',
        text: 'Creative concept, artistic content, team selection.',
        points: ['Media planning', 'Budgeting', 'Monetization'],
      },
      {
        key: 'producing-client-service',
        title: 'Customer service producing',
        text: 'Creative concept and communication scripts, equipping with tools.',
        points: ['Team management', 'AI-based sales building'],
      },
      {
        key: 'producing-sales-automation',
        title: 'Sales funnel automation',
        text: 'AI-powered sales automation: process audit, finding and implementing sales tools, growth points, scaling results.',
      },
      {
        key: 'producing-game-mechanics',
        title: 'Game mechanics development',
        text: 'We design game mechanics for team management and customer engagement. Hit your targets while playing.',
      },
    ],
    advantagesLead:
      'Producing is not "help with an idea" — it is systematic, result-driven work at every stage.',
    advantages: [
      {
        title: 'Full management cycle',
        text: 'We handle strategy, budget, team and timelines — you control the meaning, we control the process.',
      },
      {
        title: 'The right people at the right time',
        text: 'We assemble a team for the task from a proven pool: directors, artists, authors, venues, contractors.',
      },
      {
        title: 'Packaged for the market',
        text: 'We shape a product that investors, partners and audiences understand from the very first presentation.',
      },
      {
        title: 'Monetization from day one',
        text: "We calculate the project's unit economics before production starts, not after the budget is spent.",
      },
    ],
    processLead: 'How a producing project works',
    process: [
      {
        step: '01',
        title: 'Diagnostics and concept',
        text: 'We break the idea down to its essence: audience, value, what sets it apart. We shape the concept and positioning.',
        points: ['Market and competitor analysis', 'Defining the core of the project', 'Potential and risk assessment'],
      },
      {
        step: '02',
        title: 'Production plan',
        text: 'We build a roadmap: stages, budget, team, monetization points, key dates.',
        points: ['Budget and funding structure', 'Schedule', 'Monetization model'],
      },
      {
        step: '03',
        title: 'Team assembly and launch',
        text: 'We bring in the right specialists, start production and personally oversee every stage.',
        points: ['Team and partner selection', 'Production management', 'Quality and deadline control'],
      },
      {
        step: '04',
        title: 'Release and promotion',
        text: 'We bring the project to its audience together with the promotion team — from announcement to first results.',
        points: ['Release strategy', 'Sync with the promo campaign', 'Post-analytics and next step'],
      },
    ],
    stats: [
      { value: '40', suffix: '+', label: 'projects delivered' },
      { value: '96', suffix: '%', label: 'projects delivered on time' },
      { value: '12', suffix: ' yrs', label: 'team experience in the industry' },
    ],
    quote: {
      text: "ST96 didn't just \"help with an idea\" — they built a process that investors believed in.",
      author: 'Founder of a media project',
    },
    ctaTitle: 'Have an idea that needs a producer?',
    ctaText: "Tell us about your project — in 30 minutes we'll review its potential and give you an honest assessment.",
  },
  promotion: {
    navLabel: 'Commercial promotion',
    kicker: 'Commercial promotion',
    title: ['We promote so that', 'it shows', 'in the numbers'],
    tagline:
      'We build promo campaigns that move business metrics, not just reach. Strategy, creative and media buying — in one pair of hands.',
    heroNote: 'Promotion tied to sales',
    keywords: ['Reach', 'Conversion', 'Creative', 'Media plan', 'ROI', 'Audience'],
    advantagesLead:
      "Promotion for reach alone looks nice but doesn't pay off. We count every ruble in the media plan.",
    advantages: [
      {
        title: 'Strategy built from the business goal',
        text: 'We start not with creative but with the number you need: sales, leads, awareness, repeat purchases.',
      },
      {
        title: 'Multichannel reach',
        text: 'Digital, outdoor, influencers, event promo, retail marketing — we build a media mix for your audience, not from a template.',
      },
      {
        title: 'Creative that sells',
        text: 'Every idea is tested with the question "why would anyone buy this" — before it goes into production.',
      },
      {
        title: 'Transparent analytics',
        text: 'Weekly dashboards per channel: what worked, what we switch off, where we move the budget.',
      },
    ],
    processLead: 'How a promo campaign is built',
    process: [
      {
        step: '01',
        title: 'Audit and goals',
        text: 'We study your business, audience and competitors. We set a measurable campaign goal.',
        points: ['Analysis of current channels', 'Audience profile', 'Campaign KPIs'],
      },
      {
        step: '02',
        title: 'Strategy and media plan',
        text: 'We assemble the mix of channels, messages and budget with a forecast of reach and cost per result.',
        points: ['Media mix and budgeting', 'Key messages', 'Flight calendar'],
      },
      {
        step: '03',
        title: 'Production and launch',
        text: 'We make the creative in-house — no outside contractors and no loss of quality control.',
        points: ['Creative concepts', 'Production of materials', 'Channel setup and launch'],
      },
      {
        step: '04',
        title: 'Optimization and reporting',
        text: 'We run the campaign in real time and shift budget toward what works.',
        points: ['Weekly analytics', 'A/B tests of creatives', 'Final ROI report'],
      },
    ],
    stats: [
      { value: '3.4', suffix: 'x', label: 'average ROMI growth for clients' },
      { value: '85', suffix: '+', label: 'campaigns launched' },
      { value: '15', suffix: 'M+', label: 'reach over the past year' },
    ],
    quote: {
      text: 'For the first time, marketing stopped being "costs" and became a line that brings in money.',
      author: 'Marketing director, retail',
    },
    ctaTitle: 'Want promotion that is counted in money?',
    ctaText: "Send us a brief — we'll build a media plan with a result forecast in 3 days.",
  },
  production: {
    navLabel: 'Production',
    kicker: 'Production',
    title: ['We shoot what', 'stops the', 'scroll'],
    tagline:
      'Video, photo and content, full cycle: script, shooting, editing, graphics. One team — from brief to final file.',
    heroNote: 'Full-cycle content production',
    keywords: ['Script', 'Lighting', 'Editing', 'Graphics', 'Sound', 'Color grading'],
    advantagesLead:
      'Production is more than a camera. It is script, lighting, editing and deadline discipline in one place.',
    advantages: [
      {
        title: 'In-house team and equipment',
        text: 'Directors, camera operators, editors and motion designers on staff — no "we will gather freelancers for the project".',
      },
      {
        title: 'From idea to final file',
        text: 'Script, storyboard, shooting, editing, color grading, graphics and sound — one managed process.',
      },
      {
        title: 'Any format and scale',
        text: 'Commercials, series, music videos, product shoots, event content — we adapt the process to the task.',
      },
      {
        title: 'Deadlines fixed in the contract',
        text: 'A schedule with checkpoints — you always know what stage the project is at.',
      },
    ],
    processLead: 'How production works',
    process: [
      {
        step: '01',
        title: 'Pre-production',
        text: 'Script, storyboard, casting, locations and estimate — we fix everything before the first shooting day.',
        points: ['Script and storyboard', 'Casting and locations', 'Estimate and schedule'],
      },
      {
        step: '02',
        title: 'Shooting',
        text: 'We work with our own equipment and team, keeping to the schedule and quality standard on set.',
        points: ['Directing and cinematography', 'Light and sound', 'Footage control'],
      },
      {
        step: '03',
        title: 'Post-production',
        text: 'Editing, color grading, graphics and sound design — we bring the material to final quality.',
        points: ['Editing and color grading', 'Motion graphics and VFX', 'Sound design'],
      },
      {
        step: '04',
        title: 'Adaptation and delivery',
        text: 'We prepare versions for every format and platform you need and deliver with the project source files.',
        points: ['Versions for distribution channels', 'Final delivery of materials', 'Source archive'],
      },
    ],
    stats: [
      { value: '250', suffix: '+', label: 'projects in the portfolio' },
      { value: '48', suffix: ' h', label: 'average time to a first draft' },
      { value: '98', suffix: '%', label: 'of clients come back' },
    ],
    quote: {
      text: "We haven't seen this speed and editing quality from any other production team.",
      author: 'Brand manager, FMCG',
    },
    ctaTitle: 'Need production you can rely on?',
    ctaText: "Describe the task — we'll come back with a concept and estimate within 48 hours.",
  },
  ai: {
    navLabel: 'AI development',
    kicker: 'AI-based development',
    title: ['We build products', 'that think faster', 'than the market'],
    tagline:
      'We design and develop AI-based software: from process automation to your own AI products.',
    heroNote: 'AI solutions from prototype to production',
    keywords: ['Data', 'Model', 'Automation', 'Integration', 'Prototype', 'Scaling'],
    advantagesLead:
      'AI is a tool, not hype. We apply it where it really changes unit economics.',
    advantages: [
      {
        title: 'A product approach, not a "pilot" one',
        text: "We calculate value and ROI at the prototype stage — we don't build demos for the sake of demos.",
      },
      {
        title: 'Full technology stack',
        text: 'LLM integrations, computer vision, automation, custom models and classic backend — whatever the task needs.',
      },
      {
        title: 'Interface design for AI products',
        text: 'UX for AI products is a discipline of its own. We design interfaces that users trust.',
      },
      {
        title: 'Support after launch',
        text: "Model fine-tuning, quality monitoring and scaling — we support the product, we don't hand it over and leave.",
      },
    ],
    processLead: 'How an AI product is built',
    process: [
      {
        step: '01',
        title: 'AI audit and hypotheses',
        text: 'We look for places where AI gives a measurable effect: time, money, quality. We formulate and prioritize hypotheses.',
        points: ['Process and data analysis', 'AI applicability assessment', 'Hypothesis prioritization by ROI'],
      },
      {
        step: '02',
        title: 'Prototype',
        text: 'We build a working prototype on real data to test the hypothesis before full development.',
        points: ['Model and architecture choice', 'MVP on real data', 'Quality metrics'],
      },
      {
        step: '03',
        title: 'Product development',
        text: 'We build the production solution: backend, interfaces, integrations, infrastructure and data security.',
        points: ['Architecture and integrations', 'Interface and UX', 'Testing and security'],
      },
      {
        step: '04',
        title: 'Launch and growth',
        text: 'We deploy to production, watch model metrics and iteratively improve quality and speed.',
        points: ['Deployment and monitoring', 'Model fine-tuning', 'Product development roadmap'],
      },
    ],
    stats: [
      { value: '20', suffix: '+', label: 'AI solutions implemented' },
      { value: '35', suffix: '%', label: 'average cost reduction' },
      { value: '6', suffix: ' wks', label: 'to the first prototype' },
    ],
    quote: {
      text: 'We got not a presentation about AI but a working product that paid for itself within a quarter.',
      author: 'CTO, fintech company',
    },
    ctaTitle: 'Have a process worth automating?',
    ctaText: "Describe the task — we'll run a free AI audit and show where the effect is hidden.",
  },
  support: {
    navLabel: 'Support',
    kicker: 'AI-powered support',
    title: ['Support that', 'makes edits', 'in minutes'],
    tagline:
      'We launched an automated AI-powered support system. Your website, catalog, online store or landing page gets updated from a single request — in minutes, with no contractors and no waiting.',
    heroNote: 'Edits from a single request — in minutes',
    keywords: ['Edits', 'Updates', 'AI support', 'Website', 'Store', 'Speed', 'Automation'],
    pricing: {
      title: 'Support plans',
      lead: 'Connect your project and make edits from a single request. Annual billing — save 20%.',
      plans: [
        {
          key: 'support-basic',
          name: 'Basic',
          tagline: 'For landing pages and small sites',
          price: 320,
          features: [
            { label: 'Projects', value: '1' },
            { label: 'Content edits per month', value: '10' },
            { label: 'New features per month', value: '—' },
            { label: 'Specialist consultations', value: '3' },
          ],
        },
        {
          key: 'support-standard',
          name: 'Standard',
          tagline: 'For catalogs and online stores',
          price: 560,
          features: [
            { label: 'Projects', value: '1' },
            { label: 'Content edits per month', value: '20' },
            { label: 'New features per month', value: '5' },
            { label: 'Specialist consultations', value: '5' },
          ],
        },
        {
          key: 'support-professional',
          name: 'Professional',
          tagline: 'For growing projects',
          price: 720,
          featured: true,
          features: [
            { label: 'Projects', value: '2' },
            { label: 'Content edits per month', value: '30' },
            { label: 'New features per month', value: '10' },
            { label: 'Specialist consultations', value: '10' },
          ],
        },
        {
          key: 'support-ultimate',
          name: 'Ultimate',
          tagline: 'For platforms and complex products',
          price: 1025,
          features: [
            { label: 'Projects', value: '3' },
            { label: 'Content edits per month', value: '60' },
            { label: 'New features per month', value: '15' },
            { label: 'Specialist consultations', value: '∞' },
          ],
        },
      ],
      enterprise: {
        title: 'Enterprise',
        tagline: 'For companies with complex products and multiple projects',
        features: ['Unlimited projects', 'Dedicated agent and priority', 'Custom SLA and security', 'Custom credit volume'],
      },
      topups: {
        title: 'Buy extra credits',
        lead: 'Ran out of your monthly allowance? Top up your credit balance without changing plans.',
        bundles: [
          { amount: 500, price: 150 },
          { amount: 1000, price: 300 },
          { amount: 2500, price: 750 },
        ],
      },
    },
    advantagesLead: 'Support is not "finding an available developer" — it is a system that makes edits immediately.',
    advantages: [
      {
        title: 'Edits of any level — in minutes',
        text: 'Edits and improvements of any complexity are made from a single request, with no queues and no waiting for weeks.',
      },
      {
        title: 'Affordable plan pricing',
        text: 'Transparent plans at a fair price — cheaper than an in-house developer and one-off contractors.',
      },
      {
        title: 'No routine, no searching for specialists',
        text: 'No need to find a contractor, assign tasks or dive into development — the system and AI take the routine off your hands.',
      },
      {
        title: 'No long briefs and approvals',
        text: 'One request instead of a multi-page spec: describe the task in plain words and get a finished result.',
      },
      {
        title: 'Budget savings on growth',
        text: 'You optimize spending on the development, growth and maintenance of your digital tools.',
      },
      {
        title: 'Precision and quality',
        text: 'The highest precision of execution and quality control at every stage.',
      },
    ],
    processLead: 'How support works',
    process: [
      {
        step: '01',
        title: 'We connect the system',
        text: 'We audit your website or product and set up the AI support system for your platform.',
        points: ['Platform audit', 'AI system setup', 'Access and workflow'],
      },
      {
        step: '02',
        title: 'One request',
        text: 'You describe the task in plain words — no brief, no spec and no long approval chain.',
        points: ['A free-form request', 'No technical description', 'No approval chain'],
      },
      {
        step: '03',
        title: 'AI makes the edit',
        text: 'The system makes the edit within minutes, with quality control at every stage.',
        points: ['Done in minutes', 'Quality control', 'Checked on every device'],
      },
      {
        step: '04',
        title: 'Result and growth',
        text: 'You get the finished edit, then continuous maintenance and growth without downtime.',
        points: ['A finished edit', '24/7 maintenance', 'A product growth plan'],
      },
    ],
    stats: [
      { value: '5', suffix: ' min', label: 'average time for an edit' },
      { value: '24', suffix: '/7', label: 'support system always on' },
      { value: '70', suffix: '%', label: 'average savings on maintenance' },
    ],
    quote: {
      text: 'Every edit used to take days and back-and-forth with a contractor. Now it is one request, and it is done in a couple of minutes.',
      author: 'Online store owner',
    },
    ctaTitle: 'Need support that keeps up?',
    ctaText: 'We will connect the support system and make your first edit the same day you reach out.',
    aiBlock: {
      kicker: 'AI implementation',
      title: 'Take your business to the next level',
      lead: 'Support is just the start. We will take AI deeper: into customer service, sales, management and project management.',
      points: [
        {
          title: 'We will build a strategy',
          text: 'An AI strategy for your business goals: where AI gives a measurable effect and how to get it.',
        },
        {
          title: 'We will adapt your existing resources',
          text: 'Website, catalog, online store and internal systems — we will embed AI where you already work.',
        },
        {
          title: 'We will rework the technical side',
          text: 'Integrations, process automation and infrastructure — we will prepare the foundation for AI.',
        },
        {
          title: 'We will build management and analytics',
          text: 'A convenient management system and transparent dashboards to see results in numbers.',
        },
      ],
    },
  },
  'sale-ai-agent': {
    navLabel: 'Sale AI agent',
    kicker: 'AI salesperson on your website',
    title: ['An AI salesperson', 'that takes visitors', 'to a request 24/7'],
    tagline:
      'Installs on your website in 10 minutes: picks products, answers questions and takes the visitor all the way to a request — around the clock, without growing the team.',
    heroNote: 'Set up in 10 minutes',
    keywords: ['AI salesperson', 'Widget', 'Catalog', 'Leads', 'Requests', '24/7', 'Automation'],
    pricing: {
      title: 'Sale AI agent plans',
      lead: '',
      plans: [
        {
          key: 'agent-start',
          name: 'Start',
          tagline: 'For a first launch on a website',
          price: 100,
          units: 333,
          features: [
            { label: 'Websites', included: true, hint: 'Number of websites: 1' },
            { label: 'Scenarios', included: true, hint: 'Product matching and FAQ answers' },
            { label: 'Integrations', included: true, hint: 'Website parsing' },
            { label: 'AI model choice', included: false, hint: 'Available on the Professional and Business plans' },
            { label: 'Support', included: false, hint: 'Available on the Basic, Professional and Business plans' },
            { label: 'Custom setup', included: false, hint: 'Available on the Professional and Business plans' },
            { label: 'Voice control', included: false, hint: 'Available on the Professional and Business plans' },
          ],
        },
        {
          key: 'agent-basic',
          name: 'Basic',
          tagline: 'For a small store',
          price: 245,
          units: 817,
          features: [
            { label: 'Websites', included: true, hint: 'Number of websites: 1' },
            { label: 'Scenarios', included: true, hint: 'Matching, FAQ, quiz and lead generation' },
            { label: 'Integrations', included: true, hint: 'Website parsing and feeds' },
            { label: 'AI model choice', included: false, hint: 'Available on the Professional and Business plans' },
            { label: 'Support', included: true, hint: 'Basic ticket-based support' },
            { label: 'Custom setup', included: false, hint: 'Available on the Professional and Business plans' },
            { label: 'Image recognition', included: false, hint: 'Understanding images and screenshots in the chat' },
            { label: 'Voice control', included: false, hint: 'Available on the Professional and Business plans' },
          ],
        },
        {
          key: 'agent-professional',
          name: 'Professional',
          tagline: 'For a growing business',
          price: 480,
          featured: true,
          units: 1600,
          features: [
            { label: 'Websites', included: true, hint: 'Number of websites: 1' },
            { label: 'Second website', included: true, hint: 'Discount on connecting a second agent — 25%' },
            { label: 'Scenarios', included: true, hint: 'All scenarios, including upsell and cart' },
            { label: 'Integrations', included: true, hint: 'API and database' },
            { label: 'AI model choice', included: true, hint: 'Models of Claude Sonnet 5.5 class and similar' },
            { label: 'Support', included: true, hint: 'Dedicated support line' },
            { label: 'Custom setup', included: true, hint: 'Agent setup for your brand and tasks' },
            { label: 'Voice control', included: true, hint: 'Voice input and spoken agent replies' },
            { label: 'Extras', included: true, hint: 'A/B tests and priority' },
          ],
        },
        {
          key: 'agent-business',
          name: 'Business',
          tagline: 'For multiple directions and white-label',
          price: 780,
          units: 2600,
          features: [
            { label: 'Websites', included: true, hint: 'Number of websites: 1' },
            { label: 'Second website', included: true, hint: 'Discount on connecting a second agent — 35%' },
            { label: 'Scenarios', included: true, hint: 'All scenarios, including custom ones' },
            { label: 'Integrations', included: true, hint: 'Plugin and CRM' },
            { label: 'AI model choice', included: true, hint: 'Models of Claude Sonnet 5.5 / Opus 5.5 class and similar' },
            { label: 'Support', included: true, hint: 'Dedicated support line' },
            { label: 'Custom setup', included: true, hint: 'Agent setup for your brand and tasks' },
            { label: 'Voice control', included: true, hint: 'Voice input and spoken agent replies' },
            { label: 'Extras', included: true, hint: 'White-label and your own brand' },
          ],
        },
      ],
      enterprise: {
        title: 'Enterprise',
        tagline: 'For companies with several websites and custom requirements',
        features: ['Unlimited websites', 'Dedicated manager and priority', 'Custom SLA and security', 'Custom credit volume'],
      },
      topups: {
        title: 'Buy extra credits',
        lead: 'Ran out of your monthly allowance? Buy extra credits without changing plans — 0.30 BYN per credit.',
        listRate: 0.3,
        topupRate: 0.3,
        bundles: [
          { amount: 500, price: 150 },
          { amount: 1000, price: 300 },
          { amount: 2500, price: 750 },
        ],
      },
    },
    advantagesLead: 'The Sale AI agent is not a scripted chatbot — it is a salesperson that knows your catalog and drives to a request.',
    advantages: [
      {
        title: 'Set up in 10 minutes',
        text: 'One line on the website and the agent is live — no access to code or the database, no waiting for developers.',
      },
      {
        title: 'Knows your catalog',
        text: 'It reads products and services from the website, answers on prices and availability, and suggests alternatives.',
      },
      {
        title: 'Drives to a request',
        text: 'Handles objections, offers the next step and sends the lead to your CRM or inbox.',
      },
      {
        title: 'Works 24/7',
        text: 'Answers instantly at any hour — no days off, sick leaves or team growth.',
      },
      {
        title: 'Speaks the customer language',
        text: 'Russian, English and more — the agent adapts to the visitor.',
      },
      {
        title: 'Transparent analytics',
        text: 'Conversations, leads and conversion in the cabinet, with clear stats for every website.',
      },
    ],
    processLead: 'How to connect the agent',
    process: [
      {
        step: '01',
        title: 'Send a request',
        text: 'Tell us your website and task — the manager gets in touch and opens your cabinet.',
        points: ['Request from the website', 'Plan confirmation', 'Cabinet access'],
      },
      {
        step: '02',
        title: 'The agent studies the catalog',
        text: 'It collects products and services from the website automatically — no code or database access needed.',
        points: ['Catalog parsing', 'Card review', 'Tone setup'],
      },
      {
        step: '03',
        title: 'You embed the widget',
        text: 'One line on the website and the agent appears in the corner, starting conversations with visitors.',
        points: ['One line of code', 'Look and feel setup', 'Device checks'],
      },
      {
        step: '04',
        title: 'You get requests',
        text: 'The agent sells around the clock while you see conversations, leads and conversion in the cabinet.',
        points: ['Leads in CRM', '24/7 reports', 'Extra credits'],
      },
    ],
    stats: [
      { value: '10', suffix: ' min', label: 'to connect the agent' },
      { value: '24', suffix: '/7', label: 'conversations with visitors' },
      { value: '3', suffix: '×', label: 'more requests without a bigger team' },
    ],
    quote: {
      text: 'The agent answers at night and on weekends — in the first month it closed three times more requests than one manager could handle.',
      author: 'Online store owner',
    },
    ctaTitle: 'Want your website to sell around the clock?',
    ctaText: 'We will connect the Sale AI agent and start the first conversations on the day you reach out.',
  },
}

export const homeEn: {
  advantagesLead: string
  advantages: Advantage[]
  processLead: string
  process: ProcessStep[]
  stats: Stat[]
  quote: { text: string; author: string }
} = {
  advantagesLead:
    'Four directions, one team and a single art director per project — instead of a chain of disconnected contractors.',
  advantages: [
    {
      title: 'Full cycle under one roof',
      text: 'From meaning and strategy to the final product — without losing context between contractors.',
    },
    {
      title: 'Creative and technology in one team',
      text: 'Producers, marketers, the production crew and AI engineers work in sync on a single task.',
    },
    {
      title: 'Solutions that are counted in numbers',
      text: 'Every stage is tied to a measurable result — budget, timing, ROI and product metrics.',
    },
    {
      title: 'Flexible scale for the task',
      text: 'From a one-off shoot to full producing of an AI product — we bring exactly the expertise you need.',
    },
  ],
  processLead: 'How working with the studio goes',
  process: [
    {
      step: '01',
      title: 'Brief and diagnostics',
      text: 'We dive into the task, audience and business goals, and define the format of cooperation and the directions needed.',
      points: ['Task and context review', 'Potential and risk assessment', 'Format and team composition'],
    },
    {
      step: '02',
      title: 'Strategy and plan',
      text: 'We assemble a roadmap and a team for the result — from producing and promo to AI development.',
      points: ['Project roadmap', 'Budget and resources', 'Key success metrics'],
    },
    {
      step: '03',
      title: 'Delivery',
      text: 'Production, the promo campaign and development run in parallel and in sync under a single art director.',
      points: ['Unified project management', 'Synchronization of directions', 'Quality and deadline control'],
    },
    {
      step: '04',
      title: 'Result and growth',
      text: 'We deliver the result, measure the effect and propose the next step for scaling.',
      points: ['Delivery and post-analytics', 'Effect measurement', 'Project development plan'],
    },
  ],
  stats: [
    { value: '90', suffix: '+', label: 'projects delivered' },
    { value: '4', label: 'directions under one roof' },
    { value: '96', suffix: '%', label: 'of clients return with a new project' },
  ],
  quote: {
    text: 'ST96 is a rare case where producing, marketing, production and development truly speak the same language.',
    author: 'Managing partner, studio client',
  },
}
