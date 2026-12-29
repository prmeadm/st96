/*!
 * Sale AI-агент ST96 — встраиваемый виджет для сайта клиента.
 * Подключение: <script src="https://st96.by/embed/sale-agent.js" data-agent-key="sa_…" data-lang="ru" defer></script>
 * Без зависимостей, без eval и CDN. Стили изолированы Shadow DOM.
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script) {
    var all = document.querySelectorAll('script[data-agent-key]');
    script = all[all.length - 1] || null;
  }
  if (!script) return;

  var KEY = (script.getAttribute('data-agent-key') || '').trim();
  if (!/^sa_[a-z0-9]{8,64}$/i.test(KEY)) {
    console.warn('[ST96 AI] Не задан корректный data-agent-key — виджет не запущен.');
    return;
  }
  if (window.__st96SaleAgent && window.__st96SaleAgent.key === KEY) return;

  var HOST = script.getAttribute('data-host') || '';
  if (!HOST) {
    try {
      HOST = new URL(script.src, location.href).origin;
    } catch (e) {
      HOST = 'https://st96.by';
    }
  }
  HOST = HOST.replace(/\/+$/, '');
  var FORCED_LANG = (script.getAttribute('data-lang') || '').toLowerCase();

  var T = {
    ru: {
      open: 'Открыть чат с AI-агентом',
      close: 'Закрыть чат',
      title: 'AI-агент',
      online: 'Онлайн · отвечает сразу',
      placeholder: 'Напишите сообщение…',
      send: 'Отправить',
      typing: 'Агент печатает…',
      leadCta: 'Оставить заявку',
      voice: 'Сказать голосом',
      voiceOn: 'Озвучивать ответы',
      voiceOff: 'Озвучивание включено',
      leadTitle: 'Оставить заявку',
      leadHint: 'Менеджер свяжется с вами.',
      name: 'Имя',
      contact: 'Телефон, email или Telegram',
      consent: 'Согласен на обработку персональных данных',
      submit: 'Отправить',
      cancel: 'Отмена',
      leadOk: 'Спасибо! Заявка отправлена — менеджер свяжется с вами.',
      leadErr: 'Не удалось отправить. Проверьте контакт и попробуйте ещё раз.',
      consentErr: 'Нужно согласие на обработку данных.',
      contactErr: 'Укажите телефон, email или Telegram.',
      paused: 'Агент временно приостановлен.',
      noCredits: 'Агент временно недоступен. Попробуйте позже или оставьте заявку.',
      llmErr: 'Не получилось ответить. Нажмите «Повторить» — или оставьте заявку, мы свяжемся с вами.',
      rate: 'Слишком много сообщений. Подождите минуту.',
      rateDay: 'Слишком много сообщений с вашего адреса на сегодня. Попробуйте завтра.',
      challengeErr: 'Не удалось пройти проверку. Обновите страницу и попробуйте ещё раз.',
      netErr: 'Нет связи. Проверьте интернет и попробуйте ещё раз.',
      retry: 'Повторить',
      greetingFallback: 'Здравствуйте! Чем могу помочь?',
      privacy: 'Политика конфиденциальности',
      powered: 'AI-агент',
      madeBy: 'Разработано',
      newChat: 'Новый чат',
      actOpen: 'Открываю',
      actShow: 'Показываю',
      actCart: 'Добавляю в корзину',
      added: 'Добавлено в корзину',
      addToCart: 'В корзину',
      openProduct: 'Открыть',
      cartFailed: 'Не удалось добавить в корзину — откройте товар и добавьте вручную.',
      cartNoPrice: 'Цену уточнит менеджер',
    },
    en: {
      open: 'Open AI chat',
      close: 'Close chat',
      title: 'AI agent',
      online: 'Online · replies instantly',
      placeholder: 'Type a message…',
      send: 'Send',
      typing: 'Agent is typing…',
      leadCta: 'Leave a request',
      voice: 'Speak your question',
      voiceOn: 'Read replies aloud',
      voiceOff: 'Voice is on',
      leadTitle: 'Leave a request',
      leadHint: 'Our manager will contact you.',
      name: 'Name',
      contact: 'Phone, email or Telegram',
      consent: 'I agree to personal data processing',
      submit: 'Send',
      cancel: 'Cancel',
      leadOk: 'Thank you! Your request has been sent.',
      leadErr: 'Could not send. Check your contact and try again.',
      consentErr: 'Consent is required.',
      contactErr: 'Please enter a phone, email or Telegram.',
      paused: 'The agent is paused.',
      noCredits: 'The agent is temporarily unavailable. Try later or leave a request.',
      llmErr: 'Could not get a reply. Tap Retry — or leave a request and we will contact you.',
      rate: 'Too many messages. Please wait a minute.',
      rateDay: 'Too many messages from your address today. Please try again tomorrow.',
      challengeErr: 'Could not complete the check. Please reload the page and try again.',
      netErr: 'Connection problem. Check your internet and try again.',
      retry: 'Retry',
      greetingFallback: 'Hello! How can I help?',
      privacy: 'Privacy policy',
      powered: 'AI agent',
      madeBy: 'Made by',
      newChat: 'New chat',
      actOpen: 'Opening',
      actShow: 'Showing',
      actCart: 'Adding to cart',
      added: 'Added to cart',
      addToCart: 'Add to cart',
      openProduct: 'Open',
      cartFailed: 'Could not add to cart — open the product and add it manually.',
      cartNoPrice: 'The manager will confirm the price',
    },
  };

  var CSS = [
    ':host{all:initial}',
    '*,*::before,*::after{box-sizing:border-box}',
    '.sa-root{position:fixed;z-index:2147483000;--sa-accent:#d8ff3f;--sa-accent-ink:#0b0b0f;--sa-ink:#0b0b0f;--sa-paper:#ffffff;--sa-mute:#6b6b73;--sa-line:#e6e4dc;--sa-soft:#f5f4ef;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:var(--sa-ink)}',
    '.sa-root[data-pos="right"]{right:20px;bottom:20px}',
    '.sa-root[data-pos="left"]{left:20px;bottom:20px}',
    '.sa-launcher{width:122px;height:122px;border:0;background:transparent;padding:0;cursor:pointer;display:block;filter:drop-shadow(0 14px 20px rgba(0,0,0,.16));transition:transform .2s cubic-bezier(.2,.8,.2,1)}',
    '.sa-launcher:focus-visible{outline:3px solid var(--sa-accent);outline-offset:6px;border-radius:50%}',
    '.sa-launcher .sa-mascot-svg{width:100%;height:100%;display:block;overflow:visible}',
    '.sa-root[data-open="1"] .sa-launcher{transform:translateY(-2px) scale(.94)}',
    '.sa-panel{position:absolute;bottom:136px;width:380px;height:560px;max-height:calc(100vh - 170px);background:var(--sa-paper);border:1px solid var(--sa-line);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.26);display:flex;flex-direction:column;overflow:hidden;opacity:0;transform:translateY(10px) scale(.98);pointer-events:none;transition:opacity .18s ease,transform .18s ease}',
    '.sa-root[data-pos="right"] .sa-panel{right:0}',
    '.sa-root[data-pos="left"] .sa-panel{left:0}',
    '.sa-root[data-open="1"] .sa-panel{opacity:1;transform:none;pointer-events:auto}',
    '.sa-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--sa-line);background:var(--sa-soft)}',
    '.sa-avatar{width:44px;height:44px;border-radius:12px;background:transparent;display:flex;align-items:center;justify-content:center;flex:none;overflow:visible}',
    '.sa-avatar .sa-mascot-svg{width:44px;height:44px;display:block;overflow:visible}',
    '.sa-head-text{min-width:0;flex:1}',
    '.sa-name{font-size:14px;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sa-status{font-size:11.5px;color:var(--sa-mute);display:flex;align-items:center;gap:5px;margin-top:2px}',
    '.sa-dot{width:6px;height:6px;border-radius:50%;background:#22a06b;display:inline-block}',
    '.sa-close{width:32px;height:32px;border-radius:9px;border:0;background:transparent;color:var(--sa-mute);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-close:hover{background:rgba(0,0,0,.06);color:var(--sa-ink)}',
    '.sa-close:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-close svg{width:18px;height:18px}',
    '.sa-new{width:32px;height:32px;border-radius:9px;border:0;background:transparent;color:var(--sa-mute);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-new:hover{background:rgba(0,0,0,.06);color:var(--sa-ink)}',
    '.sa-new:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-new svg{width:17px;height:17px}',
    '.sa-notice{padding:10px 16px;font-size:13px;line-height:1.45;background:#fff4e5;color:#7a4b00;border-bottom:1px solid var(--sa-line)}',
    '.sa-body{flex:1;display:flex;flex-direction:column;min-height:0}',
    '.sa-log{flex:1;overflow-y:auto;padding:16px 14px 8px;display:flex;flex-direction:column;gap:10px;scroll-behavior:smooth}',
    '.sa-msg{max-width:86%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word}',
    '.sa-msg.bot{align-self:flex-start;background:var(--sa-soft);border:1px solid var(--sa-line);border-bottom-left-radius:5px}',
    '.sa-msg.me{align-self:flex-end;background:var(--sa-accent);color:var(--sa-accent-ink);border-bottom-right-radius:5px}',
    '.sa-msg.err{align-self:flex-start;background:#fff1f0;border:1px solid #ffd6d2;color:#8a1f13;font-size:13px}',
    '.sa-msg.sys{align-self:flex-start;font-size:12px;color:var(--sa-mute);padding:0 4px}',
    '.sa-flash{position:absolute;right:0;bottom:140px;max-width:min(300px,calc(100vw - 2rem));background:#0b0b0f;color:#fff;border-radius:14px;padding:9px 13px;font-size:12.5px;line-height:1.35;text-align:left;box-shadow:0 14px 36px rgba(0,0,0,.32);opacity:0;transform:translateY(8px) scale(.98);pointer-events:none;transition:opacity .18s ease,transform .18s ease;cursor:pointer;z-index:3}',
    '.sa-flash.is-on{opacity:.97;transform:none;pointer-events:auto}',
    '.sa-root[data-pos="left"] .sa-flash{right:auto;left:0}',
    '.sa-product{max-width:86%;align-self:flex-start;border:1px solid var(--sa-line);border-radius:14px;background:var(--sa-paper);overflow:hidden}',
    '.sa-product-img{display:block;width:100%;max-height:150px;object-fit:cover;background:var(--sa-soft)}',
    '.sa-product-body{padding:10px 12px 12px}',
    '.sa-product-title{font-size:13.5px;font-weight:700;line-height:1.35}',
    '.sa-product-price{margin-top:3px;font-size:13px;color:var(--sa-mute)}',
    '.sa-product-actions{display:flex;gap:8px;margin-top:10px}',
    '.sa-product-actions .sa-btn{flex:1;min-width:0;padding:8px 10px;font-size:12.5px;line-height:1.25;text-align:center;white-space:normal;overflow-wrap:anywhere}',
    '.sa-added{align-self:flex-start;font-size:12px;color:var(--sa-mute);padding:0 4px}',
    '.sa-typing{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;background:var(--sa-soft);border:1px solid var(--sa-line);border-radius:14px;border-bottom-left-radius:5px}',
    '.sa-typing i{width:6px;height:6px;border-radius:50%;background:var(--sa-mute);animation:sa-b 1s infinite ease-in-out}',
    '.sa-typing i:nth-child(2){animation-delay:.15s}.sa-typing i:nth-child(3){animation-delay:.3s}',
    '@keyframes sa-b{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}',
    '.sa-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px}',
    '.sa-chips:empty{display:none}',
    '.sa-chip{border:1px solid var(--sa-line);background:var(--sa-paper);color:var(--sa-ink);border-radius:999px;padding:6px 11px;font-size:12.5px;cursor:pointer}',
    '.sa-chip:hover{background:var(--sa-soft)}',
    '.sa-hl{outline:3px solid var(--sa-accent);outline-offset:4px;border-radius:10px;transition:outline-color .3s}',
    '.sa-lead{margin:8px 14px 0;border:1px solid var(--sa-line);border-radius:14px;padding:12px;background:var(--sa-soft)}',
    '.sa-lead h3{margin:0 0 2px;font-size:14px}',
    '.sa-lead p{margin:0 0 10px;font-size:12px;color:var(--sa-mute)}',
    '.sa-field{width:100%;border:1px solid var(--sa-line);border-radius:10px;padding:9px 11px;font-size:13.5px;background:var(--sa-paper);color:var(--sa-ink);margin-bottom:8px;font-family:inherit}',
    '.sa-field:focus{outline:2px solid var(--sa-accent);outline-offset:1px}',
    '.sa-consent{display:flex;gap:8px;align-items:flex-start;font-size:12px;line-height:1.4;color:var(--sa-mute);margin:2px 0 10px}',
    '.sa-consent input{margin-top:2px;accent-color:#0b0b0f}',
    '.sa-consent a{color:var(--sa-mute)}',
    '.sa-row{display:flex;gap:8px}',
    '.sa-btn{flex:1;border:0;border-radius:10px;padding:10px 12px;font-size:13.5px;font-weight:700;cursor:pointer;background:var(--sa-accent);color:var(--sa-accent-ink);font-family:inherit}',
    '.sa-btn.ghost{background:transparent;border:1px solid var(--sa-line);color:var(--sa-ink);font-weight:600}',
    '.sa-btn:disabled{opacity:.5;cursor:default}',
    '.sa-btn:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-form{display:flex;gap:8px;align-items:flex-end;padding:10px 14px 6px;border-top:1px solid var(--sa-line);margin-top:8px}',
    '.sa-input{flex:1;resize:none;max-height:110px;min-height:42px;border:1px solid var(--sa-line);border-radius:12px;padding:11px 12px;font-size:14px;line-height:1.4;font-family:inherit;color:var(--sa-ink);background:var(--sa-paper)}',
    '.sa-input:focus{outline:2px solid var(--sa-accent);outline-offset:1px}',
    '.sa-send{width:42px;height:42px;border-radius:12px;border:0;background:var(--sa-accent);color:var(--sa-accent-ink);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-send:disabled{opacity:.45;cursor:default}',
    '.sa-send svg{width:18px;height:18px}',
    '.sa-mic{width:42px;height:42px;border-radius:12px;border:1px solid var(--sa-line);background:var(--sa-paper);color:var(--sa-ink);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-mic svg{width:18px;height:18px}',
    '.sa-mic.is-on{background:var(--sa-accent);border-color:transparent;color:var(--sa-accent-ink)}',
    '.sa-foot-right{display:flex;align-items:center;gap:8px}',
    '.sa-voice{width:32px;height:32px;border-radius:9px;border:0;background:transparent;color:var(--sa-mute);cursor:pointer;font-size:12px;padding:0;line-height:1;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-voice:hover{background:rgba(0,0,0,.06);color:var(--sa-ink)}',
    '.sa-voice:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-voice svg{width:17px;height:17px}',
    '.sa-voice.is-on{color:var(--sa-accent)}',
    '.sa-foot{display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px 16px 8px;font-size:10.5px;color:var(--sa-mute);text-align:center}',
    '.sa-foot a{color:var(--sa-mute)}',
    '.sa-made{display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:var(--sa-mute);line-height:1}',
    '.sa-made:hover .sa-made-text{text-decoration:underline}',
    '.sa-made-logo{display:inline-flex;align-items:center;background:#09090b;color:#f5f4ef;border-radius:999px;padding:2px 7px;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:10px;letter-spacing:-.02em;line-height:1.4}',
    '.sa-made-logo i{font-style:normal;color:#d8ff3f}',
    '.sa-hidden{display:none!important}',
    '.sa-root[data-pos="right"]{right:14px;bottom:8px}',
    '.sa-root[data-pos="left"]{left:14px;bottom:8px}',
    '.sa-root[data-pos="right"] .sa-panel{right:0}',
    '.sa-root[data-pos="left"] .sa-panel{left:0}',
    '.m96-bob{animation:m96-bob 4.6s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:50% 82%;will-change:transform}',
    '@keyframes m96-bob{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-18px) rotate(1.7deg)}}',
    '.m96-breathe{animation:m96-breathe 3.8s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:50% 64%}',
    '@keyframes m96-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.03)}}',
    '.m96-shadow{animation:m96-shadow 4.6s var(--ease-in-out,cubic-bezier(.77,0,.175,1)) infinite;transform-origin:center}',
    '@keyframes m96-shadow{0%,100%{transform:scaleX(1);opacity:.5}50%{transform:scaleX(.86);opacity:.28}}',
    '.m96-look{animation:m96-look 9.5s ease-in-out infinite}',
    '@keyframes m96-look{0%,14%{transform:translateX(0)}24%,34%{transform:translateX(-4px)}44%,58%{transform:translateX(0)}68%,78%{transform:translateX(4px)}88%,100%{transform:translateX(0)}}',
    '.m96-eyes{animation:m96-blink 4.9s infinite;transform-box:fill-box;transform-origin:center}',
    '.m96-gaze{transition:transform .18s ease-out;will-change:transform}',
    '.m96-gaze.is-live .m96-look{animation:none}',
    '.m96-sp{fill:var(--sa-accent,#d8ff3f);stroke:rgba(20,21,14,.3);stroke-width:.8;paint-order:stroke;animation:m96-twinkle 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}',
    '.m96-sp2{animation-delay:.9s}.m96-sp3{animation-delay:1.8s}.m96-sp4{animation-delay:2.5s}',
    '@keyframes m96-twinkle{0%,100%{opacity:.12;transform:scale(.5)}50%{opacity:.95;transform:scale(1)}}',
    '@keyframes m96-blink{0%,93%,100%{transform:scaleY(1)}95.4%{transform:scaleY(.12)}}',
    '.m96-talk{animation:m96-talk .32s ease-in-out infinite;transform-box:fill-box;transform-origin:center}',
    '@keyframes m96-talk{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}',
    '.sa-mascot-svg{overflow:visible}',
    '@media (min-width:640px){.sa-launcher{width:160px;height:160px}.sa-panel{bottom:172px}.sa-flash{bottom:186px}.sa-root[data-pos="right"]{right:20px;bottom:6px}.sa-root[data-pos="left"]{left:20px;bottom:6px}}',
    // Мобильный чат — на весь экран (отступы 8px + безопасные зоны): панель всегда целиком в видимой области,
    // не обрезается при открытой клавиатуре и сдвиге экрана. Поля ввода 16px — iOS не зумит страницу при фокусе.
    '@media (max-width:520px){.sa-root[data-pos="right"],.sa-root[data-pos="left"]{right:0;left:0;bottom:0}.sa-panel{position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));top:calc(8px + env(safe-area-inset-top,0px));width:auto;height:auto;max-height:none;border-radius:18px;border:1px solid var(--sa-line);box-shadow:0 24px 70px rgba(0,0,0,.3)}.sa-input,.sa-field{font-size:16px}.sa-log{overscroll-behavior:contain}.sa-flash{right:8px;left:auto;bottom:140px}.sa-root[data-pos="left"] .sa-flash{left:8px;right:auto}.sa-root[data-pos="right"] .sa-launcher{position:fixed;right:4px;bottom:8px;width:122px;height:122px}.sa-root[data-pos="left"] .sa-launcher{position:fixed;left:4px;bottom:8px;width:122px;height:122px}}',
    '@media (prefers-reduced-motion:reduce){.sa-panel,.sa-launcher{transition:none}.sa-log{scroll-behavior:auto}.sa-typing i{animation:none;opacity:.6}}',
  ].join('\n');

  var ICONS = {
    chat: '<svg class="chat" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.9-.9L3 21l1.9-5.1A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    x: '<svg class="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3L3 10.5l7.5 3L14 21z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  };


  // ── маскот (порт site/src/components/sale-agent/Mascot.tsx) ────────────────
  var M_BODY = [
    { cx: 160, cy: 164, r: 96 },
    { cx: 116, cy: 114, r: 50 },
    { cx: 204, cy: 114, r: 50 },
    { cx: 92, cy: 172, r: 42 },
    { cx: 228, cy: 172, r: 42 },
    { cx: 160, cy: 216, r: 47 }
  ];
  var M_SKIN = {
    acid: ['#FDFFB4', '#EEFF74', '#DDFF4A', '#C3E92F', '#9DBE1C'],
    pink: ['#FFD6EA', '#FF9AD5', '#FF5FA8', '#FF2D95', '#C4126E'],
    violet: ['#EFE9FF', '#B79BFF', '#8B6BFF', '#6547D6', '#4B32A8'],
    paper: ['#FFFFFF', '#F8F7F1', '#EDEBE2', '#D8D5C8', '#C6C3B5'],
    ink: ['#4A4A52', '#333338', '#24242A', '#17171B', '#0C0C0E']
  };
  var M_FACE = { acid: '#14150E', pink: '#14150E', violet: '#14150E', paper: '#14150E', ink: '#D8FF3F' };
  var M_ACC = {
    pink: ['#FFBBD9', '#FF5FA8', '#B01E5E'],
    acid: ['#E9FFA0', '#D8FF3F', '#8FA60F'],
    violet: ['#C9B8FF', '#8B6BFF', '#4B32A8'],
    paper: ['#FFFFFF', '#E7E5DA', '#9A978A'],
    ink: ['#565660', '#14150E', '#000000']
  };
  var M_UID = 0;

  function mEyes(expr, face, ink) {
    var glint = function (cx, cy, r) {
      return ink ? '' : '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#FFFFFF" opacity=".9"/>';
    };
    if (expr === 'happy') {
      return '<path d="M114 160 q12 -16 24 0" fill="none" stroke="' + face + '" stroke-width="6" stroke-linecap="round"/>' +
             '<path d="M182 160 q12 -16 24 0" fill="none" stroke="' + face + '" stroke-width="6" stroke-linecap="round"/>';
    }
    if (expr === 'sleepy') {
      return '<path d="M114 156 h24" fill="none" stroke="' + face + '" stroke-width="6" stroke-linecap="round"/>' +
             '<path d="M182 156 h24" fill="none" stroke="' + face + '" stroke-width="6" stroke-linecap="round"/>';
    }
    if (expr === 'surprised') {
      return ink
        ? '<circle cx="126" cy="153" r="17" fill="' + face + '"/><circle cx="126" cy="154" r="6.5" fill="#0A0A0C"/>' +
          '<circle cx="194" cy="153" r="17" fill="' + face + '"/><circle cx="194" cy="154" r="6.5" fill="#0A0A0C"/>'
        : '<circle cx="126" cy="153" r="15" fill="' + face + '"/>' + glint(122, 147, 4) +
          '<circle cx="194" cy="153" r="15" fill="' + face + '"/>' + glint(190, 147, 4);
    }
    if (expr === 'shy') {
      return ink
        ? '<ellipse cx="128" cy="158" rx="12" ry="15" fill="' + face + '"/><circle cx="128" cy="159" r="5.5" fill="#0A0A0C"/>' +
          '<ellipse cx="192" cy="158" rx="12" ry="15" fill="' + face + '"/><circle cx="192" cy="159" r="5.5" fill="#0A0A0C"/>'
        : '<ellipse cx="128" cy="158" rx="10" ry="13" fill="' + face + '"/>' + glint(125, 153, 3) +
          '<ellipse cx="192" cy="158" rx="10" ry="13" fill="' + face + '"/>' + glint(189, 153, 3);
    }
    if (expr === 'thinking') {
      return ink
        ? '<ellipse cx="126" cy="151" rx="17" ry="20" fill="' + face + '"/><circle cx="127" cy="152" r="7.5" fill="#0A0A0C"/>' +
          '<ellipse cx="194" cy="157" rx="11" ry="14" fill="' + face + '"/><circle cx="194" cy="158" r="5" fill="#0A0A0C"/>'
        : '<ellipse cx="126" cy="151" rx="15" ry="18" fill="' + face + '"/>' + glint(122, 144, 4) +
          '<ellipse cx="194" cy="157" rx="9" ry="12" fill="' + face + '"/>' + glint(191, 153, 2.6);
    }
    return ink
      ? '<ellipse cx="126" cy="154" rx="15" ry="18" fill="' + face + '"/><circle cx="126" cy="155" r="7.5" fill="#0A0A0C"/>' +
        '<ellipse cx="194" cy="154" rx="15" ry="18" fill="' + face + '"/><circle cx="194" cy="155" r="7.5" fill="#0A0A0C"/>'
      : '<ellipse cx="126" cy="154" rx="12" ry="16" fill="' + face + '"/>' + glint(122, 148, 3.4) +
        '<ellipse cx="194" cy="154" rx="12" ry="16" fill="' + face + '"/>' + glint(190, 148, 3.4);
  }

  function mThinkingEye(face, ink, big) {
    if (big) {
      return ink
        ? '<ellipse cx="126" cy="151" rx="17" ry="20" fill="' + face + '"/><circle cx="127" cy="152" r="7.5" fill="#0A0A0C"/>'
        : '<ellipse cx="126" cy="151" rx="15" ry="18" fill="' + face + '"/><circle cx="122" cy="144" r="4" fill="#FFFFFF" opacity=".9"/>';
    }
    return ink
      ? '<ellipse cx="194" cy="157" rx="11" ry="14" fill="' + face + '"/><circle cx="194" cy="158" r="5" fill="#0A0A0C"/>'
      : '<ellipse cx="194" cy="157" rx="9" ry="12" fill="' + face + '"/><circle cx="191" cy="153" r="2.6" fill="#FFFFFF" opacity=".9"/>';
  }

  function mMouth(expr, face, speaking) {
    if (speaking) return '<ellipse class="m96-talk" cx="160" cy="189" rx="9" ry="10" fill="' + face + '"/>';
    if (expr === 'happy') return '<path d="M143 184 q17 19 34 0" fill="none" stroke="' + face + '" stroke-width="5.5" stroke-linecap="round"/>';
    if (expr === 'surprised') return '<ellipse cx="160" cy="190" rx="7" ry="9" fill="' + face + '"/>';
    if (expr === 'sleepy') return '<path d="M152 190 h16" fill="none" stroke="' + face + '" stroke-width="5" stroke-linecap="round"/>';
    if (expr === 'shy') return '<path d="M150 188 q10 8 20 0" fill="none" stroke="' + face + '" stroke-width="4.5" stroke-linecap="round"/>';
    if (expr === 'thinking') return '<ellipse cx="160" cy="189" rx="6" ry="7.5" fill="' + face + '"/>';
    return '<path d="M147 187 q13 11 26 0" fill="none" stroke="' + face + '" stroke-width="5" stroke-linecap="round"/>';
  }

  function mascotSvg(opts) {
    var o = opts || {};
    var theme = M_SKIN[o.theme] ? o.theme : 'acid';
    var skin = M_SKIN[theme];
    var face = M_FACE[theme];
    var ink = theme === 'ink';
    var sc = M_ACC[o.accColor] || M_ACC.pink;
    var acc = o.accessories || [];
    var expr = o.expr || 'neutral';
    var u = 'sa-m' + (++M_UID);
    var id = function (n) { return u + '-' + n; };
    var has = function (a) { return acc.indexOf(a) !== -1; };
    var body = M_BODY.map(function (c) {
      return '<circle cx="' + c.cx + '" cy="' + c.cy + '" r="' + c.r + '"/>';
    }).join('');
    var clip = M_BODY.map(function (c) {
      return '<circle cx="' + c.cx + '" cy="' + c.cy + '" r="' + c.r + '"/>';
    }).join('');
    var shade = ink ? '' :
      '<rect x="40" y="40" width="240" height="240" fill="url(#' + id('shade') + ')"/>' +
      '<ellipse cx="122" cy="106" rx="82" ry="58" fill="url(#' + id('gloss') + ')"/>' +
      '<ellipse cx="102" cy="98" rx="34" ry="23" fill="url(#' + id('gloss2') + ')"/>' +
      '<ellipse cx="160" cy="232" rx="128" ry="40" fill="url(#' + id('low') + ')"/>' +
      '<ellipse cx="160" cy="252" rx="96" ry="18" fill="url(#' + id('low2') + ')"/>';
    var earrings = !has('earrings') ? '' :
      '<g fill="none" stroke="' + sc[1] + '" stroke-width="5" filter="url(#' + id('accDrop') + ')">' +
      '<circle cx="62" cy="170" r="8"/><circle cx="258" cy="170" r="8"/>' +
      '<path d="M56 166 a8 8 0 0 1 6 -4" stroke="#FFFFFF" stroke-width="2" opacity=".45"/>' +
      '<path d="M252 166 a8 8 0 0 1 6 -4" stroke="#FFFFFF" stroke-width="2" opacity=".45"/></g>';
    var scarf = !has('scarf') ? '' :
      '<g filter="url(#' + id('accDrop') + ')">' +
      '<path d="M60 214 Q160 250 260 214" stroke="#000000" stroke-width="18" opacity=".22" filter="url(#' + id('soft6') + ')" fill="none"/>' +
      '<path d="M58 184 Q160 218 262 184 L262 218 Q160 252 58 218 Z" fill="url(#' + id('scf') + ')"/>' +
      '<path d="M62 190 Q160 224 258 190" stroke="' + sc[0] + '" opacity=".55" stroke-width="4" fill="none"/>' +
      '<path d="M60 214 Q160 248 260 214" stroke="' + sc[2] + '" opacity=".3" stroke-width="4" fill="none"/>' +
      '<path d="M96 194 Q100 210 98 216 M126 201 Q130 217 128 223 M194 201 Q190 217 192 223 M224 194 Q220 210 222 216" stroke="' + sc[1] + '" opacity=".35" stroke-width="3" fill="none"/>' +
      '<rect x="140" y="198" width="44" height="40" rx="16" fill="url(#' + id('scfr') + ')"/>' +
      '<path d="M146 206 Q162 200 178 206" stroke="' + sc[0] + '" opacity=".5" stroke-width="4" fill="none"/>' +
      '<path d="M146 226 Q162 232 178 226" stroke="' + sc[2] + '" opacity=".28" stroke-width="4" fill="none"/>' +
      '<path d="M144 232 Q134 256 142 270 L166 270 Q160 252 164 234 Z" fill="url(#' + id('scf') + ')"/>' +
      '<path d="M168 234 Q176 258 172 274 L196 274 Q200 256 190 234 Z" fill="url(#' + id('scf') + ')"/>' +
      '<path d="M156 240 Q152 256 156 266" stroke="' + sc[2] + '" opacity=".25" stroke-width="3" fill="none"/>' +
      '<path d="M182 240 Q186 256 182 270" stroke="' + sc[2] + '" opacity=".22" stroke-width="3" fill="none"/>' +
      '<path d="M149 240 Q145 256 149 266" stroke="' + sc[0] + '" opacity=".45" stroke-width="3" fill="none"/>' +
      '<path d="M143 270 l-1 9 M150 270 v9 M157 270 l1 9 M164 270 l2 9" stroke="url(#' + id('scf') + ')" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M173 274 l-1 9 M180 274 v9 M187 274 l1 9 M194 274 l2 9" stroke="url(#' + id('scf') + ')" stroke-width="4" stroke-linecap="round"/></g>';
    var glasses = !has('glasses') ? '' :
      '<g fill="none" stroke="' + sc[1] + '" stroke-width="5" filter="url(#' + id('accDrop') + ')">' +
      '<rect x="104" y="132" width="44" height="44" rx="16"/><rect x="172" y="132" width="44" height="44" rx="16"/>' +
      '<path d="M148 152 q12 -6 24 0"/><path d="M104 152 q-18 2 -26 12"/><path d="M216 152 q18 2 26 12"/></g>';
    var blush = expr === 'happy' || expr === 'shy'
      ? '<g opacity="' + (expr === 'shy' ? '.5' : '.22') + '"><ellipse cx="100" cy="184" rx="14" ry="8" fill="#FF8A5C"/><ellipse cx="220" cy="184" rx="14" ry="8" fill="#FF8A5C"/></g>'
      : '';
    var star = 'M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z';
    var sparkles = !o.sparkles ? '' :
      '<g class="m96-sparkles">' +
      '<g transform="translate(287 100) scale(1.55)"><path class="m96-sp" d="' + star + '"/></g>' +
      '<g transform="translate(33 152) scale(1.3)"><path class="m96-sp m96-sp2" d="' + star + '"/></g>' +
      '<g transform="translate(277 214) scale(1.15)"><path class="m96-sp m96-sp3" d="' + star + '"/></g>' +
      '</g>';
    var svg =
      '<svg class="sa-mascot-svg" viewBox="0 0 320 320" role="img" aria-label="ST96 AI" focusable="false">' +
      '<defs>' +
      '<radialGradient id="' + id('skin') + '" gradientUnits="userSpaceOnUse" cx="120" cy="96" r="230">' +
      '<stop offset="0%" stop-color="' + skin[0] + '"/><stop offset="22%" stop-color="' + skin[1] + '"/>' +
      '<stop offset="52%" stop-color="' + skin[2] + '"/><stop offset="78%" stop-color="' + skin[3] + '"/>' +
      '<stop offset="100%" stop-color="' + skin[4] + '"/></radialGradient>' +
      '<radialGradient id="' + id('shade') + '" gradientUnits="userSpaceOnUse" cx="170" cy="250" r="170">' +
      '<stop offset="0%" stop-color="#5B730E" stop-opacity="0"/><stop offset="60%" stop-color="#5B730E" stop-opacity=".05"/>' +
      '<stop offset="100%" stop-color="#48590A" stop-opacity=".34"/></radialGradient>' +
      '<radialGradient id="' + id('gloss') + '"><stop offset="0%" stop-color="#FFFFFF" stop-opacity=".55"/><stop offset="55%" stop-color="#FFFFFF" stop-opacity=".18"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id('gloss2') + '"><stop offset="0%" stop-color="#FFFFFF" stop-opacity=".8"/><stop offset="60%" stop-color="#FFFFFF" stop-opacity=".3"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id('low') + '"><stop offset="0%" stop-color="#6F8A14" stop-opacity=".3"/><stop offset="70%" stop-color="#6F8A14" stop-opacity=".08"/><stop offset="100%" stop-color="#6F8A14" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id('low2') + '"><stop offset="0%" stop-color="#DFFF5E" stop-opacity=".45"/><stop offset="65%" stop-color="#DFFF5E" stop-opacity=".12"/><stop offset="100%" stop-color="#DFFF5E" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="' + id('shadowG') + '"><stop offset="0%" stop-color="#000000" stop-opacity=".5"/><stop offset="55%" stop-color="#000000" stop-opacity=".22"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient>' +
      '<filter id="' + id('soft6') + '" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>' +
      '<filter id="' + id('accDrop') + '" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#000000" flood-opacity=".42"/></filter>' +
      '<clipPath id="' + id('bodyClip') + '">' + clip + '</clipPath>' +
      '<linearGradient id="' + id('scf') + '" x1="0.12" y1="0" x2="0.88" y2="1">' +
      '<stop offset="0" stop-color="' + sc[0] + '"/><stop offset=".5" stop-color="' + sc[1] + '"/><stop offset="1" stop-color="' + sc[2] + '"/></linearGradient>' +
      '<radialGradient id="' + id('scfr') + '" cx="0.3" cy="0.22" r="0.92">' +
      '<stop offset="0" stop-color="' + sc[0] + '"/><stop offset=".55" stop-color="' + sc[1] + '"/><stop offset="1" stop-color="' + sc[2] + '"/></radialGradient>' +
      '</defs>' +
      '<ellipse class="m96-shadow" cx="160" cy="268" rx="104" ry="19" fill="url(#' + id('shadowG') + ')"/>' +
      sparkles +
      '<g class="m96-bob"><g class="m96-breathe">' +
      '<g fill="url(#' + id('skin') + ')">' + body + '</g>' +
      '<g clip-path="url(#' + id('bodyClip') + ')">' + shade + '</g>' + earrings + scarf +
      (expr === 'thinking'
        ? '<g class="m96-gaze"><g class="m96-look"><g class="m96-eyes">' + mThinkingEye(face, ink, true) + '</g></g></g>' +
          '<g class="m96-eyes">' + mThinkingEye(face, ink, false) + '</g>'
        : '<g class="m96-gaze"><g class="m96-look"><g class="m96-eyes">' + mEyes(expr, face, ink) + '</g></g></g>') +
      mMouth(expr, face, o.speaking === true) + glasses + blush +
      '</g></g></svg>';
    return svg;
  }

  // ── состояние ──────────────────────────────────────────────────────────────
  var cfg = null;
  var lang = FORCED_LANG === 'en' ? 'en' : 'ru';
  var messages = [];
  var greetingShown = false;
  var conversationId = null;
  var open = false;
  var busy = false;
  var leadShown = false;
  var leadBusy = false;
  var leadDone = false;
  var inputBlocked = false;
  var rateWaitTimer = null;
  var userCount = 0;
  var retryText = '';
  var features = {};
  var actionsAllowed = {};
  var voiceOn = read('local', 'st96_sa_voice_' + KEY) === '1';

  function tr(key) {
    return (T[lang] && T[lang][key]) || T.ru[key] || key;
  }

  // Ссылка «Разработано ST96»: UTM-источник — домен сайта, на котором стоит виджет.
  function madeByHref() {
    var host = '';
    try { host = (window.location && window.location.hostname) || ''; } catch (e) { /* location недоступен */ }
    host = String(host).toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '');
    if (!host) host = 'widget';
    return 'https://st96.by/sale-ai-agent?utm_source=' + encodeURIComponent(host) +
      '&utm_medium=widget&utm_campaign=sale-ai-agent';
  }

  function store(kind, key, value) {
    try {
      (kind === 'local' ? localStorage : sessionStorage).setItem(key, value);
    } catch (e) { /* приватный режим */ }
  }
  function read(kind, key) {
    try {
      return (kind === 'local' ? localStorage : sessionStorage).getItem(key);
    } catch (e) {
      return null;
    }
  }
  function remove(kind, key) {
    try {
      (kind === 'local' ? localStorage : sessionStorage).removeItem(key);
    } catch (e) { /* noop */ }
  }

  function visitorId() {
    var id = read('local', 'st96_sa_vid');
    if (!id || !/^v_[a-z0-9]{8,40}$/i.test(id)) {
      id = 'v_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      store('local', 'st96_sa_vid', id);
    }
    return id;
  }

  // Диалог живёт на всём сайте, а не в одной вкладке: sessionStorage обнулялся
  // при переходах между страницами Tilda, и чат начинался заново.
  var CONV_TTL = 7 * 24 * 3600 * 1000;
  function convKey() { return 'st96_sa_conv_' + KEY; }
  function loadConversation() {
    var raw = read('local', convKey()) || read('session', convKey());
    if (!raw) return null;
    try {
      var v = JSON.parse(raw);
      if (v && typeof v.id === 'string' && typeof v.ts === 'number' && Date.now() - v.ts < CONV_TTL) {
        store('local', convKey(), raw);
        remove('session', convKey());
        return v.id;
      }
    } catch (e) { /* битое значение */ }
    remove('local', convKey());
    remove('session', convKey());
    return null;
  }
  function saveConversation(id) {
    if (!id) return;
    conversationId = id;
    store('local', convKey(), JSON.stringify({ id: id, ts: Date.now() }));
  }

  var MAX_HISTORY = 40;
  function historyKey() { return 'st96_sa_hist_' + KEY; }
  function passKey() { return 'st96_sa_pass_' + KEY; }
  function loadHistory() {
    var raw = read('local', historyKey());
    if (!raw) return [];
    try {
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content; })
        .slice(-MAX_HISTORY)
        .map(function (m) { return { role: m.role, content: String(m.content).slice(0, 1200) }; });
    } catch (e) {
      return [];
    }
  }
  function saveHistory() {
    try {
      store('local', historyKey(), JSON.stringify(messages.filter(function (m) {
        return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content;
      }).slice(-MAX_HISTORY)));
    } catch (e) { /* переполнение хранилища — не критично */ }
  }

  // ── API ────────────────────────────────────────────────────────────────────
  function demoMock() {
    return (typeof window !== 'undefined' && window.__st96SaleAgentMock) ? window.__st96SaleAgentMock : null;
  }

  function api(action, body, method) {
    var mock = demoMock();
    if (mock) {
      return new Promise(function (resolve) {
        window.setTimeout(function () {
          if (action === 'config') resolve({ status: 200, data: mock });
          else if (action === 'chat') resolve({ status: 200, data: { ok: true, reply: mock.demoReply || 'Демо-ответ: виджет работает.', chips: ['Что вы делаете?', 'Сколько стоит?'], conversation_id: 'demo', credits_left: 99 } });
          else if (action === 'lead') resolve({ status: 200, data: { ok: true } });
          else resolve({ status: 200, data: { ok: true } });
        }, action === 'chat' ? 500 : 60);
      });
    }
    var url = HOST + '/api/sa?action=' + encodeURIComponent(action) + '&key=' + encodeURIComponent(KEY);
    var opts = { method: method || (body ? 'POST' : 'GET'), credentials: 'include', headers: {} };
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data || {} };
      });
    });
  }

  // ── DOM ────────────────────────────────────────────────────────────────────
  var host = document.createElement('div');
  host.setAttribute('data-st96-sale-agent', KEY);
  var shadow = host.attachShadow({ mode: 'open' });
  var style = document.createElement('style');
  style.textContent = CSS;
  shadow.appendChild(style);

  var root = document.createElement('div');
  root.className = 'sa-root';
  root.setAttribute('data-pos', 'right');
  root.setAttribute('data-open', '0');
  root.innerHTML =
    '<button class="sa-launcher" type="button" aria-label="' + tr('open') + '" aria-expanded="false"><span class="sa-launcher-mascot"></span></button>' +
    '<div class="sa-flash" role="status"></div>' +
    '<section class="sa-panel" role="dialog" aria-label="' + tr('title') + '" aria-modal="false">' +
      '<header class="sa-head">' +
        '<div class="sa-avatar" aria-hidden="true"></div>' +
        '<div class="sa-head-text">' +
          '<div class="sa-name">' + tr('title') + '</div>' +
          '<div class="sa-status"><span class="sa-dot"></span><span class="sa-status-text">' + tr('online') + '</span></div>' +
        '</div>' +
        '<button class="sa-voice sa-hidden" type="button" aria-label="' + tr('voiceOn') + '">' + ICONS.speaker + '</button>' +
        '<button class="sa-new" type="button" aria-label="' + tr('newChat') + '" title="' + tr('newChat') + '">' + ICONS.reset + '</button>' +
        '<button class="sa-close" type="button" aria-label="' + tr('close') + '">' + ICONS.close + '</button>' +
      '</header>' +
      '<div class="sa-notice sa-hidden" role="status"></div>' +
      '<div class="sa-body">' +
        '<div class="sa-log" role="log" aria-live="polite" aria-label="' + tr('title') + '"></div>' +
        '<div class="sa-chips" role="group" aria-label="' + tr('title') + '"></div>' +
        '<div class="sa-lead sa-hidden"></div>' +
        '<form class="sa-form">' +
          '<textarea class="sa-input" rows="1" maxlength="2000" placeholder="' + tr('placeholder') + '" aria-label="' + tr('placeholder') + '"></textarea>' +
          '<button class="sa-mic sa-hidden" type="button" aria-label="' + tr('voice') + '" title="' + tr('voice') + '">' + ICONS.mic + '</button>' +
          '<button class="sa-send" type="submit" aria-label="' + tr('send') + '">' + ICONS.send + '</button>' +
        '</form>' +
        '<div class="sa-foot"><a class="sa-made" href="https://st96.by/sale-ai-agent" target="_blank" rel="noopener noreferrer" aria-label="' + tr('madeBy') + ' ST96"><span class="sa-made-text">' + tr('madeBy') + '</span> <span class="sa-made-logo" aria-hidden="true">ST<i>96</i></span></a><span class="sa-foot-right"><span class="sa-privacy"></span></span></div>' +
      '</div>' +
    '</section>';
  shadow.appendChild(root);

  var $ = function (sel) { return root.querySelector(sel); };
  var launcher = $('.sa-launcher');
  var panel = $('.sa-panel');
  var log = $('.sa-log');
  var chipsEl = $('.sa-chips');
  var form = $('.sa-form');
  var input = $('.sa-input');
  var sendBtn = $('.sa-send');
  var notice = $('.sa-notice');
  var leadBox = $('.sa-lead');
  var privacyEl = $('.sa-privacy');
  var madeByEl = $('.sa-made');
  var madeByText = $('.sa-made-text');
  var statusText = $('.sa-status-text');
  var nameEl = $('.sa-name');
  var avatar = $('.sa-avatar');
  var mascotEl = $('.sa-launcher-mascot');
  var flashEl = $('.sa-flash');
  var flashTimer = null;

  // Плашка «что сейчас делает агент» рядом с лаунчером (как в виджете на st96.by).
  function flash(text) {
    if (!text) {
      flashEl.textContent = '';
      flashEl.classList.remove('is-on');
      return;
    }
    flashEl.textContent = text;
    flashEl.classList.add('is-on');
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(function () { flashEl.classList.remove('is-on'); }, 7000);
  }
  flashEl.addEventListener('click', function () { flash(null); openPanel(); });

  // Служебная реплика в чате («Показываю …») — не сохраняется в историю.
  function note(text) {
    if (!text) return;
    var d = document.createElement('div');
    d.className = 'sa-msg sys';
    d.textContent = '→ ' + text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  // При переходе на другую страницу сайт перезагружается, поэтому «что делает агент»
  // переносим через sessionStorage и показываем уже на новой странице (как в SPA на st96.by).
  (function restorePendingFlash() {
    var pending = read('session', 'st96_sa_flash_' + KEY);
    if (pending) {
      remove('session', 'st96_sa_flash_' + KEY);
      flash(pending);
    }
  })();

  // ── внешний вид: маскот + тема чата ────────────────────────────────────────
  var CHAT_THEMES = {
    acid: { accent: '#d8ff3f', ink: '#0b0b0f' },
    pink: { accent: '#ff5fa8', ink: '#0b0b0f' },
    violet: { accent: '#8b6bff', ink: '#ffffff' },
    paper: { accent: '#f5f4ef', ink: '#0b0b0f' }
  };
  var look = { theme: 'acid', accessories: [], accColor: 'pink', chat: 'acid' };
  var mood = 'idle';
  var moodTimer = 0;
  var hovering = false;

  function chatThemeOf(accent, chat) {
    if (chat && CHAT_THEMES[chat]) return chat;
    if (typeof accent === 'string') {
      var a = accent.toLowerCase();
      for (var k in CHAT_THEMES) {
        if (CHAT_THEMES[k].accent === a) return k;
      }
    }
    return 'acid';
  }

  function moodExpr(m) {
    if (m === 'happy') return 'happy';
    if (m === 'thinking') return 'thinking';
    if (m === 'surprised') return 'surprised';
    if (m === 'sleepy') return 'sleepy';
    return 'neutral';
  }

  function paintMascot() {
    var svg = mascotSvg({
      theme: look.theme,
      accessories: look.accessories,
      accColor: look.accColor,
      expr: hovering ? 'happy' : moodExpr(mood),
      speaking: mood === 'speaking',
      sparkles: true
    });
    gazeNodes = [];
    if (mascotEl) { mascotEl.innerHTML = svg; bindGaze(mascotEl); }
    if (avatar) {
      avatar.innerHTML = mascotSvg({
        theme: look.theme,
        accessories: [],
        accColor: look.accColor,
        expr: moodExpr(mood)
      });
      bindGaze(avatar);
    }
  }

  // ── маскот следит глазами за курсором без ограничения по расстоянию ─────────
  var gazeNodes = [];
  var gazePtr = null;
  var gazeRaf = 0;

  function bindGaze(container) {
    var svg = container.querySelector('.sa-mascot-svg');
    if (!svg) return;
    var gaze = svg.querySelector('.m96-gaze');
    if (gaze) gazeNodes.push({ svg: svg, gaze: gaze });
  }

  function gazeReset() {
    gazePtr = null;
    for (var i = 0; i < gazeNodes.length; i++) {
      gazeNodes[i].gaze.classList.remove('is-live');
      gazeNodes[i].gaze.style.transform = '';
    }
  }

  function gazeMove() {
    gazeRaf = 0;
    var ptr = gazePtr;
    if (!ptr) return;
    for (var i = 0; i < gazeNodes.length; i++) {
      var n = gazeNodes[i];
      var r = n.svg.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      var dx = ptr.x - (r.left + r.width / 2);
      var dy = ptr.y - (r.top + r.height / 2);
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var k = Math.min(7, d / 16);
      n.gaze.classList.add('is-live');
      n.gaze.style.transform = 'translate(' + ((dx / d) * k).toFixed(2) + 'px,' + ((dy / d) * k * 0.8).toFixed(2) + 'px)';
    }
  }

  function onGazePointer(e) {
    gazePtr = { x: e.clientX, y: e.clientY };
    if (!gazeRaf) gazeRaf = window.requestAnimationFrame(gazeMove);
  }

  // Маскот следит за курсором всегда: слежение — лёгкий сдвиг зрачков,
  // его не отключаем через prefers-reduced-motion, чтобы поведение было
  // единым на сайте и на клиентских сайтах.
  if (window.requestAnimationFrame && window.addEventListener) {
    window.addEventListener('pointermove', onGazePointer, { passive: true });
    window.addEventListener('pointercancel', gazeReset, { passive: true });
    window.addEventListener('blur', gazeReset);
  }

  function setMood(next, holdMs) {
    mood = next || 'idle';
    paintMascot();
    window.clearTimeout(moodTimer);
    if (holdMs && next !== 'idle') {
      moodTimer = window.setTimeout(function () {
        if (mood === next) { mood = 'idle'; paintMascot(); }
      }, holdMs);
    }
  }

  paintMascot();

  // ── голос: микрофон и озвучивание ответов (features.voice) ────────────────
  var micBtn = $('.sa-mic');
  var voiceBtn = $('.sa-voice');
  var recognition = null;

  function speechCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function applyVoiceFeature() {
    var on = features.voice !== false;
    var canMic = on && !!speechCtor();
    var canTts = on && 'speechSynthesis' in window;
    micBtn.classList.toggle('sa-hidden', !canMic);
    voiceBtn.classList.toggle('sa-hidden', !canTts);
    if (!canTts && voiceOn) {
      voiceOn = false;
      voiceBtn.classList.remove('is-on');
    }
  }

  function speak(text) {
    if (!voiceOn || features.voice === false || !text) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text).slice(0, 600));
      u.lang = lang === 'en' ? 'en-US' : 'ru-RU';
      u.rate = 1.03;
      window.speechSynthesis.speak(u);
    } catch (e) { /* озвучивание необязательно */ }
  }

  voiceBtn.addEventListener('click', function () {
    voiceOn = !voiceOn;
    store('local', 'st96_sa_voice_' + KEY, voiceOn ? '1' : '0');
    voiceBtn.classList.toggle('is-on', voiceOn);
    voiceBtn.setAttribute('aria-label', voiceOn ? tr('voiceOff') : tr('voiceOn'));
    if (!voiceOn) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* noop */ }
    }
  });

  micBtn.addEventListener('click', function () {
    var Ctor = speechCtor();
    if (!Ctor || busy) return;
    if (recognition) {
      try { recognition.stop(); } catch (e) { /* noop */ }
      recognition = null;
      micBtn.classList.remove('is-on');
      return;
    }
    try {
      recognition = new Ctor();
      recognition.lang = lang === 'en' ? 'en-US' : 'ru-RU';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = function (e) {
        var text = e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : '';
        if (text) { input.value = text; autosize(); input.focus(); }
      };
      recognition.onend = function () {
        recognition = null;
        micBtn.classList.remove('is-on');
      };
      recognition.onerror = function () {
        recognition = null;
        micBtn.classList.remove('is-on');
      };
      recognition.start();
      micBtn.classList.add('is-on');
    } catch (e) {
      recognition = null;
      micBtn.classList.remove('is-on');
    }
  });

  function renderChips(list) {
    chipsEl.textContent = '';
    (list || []).forEach(function (text) {
      if (typeof text !== 'string' || !text) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sa-chip';
      b.textContent = text.slice(0, 40);
      b.addEventListener('click', function () {
        input.value = b.textContent;
        submit();
      });
      chipsEl.appendChild(b);
    });
  }

  function addMessage(role, text) {
    var div = document.createElement('div');
    div.className = 'sa-msg ' + role;
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  function addError(text, retry) {
    var div = document.createElement('div');
    div.className = 'sa-msg err';
    div.textContent = text;
    if (retry) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sa-chip';
      b.style.marginTop = '8px';
      b.textContent = tr('retry');
      b.addEventListener('click', function () {
        div.remove();
        if (retryText) {
          input.value = retryText;
          submit();
        }
      });
      div.appendChild(document.createElement('br'));
      div.appendChild(b);
    }
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  var typingEl = null;
  function showTyping(on) {
    if (on && !typingEl) {
      typingEl = document.createElement('div');
      typingEl.className = 'sa-typing';
      typingEl.setAttribute('aria-label', tr('typing'));
      typingEl.innerHTML = '<i></i><i></i><i></i>';
      log.appendChild(typingEl);
      log.scrollTop = log.scrollHeight;
    } else if (!on && typingEl) {
      typingEl.remove();
      typingEl = null;
    }
  }

  function setNotice(text) {
    if (!text) {
      notice.textContent = '';
      notice.classList.add('sa-hidden');
      return;
    }
    notice.textContent = text;
    notice.classList.remove('sa-hidden');
  }

  function blockInput(blocked, text) {
    inputBlocked = blocked;
    input.disabled = blocked;
    sendBtn.disabled = blocked;
    if (blocked && text) setNotice(text);
  }

  function setStatus(paused) {
    statusText.textContent = paused ? tr('paused') : tr('online');
    var dot = $('.sa-dot');
    if (dot) dot.style.background = paused ? '#c2410c' : '#22a06b';
  }

  function applyConfig(data) {
    cfg = data || {};
    var a = (cfg.agent && typeof cfg.agent === 'object') ? cfg.agent : {};
    if (FORCED_LANG !== 'ru' && FORCED_LANG !== 'en') {
      lang = a.lang === 'en' ? 'en' : 'ru';
    }
    var ap = (a.appearance && typeof a.appearance === 'object') ? a.appearance : {};
    look.theme = M_SKIN[ap.mascot] ? ap.mascot : 'acid';
    look.accessories = Array.isArray(ap.accessories) ? ap.accessories.filter(function (x) {
      return x === 'scarf' || x === 'glasses' || x === 'earrings';
    }).slice(0, 3) : [];
    look.accColor = M_ACC[ap.accessory_color] ? ap.accessory_color : 'pink';
    look.chat = chatThemeOf(a.accent, ap.chat);
    var chat = CHAT_THEMES[look.chat] || CHAT_THEMES.acid;
    root.style.setProperty('--sa-accent', chat.accent);
    root.style.setProperty('--sa-accent-ink', chat.ink);
    var pos = ap.position === 'left' || a.position === 'left' ? 'left' : 'right';
    root.setAttribute('data-pos', pos);
    features = (cfg.features && typeof cfg.features === 'object') ? cfg.features : {};
    actionsAllowed = (cfg.actions && typeof cfg.actions === 'object') ? cfg.actions : {};
    if (features.lead_form === false) hideLeadCta();
    applyVoiceFeature();
    paintMascot();
    if (a.name) {
      nameEl.textContent = String(a.name).slice(0, 60);
    }
    launcher.setAttribute('aria-label', tr('open'));
    $('.sa-close').setAttribute('aria-label', tr('close'));
    input.setAttribute('placeholder', tr('placeholder'));
    input.setAttribute('aria-label', tr('placeholder'));
    sendBtn.setAttribute('aria-label', tr('send'));
    madeByEl.href = madeByHref();
    madeByEl.setAttribute('aria-label', tr('madeBy') + ' ST96');
    madeByText.textContent = tr('madeBy');
    if (a.privacy_url && /^https?:\/\//i.test(a.privacy_url)) {
      var link = document.createElement('a');
      link.href = a.privacy_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = tr('privacy');
      privacyEl.textContent = '';
      privacyEl.appendChild(link);
    }
    renderChips(a.chips);
    var greeting = String(a.greeting || '').trim() || tr('greetingFallback');
    if (!messages.length && !greetingShown) { addMessage('bot', greeting); greetingShown = true; }
    var paused = cfg.status === 'paused';
    var expired = cfg.status === 'expired';
    setStatus(paused);
    if (paused) blockInput(true, tr('paused'));
    else if (expired) blockInput(true, tr('noCredits'));
    else if (typeof cfg.credits_left === 'number' && cfg.credits_left <= 0) blockInput(true, tr('noCredits'));
  }

  function loadConfig() {
    if (demoMock()) {
      applyConfig(demoMock());
      return Promise.resolve(true);
    }
    return api('config', null, 'GET').then(function (r) {
      if (r.data && r.data.ok) {
        applyConfig(r.data);
        track('open');
        return true;
      }
      console.warn('[ST96 AI] config:', (r.data && (r.data.error || r.data.message)) || r.status);
      return false;
    }).catch(function () {
      console.warn('[ST96 AI] config: network error');
      return false;
    });
  }

  function track(type, meta) {
    var body = { key: KEY, visitor_id: visitorId(), type: type, page: location.href };
    if (meta && meta.action) body.action = String(meta.action).slice(0, 20);
    api('event', body).catch(function () { /* noop */ });
  }

  // ── действия на сайте клиента ──────────────────────────────────────────────
  // Собираем id секций текущей страницы: модель может прокрутить/подсветить только их.
  function anchorsOnPage() {
    var out = [];
    var nodes = document.querySelectorAll('section[id],div[id],main[id],header[id],article[id]');
    for (var i = 0; i < nodes.length && out.length < 40; i += 1) {
      var el = nodes[i];
      if (el.closest('.sa-root')) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) continue;
      out.push('#' + el.id);
    }
    return out;
  }

  function safeHttpUrl(value) {
    try {
      var u = new URL(String(value));
      return /^https?:$/.test(u.protocol) ? u.toString() : '';
    } catch (e) {
      return '';
    }
  }

  // Tilda: публичный JS-API корзины. Если сайт не Tilda — вернём false и предложим
  // открыть карточку товара, где кнопка «В корзину» есть у самого сайта.
  function addToSiteCart(a, quantity) {
    var uid = a.uid ? String(a.uid) : '';
    var price = (a.price === 0 || a.price) ? String(a.price) : '';
    if (!uid || !price || typeof window.tcart__addProduct !== 'function') return false;
    try {
      window.tcart__addProduct({
        name: String(a.title || '').slice(0, 200),
        price: price,
        quantity: Math.max(1, Math.min(10, Number(quantity) || 1)),
        uid: uid,
        inv: '999',
        img: safeHttpUrl(a.image),
        url: safeHttpUrl(a.url),
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  function productCard(a, autoAdd) {
    var url = safeHttpUrl(a.url);
    if (!url) return;
    var card = document.createElement('div');
    card.className = 'sa-product';
    var image = safeHttpUrl(a.image);
    if (image) {
      var img = document.createElement('img');
      img.className = 'sa-product-img';
      img.src = image;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', function () { img.remove(); });
      card.appendChild(img);
    }
    var body = document.createElement('div');
    body.className = 'sa-product-body';
    var title = document.createElement('div');
    title.className = 'sa-product-title';
    title.textContent = String(a.title || '').slice(0, 200);
    body.appendChild(title);
    var price = document.createElement('div');
    price.className = 'sa-product-price';
    price.textContent = (a.price === 0 || a.price) ? String(a.price) + ' ' + (a.currency || 'BYN') : tr('cartNoPrice');
    body.appendChild(price);
    var row = document.createElement('div');
    row.className = 'sa-product-actions';
    var openLink = document.createElement('a');
    openLink.className = 'sa-btn ghost';
    openLink.href = url;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = tr('openProduct');
    row.appendChild(openLink);
    if (actionsAllowed.cart) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sa-btn';
      btn.textContent = tr('addToCart');
      btn.addEventListener('click', function () {
        var ok = addToSiteCart(a, 1);
        btn.disabled = true;
        btn.textContent = ok ? tr('added') : tr('cartFailed');
        if (ok) track('click', { action: 'cart' });
      });
      row.appendChild(btn);
    }
    body.appendChild(row);
    card.appendChild(body);
    log.appendChild(card);
    log.scrollTop = log.scrollHeight;
    if (autoAdd) {
      var added = addToSiteCart(a, a.quantity || 1);
      if (added) track('click', { action: 'cart' });
      var note = document.createElement('div');
      note.className = 'sa-added';
      note.textContent = added ? '✓ ' + tr('added') : tr('cartFailed');
      log.appendChild(note);
      log.scrollTop = log.scrollHeight;
    }
  }

  function pathLabel(path) {
    var p = String(path || '');
    return p === '/' ? (lang === 'en' ? 'the home page' : 'главную') : ('«' + p + '»');
  }

  function runActions(list) {
    if (!Array.isArray(list)) return;
    var done = 0;
    for (var i = 0; i < list.length && done < 2; i += 1) {
      var a = list[i];
      if (!a || typeof a !== 'object') continue;
      if (a.type === 'navigate' && actionsAllowed.navigate && typeof a.path === 'string') {
        if (a.path.charAt(0) !== '/' || a.path.slice(0, 2) === '//') continue;
        try {
          var target = new URL(a.path, location.origin);
          if (target.origin !== location.origin) continue;
          done += 1;
          // как на st96.by: сворачиваем чат и показываем, куда ведёт агент
          var navFlash = tr('actOpen') + ' ' + (a.label ? '«' + a.label + '»' : pathLabel(a.path));
          flash(navFlash);
          store('session', 'st96_sa_flash_' + KEY, navFlash);
          closePanel();
          location.href = target.pathname + target.search + target.hash;
          return;
        } catch (e) { /* ignore */ }
      } else if ((a.type === 'scroll' || a.type === 'highlight') && actionsAllowed[a.type] && typeof a.target === 'string') {
        var el = null;
        try { el = document.querySelector(a.target); } catch (e) { el = null; }
        if (!el) continue;
        done += 1;
        note(tr('actShow') + ' ' + a.target);
        if (a.type === 'scroll') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          el.classList.add('sa-hl');
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          (function (node) { setTimeout(function () { node.classList.remove('sa-hl'); }, 2600); })(el);
        }
      } else if (a.type === 'lead' && actionsAllowed.lead) {
        done += 1;
        openLeadForm();
      } else if (a.type === 'product' && actionsAllowed.product) {
        done += 1;
        note(tr('actShow') + (a.title ? ' ' + a.title : ''));
        productCard(a, false);
      } else if (a.type === 'cart' && actionsAllowed.cart) {
        done += 1;
        flash(tr('actCart') + (a.title ? ' — ' + a.title : ''));
        closePanel();
        productCard(a, true);
      }
    }
  }

  // Proof-of-work: SHA-256 от salt:nonce с нужным числом ведущих нулей (hex).
  function sha256Hex(str) {
    function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var b = [], i, n = str.length;
    for (i = 0; i < n; i++) b.push(str.charCodeAt(i) & 255);
    b.push(128);
    while (b.length % 64 !== 56) b.push(0);
    var bits = n * 8;
    b.push(0, 0, 0, 0, (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255);
    var w = new Array(64);
    for (var off = 0; off < b.length; off += 64) {
      for (i = 0; i < 16; i++) w[i] = (b[off + i * 4] << 24) | (b[off + i * 4 + 1] << 16) | (b[off + i * 4 + 2] << 8) | b[off + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        var maj = (a & bb) ^ (a & c) ^ (bb & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = '';
    for (i = 0; i < 8; i++) out += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return out;
  }

  function solvePow(ch) {
    var need = Math.max(1, Math.min(6, Number(ch && ch.difficulty) || 4));
    var prefix = '';
    for (var i = 0; i < need; i++) prefix += '0';
    var salt = String((ch && ch.salt) || '');
    for (var nonce = 0; nonce < 50000000; nonce++) {
      if (sha256Hex(salt + ':' + nonce).slice(0, need) === prefix) return nonce;
    }
    return -1;
  }

  // ── диалог ─────────────────────────────────────────────────────────────────
  function submit() {
    var text = (input.value || '').trim();
    if (!text || busy || inputBlocked || rateWaitTimer) return;
    input.value = '';
    autosize();
    retryText = text;
    messages.push({ role: 'user', content: text });
    saveHistory();
    userCount += 1;
    addMessage('me', text);
    renderChips([]);
    busy = true;
    sendBtn.disabled = true;
    setMood('thinking', 7000);
    showTyping(true);
    track('message');

    var tries = 0;
    var challengeTries = 0;
    var powPayload = null;
    function finishChat() {
      busy = false;
      if (!inputBlocked && !rateWaitTimer) sendBtn.disabled = false;
      if (open) input.focus();
    }
    // Автоповтор при временном сбое ИИ (llm_error / 5xx / обрыв сети): сервер сам пробует
    // несколько моделей, а если провайдер молчит — повторяем запрос ещё до 2 раз, прежде чем
    // показать клиенту ошибку. Разовый сбой не превращается в «Агент временно недоступен».
    function askChat() {
      tries += 1;
      var payload = {
        key: KEY,
        visitor_id: visitorId(),
        conversation_id: conversationId,
        page: location.href,
        anchors: anchorsOnPage(),
        messages: messages.slice(-12),
      };
      var savedPass = read('local', passKey());
      if (savedPass) payload.pass = savedPass;
      if (powPayload) { payload.pow = powPayload; powPayload = null; }
      api('chat', payload).then(function (r) {
        var d = r.data || {};
        if (d.ok && typeof d.reply === 'string') {
          showTyping(false);
          if (typeof d.pass === 'string' && d.pass) store('local', passKey(), d.pass);
          saveConversation(d.conversation_id || null);
          messages.push({ role: 'assistant', content: d.reply });
          saveHistory();
          addMessage('bot', d.reply);
          setMood('happy', 1200);
          speak(d.reply);
          renderChips(d.chips);
          runActions(d.actions);
          if (typeof d.credits_left === 'number' && d.credits_left <= 0) blockInput(true, tr('noCredits'));
          if (d.lead_prompt === true || userCount >= 3 || /(цен|стоим|стоит|купить|заказ|price|cost|buy|order)/i.test(text)) {
            showLeadCta();
          }
          finishChat();
          return;
        }
        var code = d.error || d.code;
        // Новый IP/visitor: решаем PoW и повторяем запрос с решением; pass затем 24 часа в localStorage.
        if (code === 'challenge_required' && d.challenge && challengeTries < 2) {
          challengeTries += 1;
          setMood('thinking', 7000);
          showTyping(true);
          var nonce = solvePow(d.challenge);
          if (nonce >= 0) {
            powPayload = { token: d.challenge.token, nonce: nonce };
            askChat();
            return;
          }
        }
        var transient = !code || code === 'llm_error' || code === 'llm_unavailable' || code === 'server_error' || r.status >= 500;
        if (transient && tries < 3) {
          setMood('thinking', 7000);
          showTyping(true);
          setTimeout(askChat, tries === 1 ? 900 : 1800);
          return;
        }
        showTyping(false);
        handleChatError(code, d.message, d.retry_after);
        finishChat();
      }).catch(function () {
        if (tries < 3) {
          setMood('thinking', 7000);
          showTyping(true);
          setTimeout(askChat, tries === 1 ? 900 : 1800);
          return;
        }
        showTyping(false);
        addError(tr('netErr'), true);
        finishChat();
      });
    }
    askChat();
  }

  function handleChatError(code, message, retryAfter) {
    setMood('surprised', 1600);
    if (code === 'insufficient_credits') {
      blockInput(true, tr('noCredits'));
      addError(tr('noCredits'));
    } else if (code === 'agent_paused') {
      blockInput(true, tr('paused'));
      addError(tr('paused'));
    } else if (code === 'rate_limited' || code === 'daily_limit') {
      addError(code === 'daily_limit' ? tr('rateDay') : tr('rate'));
      busy = false;
      var wait = Number(retryAfter);
      if (!(wait > 0)) wait = 60;
      if (rateWaitTimer) clearTimeout(rateWaitTimer);
      sendBtn.disabled = true;
      rateWaitTimer = setTimeout(function () {
        rateWaitTimer = null;
        if (!busy && !inputBlocked) sendBtn.disabled = false;
      }, Math.min(wait, 86400) * 1000);
    } else if (code === 'challenge_required') {
      addError(tr('challengeErr'), true);
    } else if (code === 'bad_key' || code === 'domain_not_allowed') {
      blockInput(true, tr('paused'));
      addError(tr('paused'));
    } else if (code === 'llm_error' || code === 'llm_unavailable') {
      addError(tr('llmErr'), true);
      showLeadCta();
    } else {
      addError(message || tr('netErr'), true);
    }
  }

  var leadCtaEl = null;
  function hideLeadCta() {
    if (leadCtaEl) { leadCtaEl.remove(); leadCtaEl = null; }
  }
  function showLeadCta() {
    if (leadShown || leadDone || features.lead_form === false) return;
    leadShown = true;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sa-chip';
    b.style.margin = '0 14px 4px';
    b.textContent = tr('leadCta');
    b.addEventListener('click', function () {
      b.remove();
      leadCtaEl = null;
      openLeadForm();
    });
    leadCtaEl = b;
    chipsEl.parentNode.insertBefore(b, chipsEl.nextSibling);
  }

  function openLeadForm() {
    if (leadDone) return;
    root.setAttribute('data-lead', '1');
    leadBox.textContent = '';
    leadBox.classList.remove('sa-hidden');
    var h = document.createElement('h3');
    h.textContent = tr('leadTitle');
    var p = document.createElement('p');
    p.textContent = tr('leadHint');
    var nameInput = document.createElement('input');
    nameInput.className = 'sa-field';
    nameInput.type = 'text';
    nameInput.maxLength = 120;
    nameInput.placeholder = tr('name');
    nameInput.setAttribute('aria-label', tr('name'));
    var contactInput = document.createElement('input');
    contactInput.className = 'sa-field';
    contactInput.type = 'text';
    contactInput.maxLength = 160;
    contactInput.placeholder = tr('contact');
    contactInput.setAttribute('aria-label', tr('contact'));
    var consent = document.createElement('label');
    consent.className = 'sa-consent';
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    var span = document.createElement('span');
    span.textContent = tr('consent');
    if (cfg && cfg.agent && cfg.agent.privacy_url && /^https?:\/\//i.test(cfg.agent.privacy_url)) {
      var a = document.createElement('a');
      a.href = cfg.agent.privacy_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = ' ↗';
      span.appendChild(a);
    }
    consent.appendChild(cb);
    consent.appendChild(span);
    var row = document.createElement('div');
    row.className = 'sa-row';
    var sendLead = document.createElement('button');
    sendLead.type = 'button';
    sendLead.className = 'sa-btn';
    sendLead.textContent = tr('submit');
    var cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'sa-btn ghost';
    cancel.textContent = tr('cancel');
    row.appendChild(sendLead);
    row.appendChild(cancel);
    var err = document.createElement('p');
    err.style.color = '#8a1f13';
    err.style.margin = '8px 0 0';
    err.style.fontSize = '12.5px';
    leadBox.appendChild(h);
    leadBox.appendChild(p);
    leadBox.appendChild(nameInput);
    leadBox.appendChild(contactInput);
    leadBox.appendChild(consent);
    leadBox.appendChild(row);
    leadBox.appendChild(err);
    nameInput.focus();

    cancel.addEventListener('click', function () {
      leadBox.classList.add('sa-hidden');
      root.setAttribute('data-lead', '0');
      leadShown = false;
    });

    sendLead.addEventListener('click', function () {
      err.textContent = '';
      if (leadBusy) return;
      if (!cb.checked) {
        err.textContent = tr('consentErr');
        return;
      }
      var contact = (contactInput.value || '').trim();
      if (contact.length < 3) {
        err.textContent = tr('contactErr');
        return;
      }
      leadBusy = true;
      sendLead.disabled = true;
      var recent = messages.slice(-6).map(function (m) {
        return (m.role === 'user' ? 'Клиент: ' : 'Агент: ') + m.content;
      }).join('\n');
      api('lead', {
        key: KEY,
        visitor_id: visitorId(),
        conversation_id: conversationId,
        name: (nameInput.value || '').trim(),
        contact: contact,
        consent: true,
        context: recent.slice(0, 1500),
        page: location.href,
      }).then(function (r) {
        var d = r.data || {};
        if (d.ok) {
          leadDone = true;
          leadBox.textContent = '';
          leadBox.classList.remove('sa-hidden');
          var ok = document.createElement('p');
          ok.textContent = tr('leadOk');
          ok.style.margin = '0';
          ok.style.fontSize = '13.5px';
          leadBox.appendChild(ok);
          track('lead');
        } else if (d.error === 'consent_required') {
          err.textContent = tr('consentErr');
        } else {
          err.textContent = tr('leadErr');
        }
      }).catch(function () {
        err.textContent = tr('leadErr');
      }).then(function () {
        leadBusy = false;
        sendLead.disabled = false;
      });
    });
  }

  // ── открытие/закрытие ──────────────────────────────────────────────────────
  var configPromise = null;
  function openPanel() {
    if (open) return;
    open = true;
    setMood('happy', 1400);
    root.setAttribute('data-open', '1');
    launcher.setAttribute('aria-expanded', 'true');
    launcher.setAttribute('aria-label', tr('close'));
    panel.setAttribute('aria-hidden', 'false');
    if (!configPromise) {
      configPromise = loadConfig().then(function (ok) {
        if (!ok) setNotice(tr('netErr'));
        return ok;
      });
    } else {
      configPromise.then(function () { if (!cfg) setNotice(tr('netErr')); });
    }
    setTimeout(function () {
      if (!inputBlocked) input.focus();
      else $('.sa-close').focus();
    }, 60);
  }

  function closePanel() {
    if (!open) return;
    open = false;
    setMood('idle');
    root.setAttribute('data-open', '0');
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-label', tr('open'));
    panel.setAttribute('aria-hidden', 'true');
    launcher.focus();
    track('close');
  }

  launcher.addEventListener('click', function () {
    if (open) closePanel();
    else openPanel();
  });
  // При наведении маскот улыбается (радуется), а не увеличивается.
  launcher.addEventListener('pointerenter', function () {
    if (hovering) return;
    hovering = true;
    paintMascot();
  });
  launcher.addEventListener('pointerleave', function () {
    if (!hovering) return;
    hovering = false;
    paintMascot();
  });
  $('.sa-close').addEventListener('click', closePanel);
  $('.sa-new').addEventListener('click', resetChat);

  shadow.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      closePanel();
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submit();
  });

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(110, input.scrollHeight) + 'px';
  }
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  });

  function resetChat() {
    messages = [];
    conversationId = null;
    userCount = 0;
    leadShown = false;
    leadDone = false;
    remove('local', convKey());
    remove('session', convKey());
    remove('local', historyKey());
    log.textContent = '';
    greetingShown = false;
    if (rateWaitTimer) { clearTimeout(rateWaitTimer); rateWaitTimer = null; }
    chipsEl.textContent = '';
    leadBox.classList.add('sa-hidden');
    root.setAttribute('data-lead', '0');
    flash(null);
    blockInput(false);
    setNotice('');
    configPromise = null;
    loadConfig();
  }

  function mount() {
    document.documentElement.appendChild(host);
    track('view');
  }

  // Историю диалога загружаем до применения конфига: иначе applyConfig() добавит приветствие
  // в пустой лог, а mount() потом добавит ещё и историю — приветствие задвоится.
  conversationId = loadConversation();
  messages = loadHistory();
  if (messages.length) {
    messages.forEach(function (m) { addMessage(m.role === 'user' ? 'me' : 'bot', m.content); });
  }

  window.__st96SaleAgent = {
    key: KEY,
    open: openPanel,
    close: closePanel,
    appearance: function (a) {
      if (!a || typeof a !== 'object') return look;
      if (M_SKIN[a.mascot]) look.theme = a.mascot;
      if (Array.isArray(a.accessories)) look.accessories = a.accessories.filter(function (x) {
        return x === 'scarf' || x === 'glasses' || x === 'earrings';
      });
      if (M_ACC[a.accessory_color]) look.accColor = a.accessory_color;
      if (a.chat && CHAT_THEMES[a.chat]) {
        look.chat = a.chat;
        root.style.setProperty('--sa-accent', CHAT_THEMES[a.chat].accent);
        root.style.setProperty('--sa-accent-ink', CHAT_THEMES[a.chat].ink);
      }
      if (a.position === 'left' || a.position === 'right') root.setAttribute('data-pos', a.position);
      paintMascot();
      return look;
    },
    reset: resetChat,
  };

  // Остановленный администратором (или клиентом) виджет на сайте не показывается вовсе:
  // берём статус из публичного конфига до монтирования. Ошибка сети — виджет всё равно показываем,
  // иначе из-за разового сбоя клиент потеряет продажи.
  if (demoMock()) {
    applyConfig(demoMock());
    mount();
  } else {
    api('config', null, 'GET').then(function (r) {
      var d = (r && r.data) || {};
      if (d && d.ok && d.status === 'paused') return;
      // Облик маскота (очки, шарф, серьги, скин, тема чата) применяем сразу по первому ответу
      // конфига — иначе посетитель видит лаунчер без очков до открытия чата.
      if (d && d.ok) applyConfig(d);
      mount();
    }).catch(mount);
  }
})();
