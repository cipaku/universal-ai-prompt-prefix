/* ISOLATED world.
   1) Bridges config to MAIN world (silent network adapters).
   2) Universal send-capture (active by default): strict AI-composer detection,
      prepends the standing prompt in the capture phase of Enter/click-Send,
      before the site's own handlers run. Skipped on NETWORK_HOSTS (adapter there).
   3) Visible auto-insert fallback only when universal mode is turned off. */
(function () {
  'use strict';
  if (window.__UAP_CONTENT_INSTALLED__) return;
  window.__UAP_CONTENT_INSTALLED__ = true;

  var DEFAULT_PROMPT =
    'Keep all replies short, direct and concise. Be thorough on research and take your time to get the information you need. Do not try to find/invent a reply for something if there is no data/info just say so.';

  var NETWORK_HOSTS = [
    'chatgpt.com',
    'chat.openai.com',
    'claude.ai',
    'chat.deepseek.com',
    'www.google.com',
    'google.com',
  ];

  var CFG = { prompt: DEFAULT_PROMPT, enabled: true, mode: 'silent', universal: true };

  function hostMatches(list) {
    return list.indexOf(location.hostname) !== -1;
  }

  function postConfig() {
    try {
      window.postMessage(
        {
          source: 'uap-config',
          prompt: CFG.prompt,
          enabled: CFG.enabled !== false,
          mode: CFG.mode || 'silent',
          universal: CFG.universal !== false,
        },
        location.origin
      );
    } catch (e) {}
  }

  function applyCfg(raw) {
    if (!raw) return;
    if (typeof raw.prompt === 'string' && raw.prompt.trim()) CFG.prompt = raw.prompt;
    if (typeof raw.enabled === 'boolean') CFG.enabled = raw.enabled;
    if (typeof raw.mode === 'string') CFG.mode = raw.mode;
    CFG.universal = raw.universal !== false; // active by default
    postConfig();
  }

  /* ---------------- composer helpers (visible fallback) ---------------- */

  var composerSelectors = [
    '#prompt-textarea',
    'textarea',
    '[contenteditable="true"]',
    '[role="textbox"][contenteditable="true"]',
    '.ProseMirror[contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    'div[aria-label*="message" i][contenteditable="true"]',
    'div[aria-label*="prompt" i][contenteditable="true"]',
  ];

  function findComposer() {
    for (var i = 0; i < composerSelectors.length; i++) {
      var el = document.querySelector(composerSelectors[i]);
      if (el && !el.disabled && el.offsetParent !== null) return el;
    }
    return null;
  }

  function composerText(el) {
    if (!el) return '';
    return (el.value != null ? el.value : el.innerText || el.textContent || '') || '';
  }

  function looksLikeNewChat() {
    var userMsgs = document.querySelectorAll(
      '[data-testid*="user-message"], [data-user-message-bubble="true"], .user-message, [class*="query-text"]'
    );
    return !(userMsgs && userMsgs.length > 0);
  }

  function insertText(el, text) {
    el.focus();
    try {
      var sel = window.getSelection();
      if (sel) {
        sel.selectAllChildren(el);
        sel.collapseToEnd();
      }
    } catch (e) {}
    var ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (e) {}
    if (!ok) {
      if ('value' in el) {
        el.value = text + '\n\n';
      } else {
        el.innerText = text + '\n\n';
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }
  }

  function tryVisibleInsert() {
    if (CFG.enabled === false || CFG.mode === 'off') return;
    if (CFG.universal !== false) return; // send-capture supersedes visible insert
    if (hostMatches(NETWORK_HOSTS)) return;
    if (location.hostname === 'x.com' && location.pathname.indexOf('grok') === -1) return;
    var key = 'uap-visible-' + location.pathname;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch (e) {}
    if (!looksLikeNewChat()) return;
    var el = findComposer();
    if (!el || composerText(el).trim()) return;
    insertText(el, CFG.prompt);
    try {
      sessionStorage.setItem(key, '1');
    } catch (e) {}
  }

  /* ---------------- universal send-capture ---------------- */

  var AI_WORDS = [
    'ai', 'chat', 'prompt', 'message', 'ask', 'assistant', 'gemini', 'gpt',
    'claude', 'copilot', 'perplexity', 'grok', 'deepseek', 'chatgpt',
    'întreabă', 'intreabă', 'modul ai',
  ];

  function hasAiWord(text) {
    if (!text) return false;
    var tokens = String(text).toLowerCase().split(/[^a-z0-9ăâîșşţț-]+/i);
    for (var i = 0; i < AI_WORDS.length; i++) {
      if (tokens.indexOf(AI_WORDS[i]) !== -1) return true;
    }
    return String(text).toLowerCase().indexOf('modul ai') !== -1;
  }

  function isVisibleEl(el) {
    return !!(el && el.offsetParent !== null && !el.disabled && !el.readOnly);
  }

  function formHasSecret(el) {
    var form = el.closest ? el.closest('form') : null;
    if (!form) return false;
    return !!form.querySelector(
      'input[type="password"], input[autocomplete="current-password"], input[autocomplete="new-password"], input[name*="password" i], input[name*="passwd" i]'
    );
  }

  function isGoogleAiModePage() {
    try {
      return new URLSearchParams(location.search).get('udm') === '50';
    } catch (e) {
      return false;
    }
  }

  function isSearchBox(el) {
    var name = (el.getAttribute && el.getAttribute('name')) || '';
    if (name === 'q') return true;
    var sig = [
      el.getAttribute && el.getAttribute('aria-label'),
      el.placeholder,
      el.getAttribute && el.getAttribute('role'),
    ]
      .join(' ')
      .toLowerCase();
    var looksSearch = /(^|\s)(search|caută|cauta)(\s|$)/.test(sig) || sig.indexOf('google search') !== -1;
    if (looksSearch && !isGoogleAiModePage()) return true;
    return false;
  }

  function ancestors(el) {
    var list = [];
    var cur = el;
    for (var i = 0; cur && i < 6; i++) {
      list.push(cur);
      cur = cur.parentElement;
    }
    return list;
  }

  function isSendButton(btn) {
    if (!btn) return false;
    var label = (
      (btn.getAttribute && (btn.getAttribute('aria-label') || btn.getAttribute('title') || '')) +
      ' ' +
      (btn.getAttribute && btn.getAttribute('data-testid') || '') +
      ' ' +
      (btn.type || '')
    ).toLowerCase();
    if (btn.type === 'submit') return true;
    return /(send|trimite|submit|arrow_upward|paper-plane|send-message)/.test(label);
  }

  function findSendButton(el) {
    var chain = ancestors(el);
    for (var i = 0; i < chain.length; i++) {
      var btns = chain[i].querySelectorAll
        ? chain[i].querySelectorAll('button, input[type="submit"]')
        : [];
      for (var j = 0; j < btns.length; j++) {
        if (isSendButton(btns[j])) return btns[j];
      }
    }
    return null;
  }

  function containerLooksChatty(el) {
    var chain = ancestors(el);
    for (var i = 0; i < chain.length; i++) {
      var sig = (
        (chain[i].className || '') +
        ' ' +
        (chain[i].id || '') +
        ' ' +
        (chain[i].getAttribute && chain[i].getAttribute('data-testid') || '')
      ).toLowerCase();
      if (/(chat|composer|prompt|conversation|message-box)/.test(sig)) return true;
    }
    return false;
  }

  function isAIChatInput(el) {
    if (!el) return false;
    var isText =
      el.tagName === 'TEXTAREA' ||
      (el.isContentEditable && el.getAttribute && el.getAttribute('contenteditable') !== 'false');
    if (!isText || !isVisibleEl(el)) return false;
    if (!composerText(el).trim()) return false;
    if (formHasSecret(el)) return false;
    if (isSearchBox(el)) return false;

    var signals = [
      el.placeholder,
      el.getAttribute && el.getAttribute('aria-label'),
      el.getAttribute && el.getAttribute('data-testid'),
      el.id,
      el.className,
      document.title,
    ]
      .join(' ')
      .toLowerCase();

    var hasSend = !!findSendButton(el);
    var hasAi = hasAiWord(signals);
    var chatty = containerLooksChatty(el);

    // Require a real send affordance plus an AI/chat signal. No lone-substring
    // "ai" matching, no bare "any button with an SVG" heuristic.
    return hasSend && (hasAi || chatty);
  }

  var injectedKey = null;
  var injectedHref = location.href;

  function currentKey() {
    return location.origin + location.pathname;
  }

  function alreadyHasPrompt(text) {
    if (!text || !CFG.prompt) return false;
    return text.indexOf(CFG.prompt.slice(0, 40)) !== -1;
  }

  function prependAtSend(el) {
    var existing = composerText(el);
    if (!existing.trim() || alreadyHasPrompt(existing)) return false;
    var prefix = CFG.prompt.trim() + '\n\n';

    if (el.tagName === 'TEXTAREA') {
      try {
        var setter = Object.getOwnPropertyDescriptor(
          window.HTMLTextAreaElement.prototype,
          'value'
        ).set;
        setter.call(el, prefix + existing);
      } catch (e) {
        el.value = prefix + existing;
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: prefix }));
    } else {
      el.focus();
      var inserted = false;
      try {
        var sel = window.getSelection();
        var range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        var dt = new DataTransfer();
        dt.setData('text/plain', prefix);
        var ev = new ClipboardEvent('paste', {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        });
        el.dispatchEvent(ev);
        inserted = composerText(el).indexOf(CFG.prompt.slice(0, 40)) !== -1;
      } catch (e) {}
      if (!inserted) {
        try {
          inserted = document.execCommand('insertText', false, prefix);
        } catch (e) {}
      }
      if (!inserted || composerText(el).indexOf(CFG.prompt.slice(0, 40)) === -1) {
        var node = document.createTextNode(prefix);
        if (el.firstChild) el.insertBefore(node, el.firstChild);
        else el.appendChild(node);
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: prefix }));
    }
    injectedKey = currentKey();
    return true;
  }

  function shouldInject(el) {
    if (CFG.enabled === false || CFG.mode === 'off' || CFG.universal === false) return false;
    if (hostMatches(NETWORK_HOSTS)) return false; // silent network adapter there
    if (!isAIChatInput(el)) return false;
    if (alreadyHasPrompt(composerText(el))) return false;
    // Once per conversation: block repeats while user messages exist in DOM.
    // A fresh chat (no user messages rendered) is allowed again.
    if (injectedKey === currentKey() && !looksLikeNewChat()) return false;
    return true;
  }

  document.addEventListener(
    'keydown',
    function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
      var el = document.activeElement;
      if (shouldInject(el)) prependAtSend(el);
    },
    true
  );

  document.addEventListener(
    'click',
    function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn || !isSendButton(btn)) return;
      var scope = btn.closest ? btn.closest('form') : null;
      var el = null;
      if (scope) {
        el = scope.querySelector('textarea, [contenteditable="true"]');
      }
      if (!el) {
        var chain = ancestors(btn);
        for (var i = 0; i < chain.length && !el; i++) {
          el = chain[i].querySelector
            ? chain[i].querySelector('textarea, [contenteditable="true"]')
            : null;
        }
      }
      if (el && shouldInject(el)) prependAtSend(el);
    },
    true
  );

  // Reset the once-per-conversation guard on SPA navigation.
  setInterval(function () {
    if (location.href !== injectedHref) {
      injectedHref = location.href;
      injectedKey = null;
    }
  }, 600);

  /* ---------------- init / config ---------------- */

  function loadAndRun() {
    chrome.storage.local.get(
      { prompt: DEFAULT_PROMPT, enabled: true, mode: 'silent', universal: true, customDomains: [] },
      function (cfg) {
        applyCfg(cfg);
        if (CFG.universal === false) {
          var tries = 0;
          var timer = setInterval(function () {
            tries++;
            tryVisibleInsert();
            if (tries > 40) clearInterval(timer);
          }, 250);
        }
      }
    );
    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        chrome.storage.local.get(
          { prompt: DEFAULT_PROMPT, enabled: true, mode: 'silent', universal: true },
          applyCfg
        );
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadAndRun, { once: true });
  } else {
    loadAndRun();
  }
  try {
    chrome.storage.local.get(
      { prompt: DEFAULT_PROMPT, enabled: true, mode: 'silent', universal: true },
      applyCfg
    );
  } catch (e) {}

  window.__UAP_UNIVERSAL_TEST__ = {
    isAIChatInput: isAIChatInput,
    prependAtSend: prependAtSend,
    setConfig: applyCfg,
    getConfig: function () {
      return CFG;
    },
  };
})();
