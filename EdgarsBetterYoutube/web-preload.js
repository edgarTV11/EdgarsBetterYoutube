// Laeuft in jeder YouTube/Google-Seite vor deren Skripten und lässt den Browser wie Chrome aussehen
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.executeInMainWorld({
  func: () => {
    const b = [{ brand: 'Chromium', version: '130' }, { brand: 'Google Chrome', version: '130' }, { brand: 'Not?A_Brand', version: '99' }];
    const f = [{ brand: 'Chromium', version: '130.0.0.0' }, { brand: 'Google Chrome', version: '130.0.0.0' }, { brand: 'Not?A_Brand', version: '99.0.0.0' }];
    const uad = {
      brands: b, mobile: false, platform: 'Windows',
      getHighEntropyValues: () => Promise.resolve({
        brands: b, fullVersionList: f, mobile: false, platform: 'Windows', platformVersion: '15.0.0',
        architecture: 'x86', bitness: '64', model: '', uaFullVersion: '130.0.0.0', wow64: false,
      }),
      toJSON() { return { brands: b, mobile: false, platform: 'Windows' }; },
    };
    try { Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => uad, configurable: true }); } catch (e) {}
    try { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); } catch (e) {}
    if (!window.chrome) window.chrome = { runtime: {} };
  },
});

// Klick auf ein Video abfangen, BEVOR YouTube die Seite umbaut
function videoHref(e) {
  const a = e.composedPath().find((n) => n && n.tagName === 'A' && n.href);
  if (!a) return null;
  const h = a.hostname;
  const yt = h === 'youtube.com' || h.endsWith('.youtube.com');
  if ((yt && /^\/(watch$|shorts\/|live\/)/.test(a.pathname)) || h === 'youtu.be') return a.href;
  return null;
}
let isYouTubeTab = false; // Video-Klicks nur in der YouTube-Kategorie abfangen (im Browser sind YouTube-Links ganz normal)
try { isYouTubeTab = ipcRenderer.sendSync('web:site') === 'youtube'; } catch (err) {}
function intercept(e, background) {
  if (!isYouTubeTab) return;
  const href = videoHref(e);
  if (!href) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  ipcRenderer.send('open-video', href, background);
}
// Linksklick: neuer Tab wird geoeffnet und angezeigt. Strg+Klick, Mittelklick: Tab im Hintergrund (Rechtsklick macht main.js).
window.addEventListener('click', (e) => { if (e.button === 0) intercept(e, e.ctrlKey || e.metaKey); }, true);
window.addEventListener('auxclick', (e) => { if (e.button === 1) intercept(e, true); }, true);
