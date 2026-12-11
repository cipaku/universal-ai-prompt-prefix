(function () {
  'use strict';

  var DEFAULT_PROMPT =
    'Keep all replies short, direct and concise. Be thorough on research and take your time to get the information you need. Do not try to find/invent a reply for something if there is no data/info just say so.';

  var promptEl = document.getElementById('prompt');
  var modeEl = document.getElementById('mode');
  var enabledEl = document.getElementById('enabled');
  var universalEl = document.getElementById('universal');
  var statusEl = document.getElementById('status');
  var domainEl = document.getElementById('domain');
  var listEl = document.getElementById('customList');

  function setStatus(text) {
    statusEl.textContent = text || '';
  }

  function renderCustom(list) {
    listEl.innerHTML = '';
    (list || []).forEach(function (d) {
      var li = document.createElement('li');
      li.textContent = d;
      listEl.appendChild(li);
    });
  }

  function load() {
    chrome.storage.local.get(
      { prompt: DEFAULT_PROMPT, enabled: true, mode: 'silent', universal: true, customDomains: [] },
      function (cfg) {
        promptEl.value = cfg.prompt || DEFAULT_PROMPT;
        modeEl.value = cfg.mode || 'silent';
        enabledEl.checked = cfg.enabled !== false;
        if (universalEl) universalEl.checked = cfg.universal !== false;
        renderCustom(cfg.customDomains);
      }
    );
  }

  document.getElementById('save').addEventListener('click', function () {
    chrome.storage.local.set(
      {
        prompt: promptEl.value.trim() || DEFAULT_PROMPT,
        mode: modeEl.value,
        enabled: !!enabledEl.checked,
        universal: universalEl ? !!universalEl.checked : true,
      },
      function () {
        setStatus('Saved. Reload the AI tab to apply.');
      }
    );
  });

  document.getElementById('addDomain').addEventListener('click', async function () {
    var d = domainEl.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!d || d.indexOf('.') === -1) {
      setStatus('Enter a valid domain.');
      return;
    }
    var origin = 'https://' + d + '/*';
    try {
      var granted = await chrome.permissions.request({ origins: [origin] });
      if (!granted) {
        setStatus('Permission denied.');
        return;
      }
      var data = await chrome.storage.local.get({ customDomains: [] });
      var list = Array.isArray(data.customDomains) ? data.customDomains : [];
      if (list.indexOf(d) === -1) list.push(d);
      await chrome.storage.local.set({ customDomains: list });
      chrome.runtime.sendMessage({ type: 'uap-reregister' });
      renderCustom(list);
      domainEl.value = '';
      setStatus('Added. Reload that site.');
    } catch (e) {
      setStatus('Failed: ' + e.message);
    }
  });

  load();
})();
