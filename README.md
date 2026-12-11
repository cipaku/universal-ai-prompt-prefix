# Universal AI Prompt Prefix

Addon MV3 pentru Chromium/Brave. Adaugă automat promptul tău permanent la primul mesaj dintr-o conversație nouă.

Prompt implicit:

> Keep all replies short, direct and concise. Be thorough on research and take your time to get the information you need. Do not try to find/invent a reply for something if there is no data/info just say so.

## Instalare în Brave/Chrome

1. Deschide `brave://extensions` (sau `chrome://extensions`).
2. Activează **Developer mode**.
3. Click **Load unpacked** și alege folderul `universal-ai-prompt-prefix`.
4. Click iconul extensiei și verifică promptul/modul. Salvează.

Nu ai nevoie de Rust/WASM: interceptarea `fetch`/XHR și DOM-ul se fac în JavaScript în MAIN world. WASM ar adăuga bridge JS degeaba.

## Cum funcționează

### Silențios, prin rețea (dacă există adaptor)

- **Google AI Mode:** interceptează `GET /async/folif`. Păstrează query-ul utilizatorului primul (Google îl folosește ca topic), apoi adaugă instrucțiunile. Se aplică numai când ești în suprafața AI Mode (`udm=50`), inclusiv după click pe tab-ul **Mod AI** dintr-o căutare pornită din bara de adrese. Nu modifică căutarea web obișnuită.
- **ChatGPT:** modifică primul mesaj user din payload-ul `/backend-api/...conversation`, doar la conversații noi.
- **Claude / DeepSeek:** adaugă promptul înaintea câmpului `prompt` din request-ul de completion.

### Universal send-capture (implicit activ)

Pe orice alt site, extensia detectează un composer de chat AI (textarea/contenteditable vizibil + buton Send real + semnal AI/chat) și, în fază capture la Enter/click pe Send, adaugă promptul la începutul mesajului înainte ca site-ul să îl vadă. O singură dată per conversație. Nu folosește `<all_urls>` pentru rețea, doar pentru detectorul DOM.

Excluzii stricte: căsuțe de căutare (`name=q`, Search), formulare cu parolă/email și câmpuri invizibile/dezactivate.

### Vizibil, doar dacă dezactivezi universal

Dacă debifezi „Universal send-capture” în popup, pe site-uri fără adaptor promptul e inserat vizibil în căsuță la chat nou. Îl poți șterge înainte de Send.

### Domenii custom

În popup poți adăuga un domeniu AI mai mic: cere permisiunea doar pentru domeniul respectiv și îl înregistrează dinamic, pentru detectorul universal.

## Setări

- **Mode: Silent** — rețea unde există adaptor + universal send-capture în rest (implicit activ).
- **Mode: Visible** — doar inserare vizibilă, fără patch de rețea și fără send-capture.
- **Mode: Off / Enabled dezactivat** — nu face nimic.
- **Universal send-capture** — bifat implicit. Debifează-l dacă vrei doar adaptoarele de rețea + fallback vizibil.

Setările stau în `chrome.storage.local`. Niciun server, niciun tracking, fără cod la distanță.

## Limitări reale

- Nu e un prompt system adevărat pe toate site-urile; la adaptorii de rețea este prefix în primul mesaj user, iar la fallback este text vizibil.
- Endpoint-urile/selectorii se pot schimba; adaptoarele trebuie întreținute.
- Gemini web folosește fallback vizibil, nu interceptare de rețea.
- API-urile neoficiale ale site-urilor se pot schimba fără notificare. Dacă un site nu mai merge, dezactivează extensia pentru acel domeniu din popup/manifest.
- Permisiunile de rețea sunt doar pe domeniile listate în manifest. Detectorul universal rulează pe `<all_urls>` doar ca content script DOM (fără rețea, fără exfiltrare), activ implicit; browserul va arăta avertismentul standard “read and change data on all sites” la instalare unpacked.

## Teste

- `tests/core-test.html` — 17 verificări PASS pentru transformările de payload și Google folif.
- `tests/universal-test.html` — 12 verificări PASS: detectare AI textarea/contenteditable, respingere search/parole, prepend la Enter fără dublare.
- `tests/syntax-test.html` — parsează toate fișierele JS și manifestul.

Deschide-le cu `file://` în Chrome/Brave (cu `--allow-file-access-from-files` pentru syntax-test).
