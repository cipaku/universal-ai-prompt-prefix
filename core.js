/* Universal AI Prompt Prefix - shared pure transform logic.
   Loaded in MAIN world before main-world.js. No chrome.* APIs here.
   Also loadable in a plain page/Node vm for tests (window/globalThis). */
(function (global) {
  'use strict';

  var DEFAULT_PROMPT =
    'Keep all replies short, direct and concise. Be thorough on research and take your time to get the information you need. Do not try to find/invent a reply for something if there is no data/info just say so.';

  var MARKER = 'Keep all replies short, direct and concise';

  var CONFIG = {
    prompt: DEFAULT_PROMPT,
    enabled: true,
    mode: 'silent', // 'silent' | 'visible' | 'off'
  };

  function alreadyInjected(text) {
    return typeof text === 'string' && text.indexOf(MARKER) !== -1;
  }

  function withPrompt(text) {
    if (typeof text !== 'string' || !text.trim()) return text;
    if (alreadyInjected(text)) return text;
    return CONFIG.prompt + '\n\n' + text;
  }

  function pathnameOf(url) {
    try {
      return new URL(url, 'https://placeholder.invalid').pathname;
    } catch (e) {
      return String(url || '');
    }
  }

  function hostOf(url) {
    try {
      return new URL(url, 'https://placeholder.invalid').hostname;
    } catch (e) {
      return '';
    }
  }

  /* Google AI Mode: page JS calls GET /async/folif?q=<query>&...
     Keep the user query first (Google uses q as topic), append standing
     instructions after it. Only when udm=50/AI Mode context or folif path. */
  function transformGoogleFolif(url) {
    if (typeof url !== 'string' || !url) return url;
    var path = pathnameOf(url);
    if (path.indexOf('/async/folif') === -1) return url;
    try {
      var u = new URL(url, locationBase());
      var q = u.searchParams.get('q');
      if (!q || alreadyInjected(q)) return url;
      u.searchParams.set('q', q + '\n\n' + CONFIG.prompt);
      return u.toString();
    } catch (e) {
      return url;
    }
  }

  /* Folif follow-ups carry session/thread state tied to the first request;
     rewriting them breaks the thread ("something went wrong"). Inject once
     per page load, pass every later folif request through untouched. */
  var folifInjected = false;

  function transformGoogleFolifOnce(url) {
    if (folifInjected) return url;
    var out = transformGoogleFolif(url);
    if (out !== url) folifInjected = true;
    return out;
  }

  function locationBase() {
    try {
      return location.href;
    } catch (e) {
      return 'https://www.google.com/';
    }
  }

  function isGoogleAiModeContext() {
    try {
      var p = new URLSearchParams(location.search);
      return p.get('udm') === '50';
    } catch (e) {
      return false;
    }
  }

  /* ChatGPT: {messages:[{author:{role:'user'},content:{parts:[string]}}], parent_message_id}
     New conversation heuristic: parent_message_id is null/absent-ish root id, or no assistant msg. */
  function transformChatGptBody(obj) {
    if (!obj || !Array.isArray(obj.messages)) return { changed: false };
    var hasAssistant = obj.messages.some(function (m) {
      return m && m.author && m.author.role === 'assistant';
    });
    if (hasAssistant) return { changed: false };
    for (var i = 0; i < obj.messages.length; i++) {
      var m = obj.messages[i];
      if (m && m.author && m.author.role === 'user' && m.content && Array.isArray(m.content.parts)) {
        for (var j = 0; j < m.content.parts.length; j++) {
          if (typeof m.content.parts[j] === 'string' && m.content.parts[j].trim()) {
            if (alreadyInjected(m.content.parts[j])) return { changed: false };
            m.content.parts[j] = withPrompt(m.content.parts[j]);
            return { changed: true };
          }
        }
      }
    }
    return { changed: false };
  }

  /* Claude completion + DeepSeek completion both use a top-level prompt string. */
  function transformPromptFieldBody(obj) {
    if (!obj || typeof obj.prompt !== 'string' || !obj.prompt.trim()) return { changed: false };
    if (alreadyInjected(obj.prompt)) return { changed: false };
    obj.prompt = withPrompt(obj.prompt);
    return { changed: true };
  }

  /* Conservative generic walker for experimental custom adapters:
     first string value under common user-text keys only. */
  var GENERIC_KEYS = ['prompt', 'message', 'content', 'text', 'input', 'query', 'q'];

  function transformGenericBody(node, depth) {
    if (!node || typeof node !== 'object' || depth > 6) return { changed: false };
    for (var i = 0; i < GENERIC_KEYS.length; i++) {
      var k = GENERIC_KEYS[i];
      if (typeof node[k] === 'string' && node[k].trim()) {
        if (alreadyInjected(node[k])) return { changed: false };
        node[k] = withPrompt(node[k]);
        return { changed: true };
      }
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var v = node[keys[j]];
      if (v && typeof v === 'object') {
        var r = transformGenericBody(v, depth + 1);
        if (r.changed) return r;
      }
    }
    return { changed: false };
  }

  function classify(host, path) {
    host = String(host || '').toLowerCase();
    path = String(path || '');
    if (host === 'www.google.com' || host === 'google.com') {
      if (path.indexOf('/async/folif') !== -1) return 'google-folif';
      return null;
    }
    if (host === 'chatgpt.com' || host === 'chat.openai.com') {
      if (/\/backend-api\/.*conversation/.test(path)) return 'chatgpt';
      return null;
    }
    if (host === 'claude.ai') {
      if (/\/chat_conversations\/[^/]+\/completion/.test(path)) return 'prompt-field';
      return null;
    }
    if (host === 'chat.deepseek.com') {
      if (path.indexOf('/api/v0/chat/completion') !== -1) return 'prompt-field';
      return null;
    }
    return null;
  }

  function transformJsonString(text, adapter) {
    if (typeof text !== 'string' || !text.trim()) return null;
    var obj;
    try {
      obj = JSON.parse(text);
    } catch (e) {
      return null;
    }
    var r;
    if (adapter === 'chatgpt') r = transformChatGptBody(obj);
    else if (adapter === 'prompt-field') r = transformPromptFieldBody(obj);
    else if (adapter === 'generic') r = transformGenericBody(obj, 0);
    else return null;
    if (!r || !r.changed) return null;
    return JSON.stringify(obj);
  }

  var api = {
    DEFAULT_PROMPT: DEFAULT_PROMPT,
    MARKER: MARKER,
    CONFIG: CONFIG,
    alreadyInjected: alreadyInjected,
    withPrompt: withPrompt,
    transformGoogleFolif: transformGoogleFolif,
    transformGoogleFolifOnce: transformGoogleFolifOnce,
    transformChatGptBody: transformChatGptBody,
    transformPromptFieldBody: transformPromptFieldBody,
    transformGenericBody: transformGenericBody,
    classify: classify,
    transformJsonString: transformJsonString,
    isGoogleAiModeContext: isGoogleAiModeContext,
  };

  global.UAPCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
