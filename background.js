/* Registers content.js on user-added custom domains (opt-in only).
   Known sites are declared statically in manifest.json. */
(function () {
  'use strict';

  var PREFIX = 'uap-custom-';

  function domainToMatch(domain) {
    var d = String(domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!d || d.indexOf('.') === -1 || /[\s<>"']/.test(d)) return null;
    return '*://' + d + '/*';
  }

  async function registerCustom() {
    try {
      var data = await chrome.storage.local.get({ customDomains: [] });
      var domains = Array.isArray(data.customDomains) ? data.customDomains : [];
      var matches = [];
      domains.forEach(function (d) {
        var m = domainToMatch(d);
        if (m) matches.push(m);
      });

      var existing = await chrome.scripting.getRegisteredContentScripts();
      var oldIds = existing
        .filter(function (s) {
          return s.id && s.id.indexOf(PREFIX) === 0;
        })
        .map(function (s) {
          return s.id;
        });
      if (oldIds.length) {
        await chrome.scripting.unregisterContentScripts({ ids: oldIds });
      }
      if (!matches.length) return;
      await chrome.scripting.registerContentScripts([
        {
          id: PREFIX + '0',
          js: ['content.js'],
          matches: matches,
          runAt: 'document_idle',
          persistAcrossSessions: true,
        },
      ]);
    } catch (e) {
      console.warn('[UAP] registerCustom failed', e);
    }
  }

  chrome.runtime.onInstalled.addListener(registerCustom);
  chrome.runtime.onStartup.addListener(registerCustom);
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.type === 'uap-reregister') registerCustom();
  });
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'local' && changes.customDomains) registerCustom();
    });
  }
})();
