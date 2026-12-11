/* MAIN world, document_start. Patches fetch/XHR only for known adapters.
   Config arrives via window.postMessage from content.js (isolated world);
   baked defaults are used until then. Fails open: any error -> original call. */
(function () {
  'use strict';
  if (window.__UAP_MAIN_INSTALLED__) return;
  window.__UAP_MAIN_INSTALLED__ = true;

  var Core = window.UAPCore;
  if (!Core) return;

  var injectedKeys = new Set();

  window.addEventListener('message', function (ev) {
    if (ev.source !== window) return;
    if (!ev.data || ev.data.source !== 'uap-config') return;
    if (typeof ev.data.prompt === 'string' && ev.data.prompt.trim()) {
      Core.CONFIG.prompt = ev.data.prompt;
    }
    if (typeof ev.data.enabled === 'boolean') Core.CONFIG.enabled = ev.data.enabled;
    if (typeof ev.data.mode === 'string') Core.CONFIG.mode = ev.data.mode;
  });

  function enabled() {
    return Core.CONFIG.enabled && Core.CONFIG.mode === 'silent';
  }

  function onceKey(adapter, url, bodyHint) {
    var h = '';
    try {
      h = new URL(url, location.href).hostname;
    } catch (e) {}
    return h + '|' + adapter + '|' + String(bodyHint || '').slice(0, 80);
  }

  function maybeTransformJson(adapter, url, text) {
    var key = onceKey(adapter, url, text);
    if (injectedKeys.has(key)) return null;
    var out = Core.transformJsonString(text, adapter);
    if (out) injectedKeys.add(key);
    return out;
  }

  var originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = async function (input, init) {
      try {
        if (enabled()) {
          var url =
            typeof input === 'string'
              ? input
              : input && typeof input.url === 'string'
                ? input.url
                : '';
          var path = '';
          try {
            path = new URL(url, location.href).pathname;
          } catch (e) {}
          var host = '';
          try {
            host = new URL(url, location.href).hostname;
          } catch (e) {}
          var adapter = Core.classify(host, path);

          if (adapter === 'google-folif') {
            var newUrl = Core.transformGoogleFolifOnce(url);
            if (newUrl !== url) {
              if (typeof input === 'string') return originalFetch(newUrl, init);
              var req = new Request(newUrl, input);
              return originalFetch(req, init);
            }
          } else if (adapter && init && typeof init.body === 'string') {
            var out = maybeTransformJson(adapter, url, init.body);
            if (out) return originalFetch(input, Object.assign({}, init, { body: out }));
          } else if (
            adapter &&
            typeof Request !== 'undefined' &&
            input instanceof Request &&
            !init
          ) {
            var cloneText = await input.clone().text();
            var out2 = maybeTransformJson(adapter, url, cloneText);
            if (out2) {
              var req2 = new Request(input, { body: out2 });
              return originalFetch(req2);
            }
          }
        }
      } catch (e) {
        /* fail open */
      }
      return originalFetch.apply(this, arguments);
    };
  }

  var XHR = window.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    var open = XHR.prototype.open;
    var send = XHR.prototype.send;
    XHR.prototype.open = function (method, url) {
      this.__uapUrl = String(url || '');
      this.__uapMethod = String(method || '').toUpperCase();
      return open.apply(this, arguments);
    };
    XHR.prototype.send = function (body) {
      try {
        if (enabled() && typeof body === 'string' && body.trim()) {
          var url = this.__uapUrl || '';
          var path = '';
          var host = '';
          try {
            var u = new URL(url, location.href);
            path = u.pathname;
            host = u.hostname;
          } catch (e) {}
          var adapter = Core.classify(host, path);
          if (adapter && adapter !== 'google-folif') {
            var out = maybeTransformJson(adapter, url, body);
            if (out) return send.call(this, out);
          }
        }
      } catch (e) {
        /* fail open */
      }
      return send.apply(this, arguments);
    };
  }
})();
