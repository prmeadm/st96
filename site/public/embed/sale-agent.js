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
      rate: 'Слишком много сообщений. Подождите минуту.',
      netErr: 'Нет связи. Проверьте интернет и попробуйте ещё раз.',
      retry: 'Повторить',
      greetingFallback: 'Здравствуйте! Чем могу помочь?',
      privacy: 'Политика конфиденциальности',
      powered: 'AI-агент',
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
      rate: 'Too many messages. Please wait a minute.',
      netErr: 'Connection problem. Check your internet and try again.',
      retry: 'Retry',
      greetingFallback: 'Hello! How can I help?',
      privacy: 'Privacy policy',
      powered: 'AI agent',
    },
  };

  var CSS = [
    ':host{all:initial}',
    '*,*::before,*::after{box-sizing:border-box}',
    '.sa-root{position:fixed;z-index:2147483000;--sa-accent:#d8ff3f;--sa-ink:#0b0b0f;--sa-paper:#ffffff;--sa-mute:#6b6b73;--sa-line:#e6e4dc;--sa-soft:#f5f4ef;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:var(--sa-ink)}',
    '.sa-root[data-pos="right"]{right:20px;bottom:20px}',
    '.sa-root[data-pos="left"]{left:20px;bottom:20px}',
    '.sa-launcher{width:56px;height:56px;border-radius:50%;border:0;background:var(--sa-accent);color:#0b0b0f;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.22);transition:transform .16s ease,box-shadow .16s ease}',
    '.sa-launcher:hover{transform:translateY(-2px);box-shadow:0 14px 34px rgba(0,0,0,.26)}',
    '.sa-launcher:focus-visible{outline:3px solid #0b0b0f;outline-offset:3px}',
    '.sa-launcher svg{width:26px;height:26px;display:block}',
    '.sa-launcher .x{display:none}',
    '.sa-root[data-open="1"] .sa-launcher .chat{display:none}',
    '.sa-root[data-open="1"] .sa-launcher .x{display:block}',
    '.sa-panel{position:absolute;bottom:72px;width:380px;height:560px;max-height:calc(100vh - 120px);background:var(--sa-paper);border:1px solid var(--sa-line);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.26);display:flex;flex-direction:column;overflow:hidden;opacity:0;transform:translateY(10px) scale(.98);pointer-events:none;transition:opacity .18s ease,transform .18s ease}',
    '.sa-root[data-pos="right"] .sa-panel{right:0}',
    '.sa-root[data-pos="left"] .sa-panel{left:0}',
    '.sa-root[data-open="1"] .sa-panel{opacity:1;transform:none;pointer-events:auto}',
    '.sa-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--sa-line);background:var(--sa-soft)}',
    '.sa-avatar{width:34px;height:34px;border-radius:10px;background:var(--sa-accent);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;flex:none}',
    '.sa-head-text{min-width:0;flex:1}',
    '.sa-name{font-size:14px;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sa-status{font-size:11.5px;color:var(--sa-mute);display:flex;align-items:center;gap:5px;margin-top:2px}',
    '.sa-dot{width:6px;height:6px;border-radius:50%;background:#22a06b;display:inline-block}',
    '.sa-close{width:32px;height:32px;border-radius:9px;border:0;background:transparent;color:var(--sa-mute);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-close:hover{background:rgba(0,0,0,.06);color:var(--sa-ink)}',
    '.sa-close:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-close svg{width:18px;height:18px}',
    '.sa-notice{padding:10px 16px;font-size:13px;line-height:1.45;background:#fff4e5;color:#7a4b00;border-bottom:1px solid var(--sa-line)}',
    '.sa-body{flex:1;display:flex;flex-direction:column;min-height:0}',
    '.sa-log{flex:1;overflow-y:auto;padding:16px 14px 8px;display:flex;flex-direction:column;gap:10px;scroll-behavior:smooth}',
    '.sa-msg{max-width:86%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word}',
    '.sa-msg.bot{align-self:flex-start;background:var(--sa-soft);border:1px solid var(--sa-line);border-bottom-left-radius:5px}',
    '.sa-msg.me{align-self:flex-end;background:var(--sa-accent);color:var(--sa-ink);border-bottom-right-radius:5px}',
    '.sa-msg.err{align-self:flex-start;background:#fff1f0;border:1px solid #ffd6d2;color:#8a1f13;font-size:13px}',
    '.sa-typing{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;background:var(--sa-soft);border:1px solid var(--sa-line);border-radius:14px;border-bottom-left-radius:5px}',
    '.sa-typing i{width:6px;height:6px;border-radius:50%;background:var(--sa-mute);animation:sa-b 1s infinite ease-in-out}',
    '.sa-typing i:nth-child(2){animation-delay:.15s}.sa-typing i:nth-child(3){animation-delay:.3s}',
    '@keyframes sa-b{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}',
    '.sa-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px}',
    '.sa-chips:empty{display:none}',
    '.sa-chip{border:1px solid var(--sa-line);background:var(--sa-paper);color:var(--sa-ink);border-radius:999px;padding:6px 11px;font-size:12.5px;cursor:pointer}',
    '.sa-chip:hover{background:var(--sa-soft)}',
    '.sa-lead{margin:8px 14px 0;border:1px solid var(--sa-line);border-radius:14px;padding:12px;background:var(--sa-soft)}',
    '.sa-lead h3{margin:0 0 2px;font-size:14px}',
    '.sa-lead p{margin:0 0 10px;font-size:12px;color:var(--sa-mute)}',
    '.sa-field{width:100%;border:1px solid var(--sa-line);border-radius:10px;padding:9px 11px;font-size:13.5px;background:var(--sa-paper);color:var(--sa-ink);margin-bottom:8px;font-family:inherit}',
    '.sa-field:focus{outline:2px solid var(--sa-accent);outline-offset:1px}',
    '.sa-consent{display:flex;gap:8px;align-items:flex-start;font-size:12px;line-height:1.4;color:var(--sa-mute);margin:2px 0 10px}',
    '.sa-consent input{margin-top:2px;accent-color:#0b0b0f}',
    '.sa-consent a{color:var(--sa-mute)}',
    '.sa-row{display:flex;gap:8px}',
    '.sa-btn{flex:1;border:0;border-radius:10px;padding:10px 12px;font-size:13.5px;font-weight:700;cursor:pointer;background:var(--sa-accent);color:var(--sa-ink);font-family:inherit}',
    '.sa-btn.ghost{background:transparent;border:1px solid var(--sa-line);color:var(--sa-ink);font-weight:600}',
    '.sa-btn:disabled{opacity:.5;cursor:default}',
    '.sa-btn:focus-visible{outline:2px solid var(--sa-ink);outline-offset:2px}',
    '.sa-form{display:flex;gap:8px;align-items:flex-end;padding:10px 14px 6px;border-top:1px solid var(--sa-line);margin-top:8px}',
    '.sa-input{flex:1;resize:none;max-height:110px;min-height:42px;border:1px solid var(--sa-line);border-radius:12px;padding:11px 12px;font-size:14px;line-height:1.4;font-family:inherit;color:var(--sa-ink);background:var(--sa-paper)}',
    '.sa-input:focus{outline:2px solid var(--sa-accent);outline-offset:1px}',
    '.sa-send{width:42px;height:42px;border-radius:12px;border:0;background:var(--sa-accent);color:var(--sa-ink);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}',
    '.sa-send:disabled{opacity:.45;cursor:default}',
    '.sa-send svg{width:18px;height:18px}',
    '.sa-foot{display:flex;justify-content:space-between;gap:8px;padding:2px 16px 8px;font-size:10.5px;color:var(--sa-mute)}',
    '.sa-foot a{color:var(--sa-mute)}',
    '.sa-hidden{display:none!important}',
    '@media (max-width:520px){.sa-root[data-pos="right"],.sa-root[data-pos="left"]{right:0;left:0;bottom:0}.sa-panel{position:fixed;inset:0;width:100%;height:100%;max-height:none;border-radius:0;border:0}.sa-launcher{position:fixed;right:16px;bottom:16px}}',
    '@media (prefers-reduced-motion:reduce){.sa-panel,.sa-launcher{transition:none}.sa-log{scroll-behavior:auto}.sa-typing i{animation:none;opacity:.6}}',
  ].join('\n');

  var ICONS = {
    chat: '<svg class="chat" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.9-.9L3 21l1.9-5.1A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    x: '<svg class="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3L3 10.5l7.5 3L14 21z"/></svg>',
  };

  // ── состояние ──────────────────────────────────────────────────────────────
  var cfg = null;
  var lang = FORCED_LANG === 'en' ? 'en' : 'ru';
  var messages = [];
  var conversationId = null;
  var open = false;
  var busy = false;
  var leadShown = false;
  var leadBusy = false;
  var leadDone = false;
  var inputBlocked = false;
  var userCount = 0;
  var retryText = '';

  function tr(key) {
    return (T[lang] && T[lang][key]) || T.ru[key] || key;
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

  function loadConversation() {
    var raw = read('session', 'st96_sa_conv_' + KEY);
    if (!raw) return null;
    try {
      var v = JSON.parse(raw);
      if (v && typeof v.id === 'string' && typeof v.ts === 'number' && Date.now() - v.ts < 24 * 3600 * 1000) return v.id;
    } catch (e) { /* битое значение */ }
    remove('session', 'st96_sa_conv_' + KEY);
    return null;
  }
  function saveConversation(id) {
    if (!id) return;
    conversationId = id;
    store('session', 'st96_sa_conv_' + KEY, JSON.stringify({ id: id, ts: Date.now() }));
  }

  // ── API ────────────────────────────────────────────────────────────────────
  function api(action, body, method) {
    var url = HOST + '/api/sa?action=' + encodeURIComponent(action) + '&key=' + encodeURIComponent(KEY);
    var opts = { method: method || (body ? 'POST' : 'GET'), credentials: 'omit', headers: {} };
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
    '<button class="sa-launcher" type="button" aria-label="' + tr('open') + '" aria-expanded="false">' + ICONS.chat + ICONS.x + '</button>' +
    '<section class="sa-panel" role="dialog" aria-label="' + tr('title') + '" aria-modal="false">' +
      '<header class="sa-head">' +
        '<div class="sa-avatar" aria-hidden="true">AI</div>' +
        '<div class="sa-head-text">' +
          '<div class="sa-name">' + tr('title') + '</div>' +
          '<div class="sa-status"><span class="sa-dot"></span><span class="sa-status-text">' + tr('online') + '</span></div>' +
        '</div>' +
        '<button class="sa-close" type="button" aria-label="' + tr('close') + '">' + ICONS.close + '</button>' +
      '</header>' +
      '<div class="sa-notice sa-hidden" role="status"></div>' +
      '<div class="sa-body">' +
        '<div class="sa-log" role="log" aria-live="polite" aria-label="' + tr('title') + '"></div>' +
        '<div class="sa-chips" role="group" aria-label="' + tr('title') + '"></div>' +
        '<div class="sa-lead sa-hidden"></div>' +
        '<form class="sa-form">' +
          '<textarea class="sa-input" rows="1" maxlength="2000" placeholder="' + tr('placeholder') + '" aria-label="' + tr('placeholder') + '"></textarea>' +
          '<button class="sa-send" type="submit" aria-label="' + tr('send') + '">' + ICONS.send + '</button>' +
        '</form>' +
        '<div class="sa-foot"><span>' + tr('powered') + ' · ST96</span><span class="sa-privacy"></span></div>' +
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
  var statusText = $('.sa-status-text');
  var nameEl = $('.sa-name');
  var avatar = $('.sa-avatar');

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
    if (a.accent && /^#[0-9a-fA-F]{6}$/.test(a.accent)) root.style.setProperty('--sa-accent', a.accent);
    root.setAttribute('data-pos', a.position === 'left' ? 'left' : 'right');
    if (a.name) {
      nameEl.textContent = String(a.name).slice(0, 60);
      avatar.textContent = String(a.name).slice(0, 2).toUpperCase();
    }
    launcher.setAttribute('aria-label', tr('open'));
    $('.sa-close').setAttribute('aria-label', tr('close'));
    input.setAttribute('placeholder', tr('placeholder'));
    input.setAttribute('aria-label', tr('placeholder'));
    sendBtn.setAttribute('aria-label', tr('send'));
    $('.sa-foot span').textContent = tr('powered') + ' · ST96';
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
    if (!messages.length) addMessage('bot', greeting);
    var paused = cfg.status === 'paused';
    var expired = cfg.status === 'expired';
    setStatus(paused);
    if (paused) blockInput(true, tr('paused'));
    else if (expired) blockInput(true, tr('noCredits'));
    else if (typeof cfg.credits_left === 'number' && cfg.credits_left <= 0) blockInput(true, tr('noCredits'));
  }

  function loadConfig() {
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

  function track(type) {
    api('event', { key: KEY, visitor_id: visitorId(), type: type, page: location.href }).catch(function () { /* noop */ });
  }

  // ── диалог ─────────────────────────────────────────────────────────────────
  function submit() {
    var text = (input.value || '').trim();
    if (!text || busy || inputBlocked) return;
    input.value = '';
    autosize();
    retryText = text;
    messages.push({ role: 'user', content: text });
    userCount += 1;
    addMessage('me', text);
    renderChips([]);
    busy = true;
    sendBtn.disabled = true;
    showTyping(true);
    track('message');

    api('chat', {
      key: KEY,
      visitor_id: visitorId(),
      conversation_id: conversationId,
      page: location.href,
      messages: messages.slice(-12),
    }).then(function (r) {
      showTyping(false);
      var d = r.data || {};
      if (d.ok && typeof d.reply === 'string') {
        saveConversation(d.conversation_id || null);
        messages.push({ role: 'assistant', content: d.reply });
        addMessage('bot', d.reply);
        renderChips(d.chips);
        if (typeof d.credits_left === 'number' && d.credits_left <= 0) blockInput(true, tr('noCredits'));
        if (d.lead_prompt === true || userCount >= 3 || /(цен|стоим|стоит|купить|заказ|price|cost|buy|order)/i.test(text)) {
          showLeadCta();
        }
      } else {
        handleChatError(d.error || d.code, d.message);
      }
    }).catch(function () {
      showTyping(false);
      addError(tr('netErr'), true);
    }).then(function () {
      busy = false;
      if (!inputBlocked) sendBtn.disabled = false;
      if (open) input.focus();
    });
  }

  function handleChatError(code, message) {
    if (code === 'insufficient_credits') {
      blockInput(true, tr('noCredits'));
      addError(tr('noCredits'));
    } else if (code === 'agent_paused') {
      blockInput(true, tr('paused'));
      addError(tr('paused'));
    } else if (code === 'rate_limited') {
      addError(tr('rate'));
      busy = false;
      sendBtn.disabled = false;
    } else if (code === 'bad_key') {
      blockInput(true, tr('paused'));
      addError(tr('paused'));
    } else {
      addError(message || tr('netErr'), true);
    }
  }

  function showLeadCta() {
    if (leadShown || leadDone) return;
    leadShown = true;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sa-chip';
    b.style.margin = '0 14px 4px';
    b.textContent = tr('leadCta');
    b.addEventListener('click', function () {
      b.remove();
      openLeadForm();
    });
    chipsEl.parentNode.insertBefore(b, chipsEl.nextSibling);
  }

  function openLeadForm() {
    if (leadDone) return;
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
  $('.sa-close').addEventListener('click', closePanel);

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

  document.documentElement.appendChild(host);
  conversationId = loadConversation();

  window.__st96SaleAgent = {
    key: KEY,
    open: openPanel,
    close: closePanel,
    reset: function () {
      messages = [];
      conversationId = null;
      userCount = 0;
      leadShown = false;
      leadDone = false;
      remove('session', 'st96_sa_conv_' + KEY);
      log.textContent = '';
      leadBox.classList.add('sa-hidden');
      blockInput(false);
      setNotice('');
      configPromise = null;
      loadConfig();
    },
  };
})();
