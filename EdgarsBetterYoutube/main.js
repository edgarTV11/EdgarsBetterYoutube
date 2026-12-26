const { app, BrowserWindow, WebContentsView, ipcMain, dialog, session, shell, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');

const HOME = 'https://www.youtube.com';
const PARTITION = 'persist:youtube'; // dauerhaftes Profil -> Login bleibt gespeichert
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const UI_H = 82; // Hoehe von Tab-Leiste + Adressleiste
const SIDEBAR_W = 56; // Breite der Seitenleiste

const RES_BIN = app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, 'bin');
const BIN = path.join(app.getPath('userData'), 'bin'); // beschreibbare Kopie (fuer yt-dlp -U)
const TMP = path.join(app.getPath('temp'), 'EdgarsBetterYoutube'); // nur fuer Anmelde-Profil
let TABS = path.join(app.isPackaged ? path.dirname(process.execPath) : __dirname, 'Tabs'); // Downloads
function ensureTabsDir() {
  try { fs.mkdirSync(TABS, { recursive: true }); fs.accessSync(TABS, fs.constants.W_OK); }
  catch { TABS = path.join(app.getPath('userData'), 'Tabs'); fs.mkdirSync(TABS, { recursive: true }); }
}
// ---------- Einstellungen: Download-Qualitaet ----------
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const QUALITY = { // yt-dlp-Sortierung pro Stufe (Standard: gut)
  schlecht: { label: 'Schlecht', info: 'bis 360p',  sort: 'res:360,vcodec:h264,acodec:aac' },
  mittel:   { label: 'Mittel',   info: 'bis 720p',  sort: 'res:720,vcodec:h264,acodec:aac' },
  gut:      { label: 'Gut',      info: 'bis 1080p', sort: 'res:1080,vcodec:h264,acodec:aac' },
  beste:    { label: 'Beste',    info: 'hoechste verfuegbare Aufloesung', sort: 'res,vcodec:h264,acodec:aac' },
};
let quality = 'gut';
let shieldOffHosts = []; // Seiten, fuer die der Tracking-Schutz ausgeschaltet wurde
let shieldCount = 0;      // seit dem Start blockierte Anfragen
let quickwatch = false; // QuickWatch: Videos ueber 50 Minuten in Abschnitten laden
function loadSettings() {
  try { const j = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); if (QUALITY[j.quality]) quality = j.quality; quickwatch = !!j.quickwatch; if (Array.isArray(j.shieldOffHosts)) shieldOffHosts = j.shieldOffHosts.filter((x) => typeof x === 'string').slice(0, 500); } catch {}
}
function saveSettings() { try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ quality, quickwatch, shieldOffHosts })); } catch {} }
const qualityArgs = (q) => ['-S', QUALITY[q || quality].sort];

const SESSION_FILE = path.join(app.getPath('userData'), 'session.json');
let quitting = false;

function loadSession() {
  try { const j = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')); if (j && Array.isArray(j.tabs)) return j; } catch {}
  return { tabs: [], active: 0 };
}

// loescht nur Download-Ordner, die zu keinem gespeicherten Tab gehoeren
function cleanOrphans(sv) {
  const keep = new Set(sv.tabs.filter((t) => t && t.kind === 'video' && t.dir).map((t) => path.basename(String(t.dir))));
  try { for (const f of fs.readdirSync(TABS)) if (!keep.has(f)) fs.rmSync(path.join(TABS, f), { recursive: true, force: true }); } catch {}
}

function saveSession() {
  if (quitting) return;
  try {
    const list = [...tabs.values()].map((t) => t.kind === 'video'
      ? { kind: 'video', vid: t.vid, dir: t.dir, name: t.name, priority: !!t.priority }
      : { kind: 'web', site: t.site, url: t.lastUrl && !isLogin(t.lastUrl) ? t.lastUrl : (getSite(t.site) || FALLBACK_YT).main });
    fs.writeFileSync(SESSION_FILE, JSON.stringify({ tabs: list, active: [...tabs.keys()].indexOf(activeId) }));
  } catch {}
}
let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveSession(); }, 800);
}

function restoreSession(sv) {
  const ids = [];
  dlBatch = true; // erst alle Groessen messen, dann das kleinste Video zuerst laden
  for (const t of sv.tabs || []) {
    try {
      if (t.kind === 'video' && /^[\w-]{11}$/.test(t.vid || '')) ids.push(newVideoTab(t.vid, true, t));
      else if (t.kind === 'web' && /^https?:/i.test(t.url || '')) {
        const sid = t.site || 'youtube', st = getSite(sid);
        ids.push(st ? newWebTab(isAllowed(st, t.url) ? t.url : st.main, true, sid) : undefined);
      }
    } catch {}
  }
  dlBatch = false; dlPump();
  const valid = ids.filter(Boolean);
  if (!valid.length) { newWebTab(HOME); return; }
  activate(ids[sv.active] || valid[0]);
}
const YTDLP = path.join(BIN, 'yt-dlp.exe');

app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

let win = null;
const tabs = new Map();
let activeId = null;
let fsTab = null; // Tab im Vollbild
let currentSite = 'youtube'; // aktuell gewaehlte Seite der Seitenleiste
const lastActive = {}; // Seite -> zuletzt aktiver Tab
let nextId = 1;
const recent = new Map(); // Doppelstarts verhindern

// ---------- Seiten (Seitenleiste) und erlaubte URL-Teile ----------
const SITES_DIR = path.join(app.getPath('userData'), 'Seiten'); // dort liegen die Textdateien
const SITES_DEFAULT = path.join(__dirname, 'sites-default');
let sites = [];
const FALLBACK_YT = { id: 'youtube', name: 'YouTube', main: 'https://www.youtube.com', file: path.join(SITES_DIR, 'YouTube.txt'),
  parts: ['youtube.com', 'youtu.be', 'consent.google.com'], partition: PARTITION };
const FALLBACK_BROWSER = { id: 'browser', name: 'Browser', main: 'https://www.google.com', file: path.join(SITES_DIR, 'Browser.txt'),
  parts: ['*'], partition: 'persist:site-browser' }; // normaler Browser: alle Webseiten, ohne Download-Funktion
const getSite = (id) => sites.find((s) => s.id === id);

// <sitesPure>
function normPart(s) {
  return String(s).trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
}
function hostPath(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
    return (x.hostname.replace(/^www\./, '') + x.pathname).toLowerCase().replace(/\/+$/, '');
  } catch { return null; }
}
function isAllowed(site, u) {
  if (u === 'about:blank') return true;
  const hp = hostPath(u);
  if (hp === null) return false; // nur http/https
  return site.parts.includes('*') || site.parts.some((p) => p && hp.includes(p)); // "*" = alle Webseiten erlaubt
}
function shortUrl(u) { return (hostPath(u) || String(u)).slice(0, 70); }
function parseSite(file) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const lines = txt.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) return null;
  let main = lines[0];
  if (!/^https?:\/\//i.test(main)) main = 'https://' + main;
  try { new URL(main); } catch { return null; }
  const name = path.basename(file, path.extname(file));
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'seite';
  const parts = [...new Set([normPart(lines[0]), ...lines.slice(1).map(normPart)].filter(Boolean))];
  return { id, name, main, parts, file, partition: id === 'youtube' ? PARTITION : 'persist:site-' + id };
}
// </sitesPure>

function ensureSites() { // Standard-Dateien nur beim allerersten Start anlegen (spaetere Aenderungen bleiben erhalten)
  try { // alte Standarddatei "Netflix.txt" aus frueheren Versionen entfernen
    const nf = path.join(SITES_DIR, 'Netflix.txt');
    if (fs.existsSync(nf) && fs.readFileSync(nf, 'utf8').includes('Netflix nutzt Kopierschutz')) fs.rmSync(nf, { force: true });
  } catch {}
  if (!fs.existsSync(SITES_DIR)) {
    fs.mkdirSync(SITES_DIR, { recursive: true });
    try { for (const f of fs.readdirSync(SITES_DEFAULT)) fs.copyFileSync(path.join(SITES_DEFAULT, f), path.join(SITES_DIR, f)); } catch {}
  }
  try { // der feste Browser braucht immer eine Datei (wird nur angelegt, wenn sie fehlt)
    const bf = path.join(SITES_DIR, 'Browser.txt');
    if (!fs.existsSync(bf)) fs.copyFileSync(path.join(SITES_DEFAULT, 'Browser.txt'), bf);
  } catch {}
}

function loadSites() {
  const list = [];
  try {
    for (const f of fs.readdirSync(SITES_DIR)) {
      if (!/\.txt$/i.test(f)) continue;
      const s = parseSite(path.join(SITES_DIR, f));
      if (s && !list.some((x) => x.id === s.id)) list.push(s);
    }
  } catch {}
  if (!list.some((s) => s.id === 'youtube')) list.unshift(FALLBACK_YT);
  if (!list.some((s) => s.id === 'browser')) list.push(FALLBACK_BROWSER);
  const rank = (s) => (s.id === 'youtube' ? 0 : s.id === 'browser' ? 1 : 2);
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  sites = list;
  if (!getSite(currentSite)) currentSite = 'youtube';
  if (win && !win.isDestroyed()) for (const t of [...tabs.values()]) if (!getSite(t.site)) closeTab(t.id); // Tabs geloeschter Seiten schliessen
}

function toast(msg, kind = 'block') { if (win && !win.isDestroyed()) win.webContents.send('toast', msg, kind); }

function newTabForSite() {
  const s = getSite(currentSite) || getSite('youtube');
  newWebTab(s.main, false, s.id);
}

function switchSite(id) {
  const s = getSite(id);
  if (!s) return;
  const last = tabs.get(lastActive[id]);
  const mine = [...tabs.values()].filter((t) => t.site === id);
  if (last && last.site === id) activate(last.id);
  else if (mine.length) activate(mine[mine.length - 1].id);
  else newWebTab(s.main, false, id);
}

ipcMain.on('site:switch', (_e, id) => switchSite(String(id)));
ipcMain.on('site:edit-folder', () => shell.openPath(SITES_DIR));
ipcMain.on('site:edit', (_e, id) => { const s = getSite(String(id)); if (s) shell.openPath(s.file); });

// ---------- Hilfsfunktionen ----------
function videoId(u) {
  try {
    const x = new URL(u);
    const h = x.hostname;
    if (h === 'youtu.be') return x.pathname.slice(1, 12) || null;
    if (h === 'youtube.com' || h.endsWith('.youtube.com')) {
      if (x.pathname === '/watch') return x.searchParams.get('v');
      const m = x.pathname.match(/^\/(shorts|live)\/([\w-]{11})/);
      if (m) return m[2];
    }
  } catch {}
  return null;
}

function killTree(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true });
    else proc.kill('SIGKILL');
  } catch {}
}

function rmDir(dir) {
  fs.rm(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 300 }, () => {});
}

function prepareBinaries() {
  fs.mkdirSync(BIN, { recursive: true });
  if (!fs.existsSync(RES_BIN)) return;
  for (const f of fs.readdirSync(RES_BIN)) {
    const src = path.join(RES_BIN, f), dst = path.join(BIN, f);
    const need = !fs.existsSync(dst) || (f !== 'yt-dlp.exe' && fs.statSync(dst).size !== fs.statSync(src).size);
    if (need) fs.copyFileSync(src, dst);
  }
}

function updateYtdlp() {
  execFile(YTDLP, ['-U'], { windowsHide: true, timeout: 120000 }, () => {});
}

// ---------- Tabs ----------
function layout() {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getContentBounds();
  for (const t of tabs.values()) {
    const on = t.id === activeId;
    t.view.setVisible(on);
    if (on) t.view.setBounds(fsTab === t.id ? { x: 0, y: 0, width, height } : { x: SIDEBAR_W, y: UI_H, width: Math.max(0, width - SIDEBAR_W), height: Math.max(0, height - UI_H) });
  }
}

function tabLabel(t) {
  if (t.kind !== 'video') return t.title;
  const star = t.priority ? '\u2605 ' : ''; // Prioritaet
  const name = t.name || 'Video';
  if (t.dl === 'error' || t.state.status === 'error') return star + '\u26A0 ' + name;
  if (t.state.status === 'ready') return star + (t.dl === 'running' || t.dl === 'queued' ? `\u25B6 ${Math.floor(t.state.percent || 0)}% ` : '\u25B6 ') + name; // spielbar, laedt evtl. weiter
  if (t.dl === 'queued') {
    if (dlPaused && (t.state.percent || 0) > 0) return `${star}\u23F8 ${Math.floor(t.state.percent)}% ${name}`;
    return `${star}\u23F3 ${t.size && isFinite(t.size) ? fmtSize(t.size) + ' ' : ''}${name}`;
  }
  return `${star}\u2B07 ${Math.floor(t.state.percent || 0)}% ${name}`;
}

function pushTabs() {
  if (!win || win.isDestroyed()) return;
  const a = tabs.get(activeId);
  let url = '', back = false, fwd = false;
  if (a && a.kind === 'web' && !a.view.webContents.isDestroyed()) {
    const wc = a.view.webContents;
    url = wc.getURL();
    back = wc.navigationHistory.canGoBack();
    fwd = wc.navigationHistory.canGoForward();
  }
  const shieldOff = !!(a && a.kind === 'web' && a.site !== 'youtube' && url && shieldOffFor(url));
  win.webContents.send('tabs', {
    tabs: [...tabs.values()].filter((t) => t.site === currentSite).map((t) => ({ id: t.id, kind: t.kind, title: tabLabel(t), dl: t.kind === 'video' ? t.dl : undefined })),
    active: activeId, url, back, fwd, dlPaused, quality, quickwatch, shieldOff, shieldCount,
    site: currentSite, sites: sites.map((x) => ({ id: x.id, name: x.name })),
  });
  scheduleSave();
}

// Pausiert Video/Audio direkt in der Seite (funktioniert unabhaengig vom Code der Player-Seite)
const PAUSE_JS = "document.querySelectorAll('video,audio').forEach(function(m){try{m.pause()}catch(e){}})";
function pauseTab(t) {
  if (!t || t.view.webContents.isDestroyed()) return;
  if (t.kind === 'video') t.view.webContents.send('pause');
  t.view.webContents.executeJavaScript(PAUSE_JS).catch(() => {});
}
function pauseOthers() { for (const t of tabs.values()) if (t.id !== activeId) pauseTab(t); }

function activate(id) {
  if (!tabs.has(id)) return;
  activeId = id;
  pauseOthers(); // Wiedergabe in ALLEN anderen Tabs sofort pausieren
  const tt = tabs.get(id);
  currentSite = tt.site || 'youtube';
  lastActive[currentSite] = id;
  layout();
  pushTabs();
  tt.view.webContents.focus();
  if (tt.sendAll) tt.sendAll(); else if (tt.send) tt.send();
}

function focusUrl() { if (win && !win.isDestroyed()) { win.webContents.focus(); win.webContents.send('focus-url'); } }
function zoomTab(tab, k) { // Strg + / Strg - / Strg 0
  const wc = tab.view.webContents;
  if (wc.isDestroyed()) return;
  wc.setZoomLevel(k === '0' ? 0 : Math.max(-3, Math.min(5, wc.getZoomLevel() + (k === '-' ? -0.5 : 0.5))));
}

function reloadTab(tab) { // F5 / Strg+R / Neu-laden-Knopf: Web-Tab neu laden, fehlgeschlagenen Download neu starten
  if (!tab) return;
  if (tab.kind === 'video') { if (tab.dl === 'error') dlRetry(tab, false); return; }
  if (!tab.view.webContents.isDestroyed()) tab.view.webContents.reload();
}

function hookKeys(tab) {
  tab.view.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase();
    if (k === 'f5' || (i.control && k === 'r')) { e.preventDefault(); reloadTab(tab); return; }
    if (!i.control) return;
    if (k === 'w') { e.preventDefault(); closeTab(tab.id); }
    else if (k === 't') { e.preventDefault(); newTabForSite(); }
    else if (k === 'l') { e.preventDefault(); focusUrl(); }
    else if (tab.kind === 'web' && (k === '+' || k === '=' || k === '-' || k === '0')) { e.preventDefault(); zoomTab(tab, k); }
  });
}

function hookFullscreen(tab) {
  const wc = tab.view.webContents;
  wc.on('enter-html-full-screen', () => { fsTab = tab.id; win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { fsTab = null; win.setFullScreen(false); layout(); });
}
ipcMain.on('open-video', (e, href, background) => {
  const t = [...tabs.values()].find((x) => x.view.webContents === e.sender);
  if (!t || t.site !== 'youtube') return; // Video-Tabs gibt es nur auf der YouTube-Seite
  const v = videoId(String(href)); if (v) newVideoTab(v, !!background);
});
ipcMain.on('player:want-info', (e, on) => {
  const t = [...tabs.values()].find((x) => x.kind === 'video' && x.view.webContents === e.sender);
  if (t && on) startMeta(t);
});

function route(url, siteId = 'youtube') {
  if (!/^https?:/i.test(url)) return;
  if (siteId === 'youtube') {
    if (isLogin(url)) { startLogin(); return; }
    const v = videoId(url);
    if (v) { newVideoTab(v); return; }
  }
  const st = getSite(siteId);
  if (st && !isAllowed(st, url)) { toast('Blockiert: ' + shortUrl(url)); return; }
  newWebTab(url, false, siteId);
}

// <privacy>
// Tracking-Schutz fuer normale Webseiten (Browser und eigene Kategorien, NICHT fuer YouTube): sperrt bekannte Tracker und Werbenetzwerke.
// Absichtlich vorsichtig: keine CDNs, keine Captcha-/Login-/Karten-/Schriftdienste, kein kompletter Google Tag Manager, keine Drittanbieter-Cookies.
const TRACK_DOMAINS = new Set(`
google-analytics.com analytics.google.com doubleclick.net googlesyndication.com googleadservices.com googletagservices.com 2mdn.net app-measurement.com
pixel.facebook.com analytics.facebook.com
analytics.twitter.com static.ads-twitter.com ads-twitter.com ads-api.twitter.com
px.ads.linkedin.com dc.ads.linkedin.com snap.licdn.com
bat.bing.com bat.bing.net clarity.ms
analytics.tiktok.com analytics-sg.tiktok.com
tr.snapchat.com sc-static.net
ct.pinterest.com analytics.pinterest.com trk.pinterest.com
alb.reddit.com events.redditmedia.com pixel-config.reddit.com
mc.yandex.ru mc.yandex.com
hotjar.com hotjar.io mouseflow.com fullstory.com logrocket.com lr-ingest.io crazyegg.com luckyorange.com luckyorange.net heapanalytics.com
api.mixpanel.com cdn.mxpnl.com api.amplitude.com api2.amplitude.com cdn.amplitude.com cdn.segment.com api.segment.io logx.optimizely.com
quantserve.com quantcount.com scorecardresearch.com chartbeat.com chartbeat.net pixel.parsely.com statcounter.com
omtrdc.net demdex.net 2o7.net everesttech.net krxd.net bluekai.com agkn.com rlcdn.com tapad.com liadm.com id5-sync.com ml314.com mathtag.com
adsrvr.org 3lift.com sharethrough.com lijit.com yieldmo.com gumgum.com teads.tv moatads.com adsafeprotected.com doubleverify.com serving-sys.com
adform.net smartadserver.com bidswitch.net casalemedia.com openx.net pubmatic.com rubiconproject.com adnxs.com criteo.com criteo.net taboola.com
outbrain.com amazon-adsystem.com media.net advertising.com contextweb.com indexww.com sovrn.com 33across.com conversantmedia.com crwdcntrl.net exelator.com eyeota.net
hs-analytics.net hsadspixel.net hs-banner.com hs-scripts.com munchkin.marketo.net pi.pardot.com fpjs.io
`.trim().split(/\s+/));
// Eigene Tracking-Adressen auf sonst normalen Seiten (gegen "Host + Pfad ohne www und ohne Query" geprueft)
const TRACK_PATHS = [
  /^facebook\.com\/tr$/, /^connect\.facebook\.net\/[^/]+\/fbevents\.js$/, /^connect\.facebook\.net\/signals\//,
  /^google\.[a-z.]+\/(pagead|ads)\//, /^google\.[a-z.]+\/gen_204$/, /^play\.google\.com\/log$/,
  /^googletagmanager\.com\/gtag\/js$/, /^t\.co\/i\/adsct$/,
];
const TRACK_PARAMS = new Set('fbclid gclid gclsrc dclid gbraid wbraid msclkid twclid ttclid li_fat_id igshid mc_eid mc_cid yclid _ga _gl _hsenc _hsmi mkt_tok vero_id'.split(' '));

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } }
function trackerDomain(host) { // passender Eintrag der Liste ("" = kein Tracker)
  const parts = host.split('.');
  for (let i = 0; i < parts.length - 1; i++) if (TRACK_DOMAINS.has(parts.slice(i).join('.'))) return parts.slice(i).join('.');
  return /^adservice\.google\./.test(host) ? 'adservice.google' : '';
}
function shieldOffFor(pageUrl) { // fuer diese Seite wurde der Schutz ausgeschaltet
  const h = hostOf(pageUrl);
  return !!h && shieldOffHosts.some((e) => h === e || h.endsWith('.' + e));
}
function shouldBlock(url, type, pageUrl) { // soll diese Anfrage blockiert werden?
  if (type === 'mainFrame') return false;                  // Seiten selbst werden nie gesperrt
  if (type === 'ping' || type === 'cspReport') return true; // Klick-Pings (<a ping>, sendBeacon) und CSP-Meldungen sind reine Telemetrie
  let x; try { x = new URL(url); } catch { return false; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return false;
  const host = x.hostname.replace(/^www\./, '').toLowerCase();
  const hp = host + x.pathname.toLowerCase().replace(/\/+$/, '');
  if (TRACK_PATHS.some((re) => re.test(hp))) return true;
  const d = trackerDomain(host);
  if (!d) return false;
  const ph = hostOf(pageUrl);
  if (ph && (ph === d || ph.endsWith('.' + d))) return false; // die Seite gehoert selbst dazu (z. B. analytics.google.com)
  return true;
}
// Tracking-Parameter aus Adressen entfernen und Weiterleitungs-Wrapper oeffnen. null = nichts zu tun.
function cleanUrl(u) {
  let x; try { x = new URL(u); } catch { return null; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
  const h = x.hostname.replace(/^www\./, '').toLowerCase();
  let wrapped = null;
  if (/^google\.[a-z.]+$/.test(h) && x.pathname === '/url') wrapped = x.searchParams.get('q') || x.searchParams.get('url');
  else if ((h === 'l.facebook.com' && x.pathname === '/l.php') || (h === 'l.instagram.com' && x.pathname === '/')) wrapped = x.searchParams.get('u');
  if (wrapped && /^https?:\/\//i.test(wrapped)) return wrapped;
  if (!x.search) return null;
  const parts = x.search.slice(1).split('&').filter(Boolean);
  const keep = parts.filter((p) => { const k = p.split('=')[0].toLowerCase(); return !(TRACK_PARAMS.has(k) || /^(utm_|hsa_)/.test(k)); });
  if (keep.length === parts.length) return null;
  x.search = keep.length ? '?' + keep.join('&') : '';
  return x.toString();
}
// </privacy>

// <perm>
const PERM_FILE = path.join(app.getPath('userData'), 'permissions.json'); // gemerkte Antworten: { "host|recht": true/false }
let permStore = null;
const permPending = new Map();
function permLoad() {
  if (!permStore) { try { permStore = JSON.parse(fs.readFileSync(PERM_FILE, 'utf8')); } catch { permStore = {}; } }
  return permStore;
}
function permSave() { try { fs.writeFileSync(PERM_FILE, JSON.stringify(permStore, null, 2)); } catch {} }
// Fragt hoechstens einmal pro Seite und Recht, die Antwort wird gespeichert. Gleichzeitige Anfragen teilen sich EINE Rueckfrage.
function permDecide(key, askUser) {
  const st = permLoad();
  if (key in st) return Promise.resolve(!!st[key]);
  if (permPending.has(key)) return permPending.get(key);
  const p = Promise.resolve().then(askUser).then((ok) => { st[key] = !!ok; permSave(); return !!ok; }).finally(() => permPending.delete(key));
  permPending.set(key, p);
  return p;
}
// </perm>

function ensurePermissions(part) { // normale Webseiten: Kamera/Mikrofon/Standort/Benachrichtigungen nur nach (einmaliger) Rueckfrage
  if (part === PARTITION || permPartitions.has(part)) return;
  permPartitions.add(part);
  const auto = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write']);
  const ask = { media: 'Kamera oder Mikrofon', geolocation: 'Ihren Standort', notifications: 'Benachrichtigungen' };
  session.fromPartition(part).setPermissionRequestHandler(async (wc, permission, cb, details) => {
    try {
      if (auto.has(permission)) return cb(true);
      if (!ask[permission] || !win || win.isDestroyed()) return cb(false);
      let host = '';
      try { host = new URL((details && details.requestingUrl) || wc.getURL()).hostname.replace(/^www\./, ''); } catch {}
      if (!host) return cb(false);
      cb(await permDecide(host + '|' + permission, async () => {
        const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Erlauben', 'Ablehnen'], defaultId: 1, cancelId: 1,
          message: `${host} moechte ${ask[permission]} verwenden.`, detail: 'Deine Antwort wird gespeichert, die Seite fragt nicht noch einmal.' });
        return r.response === 0;
      }));
    } catch { cb(false); }
  });
}
const permPartitions = new Set();

function newWebTab(url, background = false, siteId = 'youtube') {
  const id = nextId++;
  const site0 = getSite(siteId);
  ensurePermissions(site0 ? site0.partition : PARTITION);
  ensureProtection(site0 ? site0.partition : PARTITION);
  const view = new WebContentsView({ webPreferences: { partition: site0 ? site0.partition : PARTITION, preload: path.join(__dirname, 'web-preload.js') } });
  const wc = view.webContents;
  wc.setUserAgent(UA);
  const tab = { id, kind: 'web', site: siteId, view, title: 'Neuer Tab', lastUrl: url };
  tabs.set(id, tab);
  win.contentView.addChildView(view);
  hookKeys(tab);
  hookFullscreen(tab);

  wc.setWindowOpenHandler((d) => {
    // Browser: echte Popup-Fenster (z. B. "Mit Google anmelden") erlauben, sonst wuerde die Anmeldung nicht zurueckmelden
    if (siteId === 'browser' && d.disposition === 'new-window' && (/^https?:/i.test(d.url) || d.url === 'about:blank'))
      return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true } };
    route(d.url, siteId);
    return { action: 'deny' };
  });
  // Rechtsklick auf ein Video: Tab im Hintergrund starten, aktuelle Seite bleibt
  wc.on('context-menu', (_e, params) => { const v = siteId === 'youtube' ? videoId(params.linkURL || '') : null; if (v) newVideoTab(v, true); });

  // Nur erlaubte Adressen duerfen geoeffnet werden (Weiterleitungen/Werbung werden blockiert)
  const block = (e, u) => {
    if (siteId === 'youtube') {
      const v = videoId(u);
      if (v) { e.preventDefault(); newVideoTab(v); return; }
      if (isLogin(u)) { e.preventDefault(); startLogin(); return; }
    }
    const st = getSite(siteId);
    if (st && !isAllowed(st, u)) { e.preventDefault(); toast('Blockiert: ' + shortUrl(u)); }
  };
  wc.on('will-navigate', block);
  wc.on('will-redirect', block);

  // YouTube ist eine Single-Page-App: Klick auf Video = In-Page-Navigation
  wc.on('did-navigate-in-page', (_e, u, isMain) => {
    if (isMain) {
      const v = siteId === 'youtube' ? videoId(u) : null;
      if (v) { newVideoTab(v); wc.loadURL(tab.lastUrl || HOME); return; } // Notfall: sauber neu laden
      tab.lastUrl = u;
    }
    pushTabs();
  });
  wc.on('did-navigate', (_e, u) => { if (siteId !== 'youtube' || !videoId(u)) tab.lastUrl = u; pushTabs(); });
  wc.on('page-title-updated', (_e, t) => { tab.title = t; pushTabs(); });

  wc.loadURL(url);
  if (background) layout(); else activate(id);
  return id;
}

// ---------- Download-Warteschlange: das kleinste Video wird zuerst geladen (nur YouTube) ----------
// <quick>
const QW_MAX = 3000;       // laengster Abschnitt: 50 Minuten (in Sekunden)
const QW_MIN_FIRST = 120;  // erster Abschnitt mindestens 2 Minuten (der naechste yt-dlp-Start braucht ein paar Sekunden)
const DEFAULT_SPEED = 4 * 1048576; // angenommene Geschwindigkeit, solange noch keine gemessen wurde (Byte/s)
let dlSpeed = 0;           // gemessene Download-Geschwindigkeit, gleitender Mittelwert (Byte/s)
const RETRY_MS = 5 * 60 * 1000; // automatischer neuer Versuch nach fehlgeschlagenem Download
const TRANSIENT = /HTTP Error 5\d\d|HTTP Error 429|Giving up after|timed out|timeout|Connection (reset|refused|aborted)|Remote end closed|Temporary failure|Network is unreachable|IncompleteRead/i;

function noteSpeed(line) { // Geschwindigkeit aus der yt-dlp-Fortschrittszeile merken
  const m = line.match(/at\s+~?\s*([\d.]+)\s*([KMG]?)i?B\/s/i);
  if (!m) return;
  const b = parseFloat(m[1]) * ({ '': 1, K: 1024, M: 1048576, G: 1073741824 }[m[2].toUpperCase()] || 1);
  if (b > 0) dlSpeed = dlSpeed ? 0.7 * dlSpeed + 0.3 * b : b;
}

// QuickWatch: null = ganz normal in einem Stueck laden. Sonst die Abschnitte [{start, end}] in Sekunden (end null = bis zum Ende).
// Der erste Abschnitt ist so lang wie die geschaetzte Download-Zeit des ganzen Videos (hoechstens 50 Minuten), danach folgen
// Abschnitte von je 50 Minuten. So ist der naechste Abschnitt fertig, bevor der vorige ausgespielt ist.
function planSections(durationSec, sizeBytes, speedBps) {
  if (!(durationSec > QW_MAX) || !(sizeBytes > 0) || !isFinite(sizeBytes) || !(speedBps > 0)) return null; // nur Videos ueber 50 Minuten
  const est = sizeBytes / speedBps;                    // geschaetzte Download-Zeit in Sekunden
  if (est <= 60) return null;                          // unter einer Minute lohnt es sich nicht
  const list = [];
  let start = 0, len = Math.min(QW_MAX, Math.max(QW_MIN_FIRST, Math.round(est)));
  for (;;) {
    const end = start + len;
    if (end >= durationSec - 60) { list.push({ start, end: null }); break; } // Rest unter einer Minute: gleich mit anhaengen
    list.push({ start, end });
    start = end; len = QW_MAX;
  }
  return list;
}

function sectionArgs({ q, s, base, dir, bin, cookies, vid, first }) { // yt-dlp-Aufruf fuer einen Abschnitt
  return [
    '--no-playlist', '--no-mtime', '--no-warnings', '--quiet', '--progress', '--newline', '--encoding', 'utf-8',
    '--retry-sleep', 'http:exp=1:20',
    ...(first ? ['--write-info-json', '--print', 'TITLE:%(title)s', '--no-simulate'] : []),
    ...qualityArgs(q), '-f', 'bv*+ba/b', '--merge-output-format', 'mp4', '--ffmpeg-location', bin,
    '--download-sections', `*${s.start}-${s.end == null ? 'inf' : s.end}`,
    ...(cookies || []),
    '-o', path.join(dir, base + '.%(ext)s'),
    'https://www.youtube.com/watch?v=' + vid,
  ];
}
// </quick>

// <dlQueue>
const MAX_PARALLEL = 1;        // so viele Downloads laufen gleichzeitig, alle anderen warten (rot)
const dlQueue = [];            // wartende Video-Tabs
const dlRunning = new Set();   // Video-Tabs, die gerade laden (gelb)
let dlBatch = false;           // beim Wiederherstellen: erst alle Groessen messen, dann entscheiden
let dlPaused = false;          // Pause-Knopf: alle Downloads angehalten

const fmtSize = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB');

function dlStatus(tab, text) { // Text setzen, ohne schon spielbare Abschnitte zu verlieren
  if (tab.state && tab.state.segments) tab.state = { ...tab.state, text };
  else tab.state = { status: 'loading', percent: (tab.state && tab.state.percent) || 0, text };
  if (tab.send) tab.send();
}

function dlQueuedText(tab) {
  if (dlPaused) return 'Downloads pausiert - zum Fortsetzen den Pause-Knopf erneut druecken';
  if (tab.priority) return 'Prioritaet - wird als Naechstes geladen';
  if (tab.size === undefined) return quickwatch ? 'Dauer und Groesse werden ermittelt ...' : 'In der Warteschlange ...';
  if (tab.size === Infinity) return 'In der Warteschlange ...';
  return `In der Warteschlange (${fmtSize(tab.size)}) - das kleinste Video wird zuerst geladen`;
}

function dlEnqueue(tab) {
  tab.dl = 'queued';
  const needMeasure = quickwatch && tab.plan === undefined && tab.duration === undefined; // QuickWatch braucht Dauer und Groesse
  // Laeuft gerade nichts und wartet nichts: sofort starten, es gibt nichts zu vergleichen
  if (!dlBatch && !dlPaused && !needMeasure && dlRunning.size < MAX_PARALLEL && dlQueue.length === 0) { dlStart(tab); return; }
  dlQueue.push(tab);
  dlStatus(tab, dlQueuedText(tab));
  dlMeasure(tab);
  dlPump();
  pushTabs();
}

function dlStart(tab) {
  tab.dl = 'running';
  tab.pausing = false;
  tab.resumeFirst = false;
  dlRunning.add(tab);
  dlStatus(tab, 'Lade herunter ...');
  tab.begin();
  pushTabs();
}

function dlNext() { // wer ist als Naechstes dran? (null = noch nicht entscheidbar)
  if (!dlQueue.length) return null;
  const pri = dlQueue.filter((t) => t.priority).sort((a, b) => (a.prioAt || 0) - (b.prioAt || 0));
  if (pri.length) return pri[0]; // Prioritaet zuerst, ohne auf Messungen zu warten
  if (dlQueue.some((t) => t.size === undefined && !t.resumeFirst)) return null; // erst alle Groessen abwarten
  const rank = (t) => (t.resumeFirst ? 0 : 1);                  // angehaltene Downloads machen zuerst weiter
  const sz = (t) => (t.size === undefined ? Infinity : t.size); // unbekannte Groesse ganz hinten
  return [...dlQueue].sort((a, b) => rank(a) - rank(b) || (sz(a) === sz(b) ? 0 : sz(a) < sz(b) ? -1 : 1) || a.id - b.id)[0];
}

function dlPump() { // naechsten Download starten
  if (dlBatch || dlPaused) return;
  while (dlRunning.size < MAX_PARALLEL) {
    const t = dlNext();
    if (!t) return;
    dlQueue.splice(dlQueue.indexOf(t), 1);
    dlStart(t);
  }
}

function dlDone(tab) { dlRunning.delete(tab); dlPump(); } // fertig oder fehlgeschlagen: der naechste ist dran

function dlRemove(tab) { // Tab wurde geschlossen
  clearTimeout(tab.retryTimer);
  const i = dlQueue.indexOf(tab);
  if (i >= 0) dlQueue.splice(i, 1);
  dlRunning.delete(tab);
  killTree(tab.sizeProc);
  dlPump();
}

function dlSuspend(t, text) { // laufenden Download anhalten (Teildatei bleibt), er kommt spaeter wieder dran
  t.pausing = true; t.resumeFirst = true; t.dl = 'queued';
  dlRunning.delete(t); dlQueue.push(t);
  killTree(t.proc);
  if (text) dlStatus(t, text);
}

function dlSetQuality(q) { // laufende und angehaltene Downloads behalten ihre Qualitaet, wartende werden neu gemessen
  quality = q;
  for (const t of dlQueue) {
    if (t.q) continue;
    t.size = undefined;
    dlStatus(t, dlQueuedText(t));
    if (!t.measuring) dlMeasure(t);
  }
  pushTabs();
}

function dlSetQuickwatch(on) { // wartende Tabs ohne Dauer werden neu gemessen
  quickwatch = on;
  if (on) for (const t of dlQueue) {
    if (t.q || t.plan !== undefined || t.duration !== undefined) continue;
    t.size = undefined;
    dlStatus(t, dlQueuedText(t));
    if (!t.measuring) dlMeasure(t);
  }
  pushTabs();
}

function dlSetPriority(tab, on) { // Rechtsklick auf den Tab: dieser Tab wird als Erstes heruntergeladen
  tab.priority = on;
  tab.prioAt = on ? Date.now() : 0;
  if (on && tab.dl === 'error') { dlRetry(tab, false); return; }
  if (on && tab.dl === 'queued' && !dlPaused && dlRunning.size >= MAX_PARALLEL) {
    const victim = [...dlRunning].find((t) => !t.priority); // ein normaler Download macht Platz und geht danach weiter
    if (victim) dlSuspend(victim, 'Angehalten, damit ein Prioritaets-Tab zuerst laedt');
  }
  dlPump();
  pushTabs();
}

function dlScheduleRetry(tab, errText) { // voruebergehende Fehler (503, Zeitueberschreitung ...): nach 5 Minuten automatisch neu versuchen
  clearTimeout(tab.retryTimer);
  if (tab.closed || !TRANSIENT.test(errText || '') || (tab.autoRetries || 0) >= 12) return;
  tab.retryTimer = setTimeout(() => dlRetry(tab, true), RETRY_MS);
}

function dlRetry(tab, auto) { // Neu-laden (F5) oder automatischer Versuch
  if (tab.closed || tab.dl !== 'error') return;
  clearTimeout(tab.retryTimer);
  tab.autoRetries = auto ? (tab.autoRetries || 0) + 1 : 0;
  dlStatus(tab, auto ? 'Automatischer neuer Versuch ...' : 'Neuer Versuch ...');
  dlEnqueue(tab);
}

function dlSetPaused(on) { // Pause-Knopf: alle Downloads anhalten bzw. fortsetzen
  dlPaused = on;
  if (on) for (const t of [...dlRunning]) dlSuspend(t);
  for (const t of dlQueue) dlStatus(t, dlQueuedText(t));
  if (!on) setTimeout(dlPump, 1500); // kurz warten, bis die angehaltenen yt-dlp-Prozesse wirklich beendet sind
  pushTabs();
}
// </dlQueue>

// Groesse ermitteln (mit denselben Format-Einstellungen wie der echte Download), hoechstens 3 gleichzeitig
const sizeWait = [];
let sizeBusy = 0;
function dlMeasure(tab) { if (tab.measuring || sizeWait.includes(tab)) return; sizeWait.push(tab); nextMeasure(); }
function nextMeasure() {
  while (sizeBusy < 3 && sizeWait.length) {
    const t = sizeWait.shift();
    if (t.closed || t.size !== undefined) continue;
    sizeBusy++;
    runMeasure(t, () => { sizeBusy--; nextMeasure(); });
  }
}
function runMeasure(tab, release) {
  const q0 = quality;
  tab.measuring = true;
  const ck = tab.usedCookies ? cookieArgs() : { args: [], cleanup() {} };
  const args = ['--no-playlist', '--no-warnings', '--encoding', 'utf-8',
    ...qualityArgs(), '-f', 'bv*+ba/b',
    '--print', 'TITLE:%(title)s', '--print', 'DUR:%(duration|0)s',
    '--print', 'SZ:%(requested_formats.0.filesize,requested_formats.0.filesize_approx|0)s,%(requested_formats.1.filesize,requested_formats.1.filesize_approx|0)s,%(filesize,filesize_approx|0)s',
    ...ck.args, 'https://www.youtube.com/watch?v=' + tab.vid];
  let out = '', ended = false;
  const p = spawn(YTDLP, args, { windowsHide: true, env: ytEnv() });
  tab.sizeProc = p;
  const finish = (size) => {
    if (ended) return;
    ended = true;
    clearTimeout(timer); ck.cleanup(); tab.measuring = false; release();
    if (tab.closed || tab.size !== undefined) return;
    if (q0 !== quality && !tab.q) { dlMeasure(tab); return; } // Qualitaet wurde inzwischen geaendert: neu messen
    tab.size = size;
    if (tab.dl === 'queued') dlStatus(tab, dlQueuedText(tab));
    dlPump();
    pushTabs();
  };
  const timer = setTimeout(() => { killTree(p); finish(Infinity); }, 60000); // Messung haengt: Groesse unbekannt
  p.stdout.on('data', (d) => { out += d.toString('utf8'); });
  p.on('error', () => finish(Infinity));
  p.on('close', () => {
    const t = out.match(/^TITLE:(.*)$/m);
    if (t && t[1] && !tab.name && !tab.closed) { tab.name = t[1].trim(); tab.meta.title = tab.name; sendInfo(tab); }
    const m = out.match(/SZ:([\d.]+),([\d.]+),([\d.]+)/);
    let size = Infinity;
    if (m) { const sum = +m[1] + +m[2]; size = sum > 0 ? sum : (+m[3] > 0 ? +m[3] : Infinity); }
    const d = out.match(/DUR:([\d.]+)/);
    if (d && !tab.closed) tab.duration = parseFloat(d[1]);
    finish(size);
  });
}

function newVideoTab(vid, background = false, resume = null) {
  const now = Date.now();
  if (!resume) {
    if (recent.get(vid) && now - recent.get(vid) < 3000) return;
    recent.set(vid, now);
  }

  const id = nextId++;
  const view = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'player-preload.js'), contextIsolation: true, backgroundThrottling: false },
  });
  const wc = view.webContents;
  const reuse = resume && resume.dir && path.resolve(path.dirname(String(resume.dir))) === path.resolve(TABS) && fs.existsSync(resume.dir);
  const dir = reuse ? String(resume.dir) : path.join(TABS, `${id}-${vid}-${now}`);
  fs.mkdirSync(dir, { recursive: true });
  const tab = { id, kind: 'video', site: 'youtube', view, vid, name: resume && resume.name,
                priority: !!(resume && resume.priority), prioAt: resume && resume.priority ? Date.now() : 0,
                meta: { title: (resume && resume.name) || '', description: '', uploader: '', views: null, likes: null, date: '',
                        comments: null, commentsStatus: 'idle', recs: null, recsStatus: 'idle' }, title: 'Lade Video ...', dir, proc: null, closed: false,
                state: { status: 'loading', percent: 0, text: 'Starte Download ...' } };
  tabs.set(id, tab);
  win.contentView.addChildView(view);
  hookKeys(tab);
  hookFullscreen(tab);

  const send = () => { if (!tab.closed && !wc.isDestroyed()) wc.send('state', tab.state); };
  tab.send = send;
  tab.sendAll = () => { send(); sendInfo(tab); };
  wc.on('did-finish-load', () => { send(); sendInfo(tab); });
  wc.loadFile(path.join(__dirname, 'player', 'index.html'));
  if (background) { // aktueller Tab bleibt offen und aktiv
    layout(); pushTabs();
    const cur = tabs.get(activeId); if (cur && !cur.view.webContents.isDestroyed()) cur.view.webContents.focus();
  } else activate(id);

  // ---- Abschnitte (QuickWatch): jeder Abschnitt ist eine eigene Datei, fertige Abschnitte sind sofort spielbar ----
  const secUrl = (x) => pathToFileURL(path.join(dir, x.file)).href;
  const saveSecs = () => {
    try { fs.writeFileSync(path.join(dir, '.sections.json'), JSON.stringify({ total: tab.duration, secs: tab.secs.map(({ start, end, file }) => ({ start, end, file })) })); } catch {}
  };
  const publishSections = () => { // spielbare Abschnitte an den Player schicken
    const ready = tab.secs.filter((x) => x.file);
    if (!ready.length) return;
    const total = tab.duration || 0;
    tab.state = { status: 'ready', file: secUrl(ready[0]), total, partial: ready.length < tab.secs.length,
      segments: ready.map((x) => ({ url: secUrl(x), start: x.start, end: x.end == null ? total : x.end })),
      percent: Math.round((100 * ready.length) / tab.secs.length) };
    send(); pushTabs();
  };
  const finishSections = () => {
    try { fs.writeFileSync(path.join(dir, '.done'), JSON.stringify({ total: tab.duration, secs: tab.secs.map(({ start, end, file }) => ({ start, end, file })) })); } catch {}
    publishSections(); readInfo(tab);
    tab.dl = 'done'; pushTabs(); dlDone(tab);
  };
  const failDownload = (errTail) => { // Fehler anzeigen und bei vorubergehenden Fehlern nach 5 Minuten automatisch neu versuchen
    const botCheck = /sign in to confirm|not a bot/i.test(errTail);
    let msg = 'Download fehlgeschlagen. ' + errTail.trim().split('\n').pop();
    if (botCheck) msg += ' | Tipp: Klicke oben auf das Schloss-Symbol und melde dich bei Google an.';
    msg += TRANSIENT.test(errTail) ? ' | Neuer Versuch in 5 Minuten automatisch - oder Tab neu laden (F5)' : ' | Zum erneuten Versuch den Tab neu laden (F5)';
    if (tab.state && tab.state.segments) tab.state = { ...tab.state, text: msg }; else tab.state = { status: 'error', text: msg };
    tab.dl = 'error';
    send(); pushTabs(); dlDone(tab); dlScheduleRetry(tab, errTail);
  };

  // Wiederhergestellter Tab: fertig heruntergeladen -> direkt anzeigen, sonst den Download fortsetzen
  try {
    const mark = path.join(dir, '.done');
    if (fs.existsSync(mark)) {
      const raw = fs.readFileSync(mark, 'utf8').trim();
      if (raw.startsWith('{')) { // in Abschnitten geladen
        const j = JSON.parse(raw);
        if (j.secs && j.secs.length && j.secs.every((x) => x.file && fs.existsSync(path.join(dir, x.file)))) {
          tab.duration = j.total;
          tab.secs = j.secs.map((x, i) => ({ start: x.start, end: x.end, i, file: x.file }));
          tab.dl = 'done'; publishSections(); readInfo(tab); pushTabs();
          return id;
        }
      } else if (raw && fs.existsSync(path.join(dir, raw))) {
        tab.state = { status: 'ready', file: pathToFileURL(path.join(dir, raw)).href };
        tab.dl = 'done'; readInfo(tab); pushTabs();
        return id;
      }
    }
    const sp = path.join(dir, '.sections.json'); // unterbrochener Download in Abschnitten: fertige Abschnitte behalten
    if (fs.existsSync(sp)) {
      const j = JSON.parse(fs.readFileSync(sp, 'utf8'));
      if (j.secs && j.secs.length) {
        tab.duration = j.total;
        tab.plan = j.secs.map((x) => ({ start: x.start, end: x.end }));
        tab.secs = j.secs.map((x, i) => ({ start: x.start, end: x.end, i, file: x.file && fs.existsSync(path.join(dir, x.file)) ? x.file : null }));
        publishSections();
      }
    }
  } catch {}

  // Download in einem Stueck (Normalfall)
  const startDownload = (useCookies) => {
    // Erst ohne Cookies. Verlangt YouTube eine Anmeldung ("not a bot"), wird automatisch mit deinem Login wiederholt.
    const ck = useCookies ? cookieArgs() : { args: [], cleanup() {} };
    if (useCookies) tab.usedCookies = true;
    const q = tab.q || (tab.q = quality); // Qualitaet gilt ab dem Start fuer diesen Download
    const args = [
      '--no-playlist', '--write-info-json', '--no-mtime', '--no-warnings', '--newline', '--progress',
      '--encoding', 'utf-8', '--retry-sleep', 'http:exp=1:20', '--print', 'TITLE:%(title)s', '--no-simulate',
      ...qualityArgs(q), '-f', 'bv*+ba/b',
      '--merge-output-format', 'mp4', '--ffmpeg-location', BIN,
      ...ck.args,
      '-o', path.join(dir, '%(id)s.%(ext)s'),
      'https://www.youtube.com/watch?v=' + vid,
    ];
    const p = spawn(YTDLP, args, { windowsHide: true, env: ytEnv() });
    tab.proc = p;

    let buf = '', errTail = '';
    const handle = (line) => {
      if (tab.closed || !line || tab.pausing || tab.proc !== p) return;
      if (line.startsWith('TITLE:')) { tab.name = line.slice(6); tab.meta.title = tab.name; sendInfo(tab); readInfo(tab); pushTabs(); return; }
      noteSpeed(line);
      const m = line.match(/\[download\]\s+([\d.]+)%/);
      if (m) { tab.state = { status: 'loading', percent: parseFloat(m[1]), text: `Lade herunter ... ${m[1]}%` }; send(); const ip = Math.floor(parseFloat(m[1])); if (ip !== tab.lastPct) { tab.lastPct = ip; pushTabs(); readInfo(tab); } return; }
      if (/^\[(Merger|VideoRemuxer|ExtractAudio|Fixup)/.test(line)) {
        tab.state = { status: 'loading', percent: 100, text: 'Verarbeite Video ...' }; send(); pushTabs();
      }
    };
    p.stdout.on('data', (d) => { buf += d.toString('utf8'); const L = buf.split(/\r?\n|\r/); buf = L.pop(); L.forEach(handle); });
    p.stderr.on('data', (d) => { errTail = (errTail + d.toString('utf8')).slice(-2000); });
    p.on('error', (err) => { ck.cleanup(); failDownload('yt-dlp konnte nicht gestartet werden: ' + err.message); });
    p.on('close', (code) => {
      ck.cleanup();
      if (tab.closed) return;
      if (tab.pausing || tab.proc !== p) return; // von der Pause angehalten (oder schon neu gestartet)
      const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => /\.(mp4|mkv|webm)$/i.test(n)) : null;
      const botCheck = /sign in to confirm|not a bot/i.test(errTail);
      if (code === 0 && f) {
        try { fs.writeFileSync(path.join(dir, '.done'), f); } catch {}
        tab.state = { status: 'ready', file: pathToFileURL(path.join(dir, f)).href };
        readInfo(tab); send();
        tab.dl = 'done'; pushTabs(); dlDone(tab);
      } else if (!useCookies && botCheck && fs.existsSync(COOKIE_FILE)) {
        dlStatus(tab, 'YouTube verlangt eine Anmeldung - neuer Versuch mit deinem Login ...');
        pushTabs();
        startDownload(true);
      } else {
        readInfo(tab);
        failDownload(errTail);
      }
    });
  };

  // Download in Abschnitten (QuickWatch): Abschnitt fuer Abschnitt, ohne Pause dazwischen
  const runSection = (i, useCookies) => {
    const sec = tab.secs[i];
    const ck = useCookies ? cookieArgs() : { args: [], cleanup() {} };
    if (useCookies) tab.usedCookies = true;
    const q = tab.q || (tab.q = quality);
    const base = `${vid}.s${String(i).padStart(2, '0')}`;
    const p = spawn(YTDLP, sectionArgs({ q, s: sec, base, dir, bin: BIN, cookies: ck.args, vid, first: i === 0 }), { windowsHide: true, env: ytEnv() });
    tab.proc = p;

    let buf = '', errTail = '';
    const handle = (line) => {
      if (tab.closed || !line || tab.pausing || tab.proc !== p) return;
      if (line.startsWith('TITLE:')) { tab.name = line.slice(6); tab.meta.title = tab.name; sendInfo(tab); readInfo(tab); pushTabs(); return; }
      noteSpeed(line);
      const m = line.match(/\[download\]\s+([\d.]+)%/);
      if (m) {
        const done = tab.secs.filter((x) => x.file).length;
        const pct = Math.min(99, Math.round((100 * (done + Math.min(1, parseFloat(m[1]) / 100))) / tab.secs.length));
        if (tab.state.segments) tab.state = { ...tab.state, percent: pct };
        else tab.state = { status: 'loading', percent: pct, text: `Abschnitt ${i + 1} von ${tab.secs.length} wird geladen ... ${m[1]}%` };
        send();
        if (pct !== tab.lastPct) { tab.lastPct = pct; pushTabs(); readInfo(tab); }
      }
    };
    p.stdout.on('data', (d) => { buf += d.toString('utf8'); const L = buf.split(/\r?\n|\r/); buf = L.pop(); L.forEach(handle); });
    p.stderr.on('data', (d) => { errTail = (errTail + d.toString('utf8')).slice(-2000); });
    p.on('error', (err) => { ck.cleanup(); failDownload('yt-dlp konnte nicht gestartet werden: ' + err.message); });
    p.on('close', (code) => {
      ck.cleanup();
      if (tab.closed) return;
      if (tab.pausing || tab.proc !== p) return;
      const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => n.startsWith(base + '.') && /\.(mp4|mkv|webm)$/i.test(n)) : null;
      const botCheck = /sign in to confirm|not a bot/i.test(errTail);
      if (code === 0 && f) {
        sec.file = f; saveSecs(); readInfo(tab); publishSections();
        const nextI = tab.secs.findIndex((x) => !x.file);
        if (nextI < 0) finishSections(); else runSection(nextI, useCookies);
      } else if (!useCookies && botCheck && fs.existsSync(COOKIE_FILE)) {
        dlStatus(tab, 'YouTube verlangt eine Anmeldung - neuer Versuch mit deinem Login ...');
        pushTabs();
        runSection(i, true);
      } else {
        readInfo(tab);
        failDownload(errTail);
      }
    });
  };

  tab.begin = () => {
    if (tab.plan === undefined) tab.plan = quickwatch ? planSections(tab.duration, tab.size, dlSpeed || DEFAULT_SPEED) : null; // einmal festlegen
    if (!tab.plan) { startDownload(false); return; }
    if (!tab.secs) tab.secs = tab.plan.map((x, i) => ({ start: x.start, end: x.end, i, file: null }));
    const i = tab.secs.findIndex((x) => !x.file);
    if (i < 0) finishSections(); else runSection(i, !!tab.usedCookies);
  };
  dlEnqueue(tab); // startet sofort, wenn nichts laeuft, sonst wartet der Tab (rot)
  return id;
}

// <moveTab>
function moveTab(id, beforeId) { // Tab in der Tab-Leiste verschieben (beforeId = null: ans Ende der Tabs dieser Seite)
  const t = tabs.get(id);
  if (!t || id === beforeId) return;
  const rest = [...tabs.entries()].filter(([k]) => k !== id);
  let idx = beforeId == null ? -1 : rest.findIndex(([k, v]) => k === beforeId && v.site === t.site);
  if (idx < 0) { let last = -1; rest.forEach(([, v], i) => { if (v.site === t.site) last = i; }); idx = last + 1; }
  rest.splice(idx, 0, [id, t]);
  tabs.clear();
  for (const [k, v] of rest) tabs.set(k, v);
  pushTabs();
}
// </moveTab>

function closeTab(id) {
  const t = tabs.get(id);
  if (!t) return;
  t.closed = true;
  if (t.kind === 'video') dlRemove(t);
  if (fsTab === id) { fsTab = null; if (win && !win.isDestroyed()) win.setFullScreen(false); }
  killTree(t.proc);
  killTree(t.metaProc);
  try { win.contentView.removeChildView(t.view); } catch {}
  try { t.view.webContents.close(); } catch {}
  tabs.delete(id);
  if (t.dir) setTimeout(() => rmDir(t.dir), 800); // Download komplett loeschen
  if (activeId === id) {
    activeId = null;
    const rest = [...tabs.values()].filter((x) => x.site === t.site);
    if (rest.length) activate(rest[rest.length - 1].id);
    else { const st = getSite(t.site) || getSite('youtube'); newWebTab(st.main, false, st.id); }
  }
  pushTabs();
}

// ---------- Info-Bereich: Beschreibung, Kommentare, Empfehlungen ----------
const ytEnv = () => ({ ...process.env, PATH: BIN + path.delimiter + process.env.PATH, PYTHONIOENCODING: 'utf-8' });

function sendInfo(tab) {
  const wc = tab.view.webContents;
  if (!tab.closed && !wc.isDestroyed() && !wc.isLoading()) wc.send('info', tab.meta);
}

function readInfo(tab) { // Beschreibung/Statistik aus der .info.json, die yt-dlp neben das Video schreibt
  if (tab.infoRead || tab.closed) return;
  try {
    const j = JSON.parse(fs.readFileSync(infoPath(tab), 'utf8'));
    Object.assign(tab.meta, { description: j.description || '', uploader: j.uploader || j.channel || '',
      views: j.view_count != null ? j.view_count : null, likes: j.like_count != null ? j.like_count : null,
      date: j.upload_date || '', title: j.title || tab.meta.title });
    tab.infoRead = true;
    sendInfo(tab);
  } catch {}
}

function infoPath(tab) { // bei Abschnitten heisst die Datei <id>.s00.info.json
  const a = path.join(tab.dir, tab.vid + '.info.json');
  return fs.existsSync(a) ? a : path.join(tab.dir, tab.vid + '.s00.info.json');
}

function saveExtra(tab) {
  try {
    fs.writeFileSync(path.join(tab.dir, 'extra.json'), JSON.stringify({
      comments: tab.meta.commentsStatus === 'ok' ? tab.meta.comments : null,
      recs: tab.meta.recsStatus === 'ok' ? tab.meta.recs : null }));
  } catch {}
}

function fetchComments(tab) {
  tab.meta.commentsStatus = 'loading'; sendInfo(tab);
  const args = ['--skip-download', '--no-warnings', '--no-playlist', '--write-comments', '--dump-single-json',
    '--encoding', 'utf-8', '--extractor-args', 'youtube:max_comments=40,40,0,0;comment_sort=top',
    'https://www.youtube.com/watch?v=' + tab.vid];
  const ck = tab.usedCookies ? cookieArgs() : { args: [], cleanup() {} };
  args.splice(args.length - 1, 0, ...ck.args); // vor der URL
  const p = spawn(YTDLP, args, { windowsHide: true, env: ytEnv() });
  tab.metaProc = p;
  let out = '';
  p.stdout.on('data', (d) => { out += d.toString('utf8'); });
  p.on('error', () => { tab.meta.commentsStatus = 'error'; sendInfo(tab); });
  p.on('close', () => {
    ck.cleanup();
    if (tab.closed) return;
    try {
      const j = JSON.parse(out);
      tab.meta.comments = (j.comments || []).filter((c) => !c.parent || c.parent === 'root').slice(0, 40).map((c) => ({
        author: c.author, text: c.text, likes: c.like_count, time: c._time_text,
        pinned: !!c.is_pinned, uploader: !!c.author_is_uploader, thumb: c.author_thumbnail }));
      tab.meta.commentsStatus = 'ok';
      if (!tab.infoRead && j.description != null) {
        Object.assign(tab.meta, { description: j.description || '', uploader: j.uploader || j.channel || '',
          views: j.view_count != null ? j.view_count : null, likes: j.like_count != null ? j.like_count : null, date: j.upload_date || '' });
      }
      saveExtra(tab);
    } catch { tab.meta.commentsStatus = 'error'; }
    sendInfo(tab);
  });
}

// <extractRecs>
function extractRecs(data, selfId) {
  const txt = (x) => (!x ? '' : x.simpleText || (x.runs || []).map((r) => r.text).join(''));
  const out = [], seen = new Set([selfId]);
  const add = (id, title, channel, meta) => {
    if (!/^[\w-]{11}$/.test(id || '') || seen.has(id) || !title) return;
    seen.add(id); out.push({ id, title, channel: channel || '', meta: meta || '' });
  };
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || out.length >= 30 || depth > 40) return;
    if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
    const c = o.compactVideoRenderer;
    if (c) add(c.videoId, txt(c.title), txt(c.longBylineText || c.shortBylineText), [txt(c.viewCountText), txt(c.publishedTimeText)].filter(Boolean).join(' \u2022 '));
    const l = o.lockupViewModel;
    if (l && /VIDEO/.test(l.contentType || '')) {
      const md = l.metadata?.lockupMetadataViewModel;
      const rows = md?.metadata?.contentMetadataViewModel?.metadataRows || [];
      const parts = (r) => ((r && r.metadataParts) || []).map((p) => p.text?.content).filter(Boolean);
      add(l.contentId, md?.title?.content, parts(rows[0])[0], rows.slice(1).flatMap(parts).join(' \u2022 '));
    }
    for (const k in o) walk(o[k], depth + 1);
  };
  walk(data?.contents?.twoColumnWatchNextResults?.secondaryResults || data, 0);
  return out;
}
// </extractRecs>

async function fetchRecs(tab) {
  tab.meta.recsStatus = 'loading'; sendInfo(tab);
  try {
    const r = await session.fromPartition(PARTITION).fetch('https://www.youtube.com/watch?v=' + tab.vid + '&hl=de',
      { credentials: 'include', headers: { 'User-Agent': UA, 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8' } });
    const html = await r.text();
    const m = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (!m) throw new Error('keine Daten');
    tab.meta.recs = extractRecs(JSON.parse(m[1]), tab.vid);
    tab.meta.recsStatus = tab.meta.recs.length ? 'ok' : 'error';
    if (tab.meta.recs.length) saveExtra(tab);
  } catch { tab.meta.recsStatus = 'error'; }
  if (!tab.closed) sendInfo(tab);
}

function startMeta(tab) { // wird nur gestartet, wenn der Info-Bereich eingeschaltet ist
  if (tab.metaStarted) return;
  tab.metaStarted = true;
  try {
    const x = JSON.parse(fs.readFileSync(path.join(tab.dir, 'extra.json'), 'utf8'));
    if (x.comments) { tab.meta.comments = x.comments; tab.meta.commentsStatus = 'ok'; }
    if (x.recs) { tab.meta.recs = x.recs; tab.meta.recsStatus = 'ok'; }
  } catch {}
  readInfo(tab);
  if (tab.meta.commentsStatus !== 'ok') fetchComments(tab);
  if (tab.meta.recsStatus !== 'ok') fetchRecs(tab);
  sendInfo(tab);
}

function go(text) {
  const s = getSite(currentSite) || getSite('youtube');
  let target;
  if (/^https?:\/\//i.test(text)) target = text;
  else if (/^localhost(:\d+)?(\/\S*)?$/i.test(text)) target = 'http://' + text;
  else if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(text)) target = 'https://' + text;
  else if (s.id === 'youtube') target = HOME + '/results?search_query=' + encodeURIComponent(text);
  else if (s.id === 'browser') target = 'https://www.google.com/search?q=' + encodeURIComponent(text); // Suche im Browser
  else { toast('Bitte eine Adresse eingeben'); return; }
  if (s.id === 'youtube') { const v = videoId(target); if (v) return newVideoTab(v); }
  if (!isAllowed(s, target)) { toast('Blockiert: ' + shortUrl(target)); return; }
  const a = tabs.get(activeId);
  if (a && a.kind === 'web') a.view.webContents.loadURL(target); else newWebTab(target, false, s.id);
}

// ---------- IPC ----------
ipcMain.on('tab:new', () => newTabForSite());
ipcMain.on('quality:set', (_e, q) => {
  q = String(q);
  if (!QUALITY[q] || q === quality) return;
  dlSetQuality(q);
  saveSettings();
  toast(`Download-Qualitaet: ${QUALITY[q].label} (${QUALITY[q].info}) - gilt fuer neue Downloads`, 'info');
  pushTabs();
});
ipcMain.on('dl:retry', (e) => { // Knopf "Erneut versuchen" in der Fehleranzeige des Players
  const t = [...tabs.values()].find((x) => x.kind === 'video' && x.view.webContents === e.sender);
  if (t) dlRetry(t, false);
});
ipcMain.on('web:site', (e) => { // welcher Seite gehoert dieser Web-Tab? (web-preload.js faengt Video-Klicks nur auf YouTube ab)
  const t = [...tabs.values()].find((x) => x.kind === 'web' && x.view.webContents === e.sender);
  e.returnValue = t ? t.site : '';
});
ipcMain.on('tab:move', (_e, id, beforeId) => moveTab(Number(id), beforeId == null ? null : Number(beforeId)));
ipcMain.on('tab:menu', (_e, id) => { // Rechtsklick auf einen Tab in der Tab-Leiste
  const t = tabs.get(Number(id));
  if (!t || !win) return;
  const items = [];
  if (t.kind === 'video') {
    items.push({ label: t.priority ? 'Priorität entfernen' : '★ Als Priorität herunterladen (zuerst)', click: () => dlSetPriority(t, !t.priority) });
    if (t.dl === 'error') items.push({ label: 'Download neu versuchen', click: () => dlRetry(t, false) });
  } else {
    items.push({ label: 'Neu laden', click: () => reloadTab(t) });
  }
  items.push({ type: 'separator' }, { label: 'Tab schließen', click: () => closeTab(t.id) });
  Menu.buildFromTemplate(items).popup({ window: win });
});
ipcMain.on('shield:toggle', () => { // Tracking-Schutz fuer die Seite im aktiven Tab ein-/ausschalten (falls eine Seite nicht richtig funktioniert)
  const a = tabs.get(activeId);
  if (!a || a.kind !== 'web' || a.site === 'youtube' || a.view.webContents.isDestroyed()) return;
  const host = hostOf(a.view.webContents.getURL());
  if (!host) return;
  const i = shieldOffHosts.findIndex((e) => host === e || host.endsWith('.' + e));
  if (i >= 0) shieldOffHosts.splice(i, 1); else shieldOffHosts.push(host);
  saveSettings();
  toast(i >= 0 ? `Tracking-Schutz fuer ${host} an - Seite wird neu geladen` : `Tracking-Schutz fuer ${host} aus - Seite wird neu geladen`, 'info');
  a.view.webContents.reload();
  pushTabs();
});
ipcMain.on('quickwatch:toggle', () => {
  dlSetQuickwatch(!quickwatch);
  saveSettings();
  toast(quickwatch ? 'QuickWatch an: Videos über 50 Minuten werden in Abschnitten geladen, so kannst du früh losschauen' : 'QuickWatch aus', 'info');
});
ipcMain.on('dl:toggle-pause', () => {
  dlSetPaused(!dlPaused);
  toast(dlPaused ? 'Alle Downloads pausiert' : 'Downloads laufen weiter', 'info');
});
ipcMain.on('tab:close', (_e, id) => closeTab(id));
ipcMain.on('tab:activate', (_e, id) => activate(id));
ipcMain.on('nav:go', (_e, text) => go(String(text)));
const activeWeb = () => { const a = tabs.get(activeId); return a && a.kind === 'web' ? a.view.webContents : null; };
ipcMain.on('nav:back', () => { const w = activeWeb(); if (w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack(); });
ipcMain.on('nav:forward', () => { const w = activeWeb(); if (w && w.navigationHistory.canGoForward()) w.navigationHistory.goForward(); });
ipcMain.on('nav:reload', () => reloadTab(tabs.get(activeId)));

// ---------- Cookies fuer yt-dlp (gegen "Sign in to confirm you're not a bot") ----------
const COOKIE_FILE = path.join(app.getPath('userData'), 'yt-cookies.txt');
let cookieTimer = null;
async function writeCookieFile() {
  try {
    const all = await session.fromPartition(PARTITION).cookies.get({});
    const lines = ['# Netscape HTTP Cookie File'];
    for (const c of all) {
      if (!/(^|\.)(google|youtube)\.[a-z.]+$/i.test(c.domain.replace(/^\./, ''))) continue;
      lines.push([(c.httpOnly ? '#HttpOnly_' : '') + c.domain, c.domain.startsWith('.') ? 'TRUE' : 'FALSE', c.path || '/',
        c.secure ? 'TRUE' : 'FALSE', Math.floor(c.expirationDate || 0), c.name, c.value].join('\t'));
    }
    fs.writeFileSync(COOKIE_FILE, lines.join('\n') + '\n');
  } catch {}
}
function scheduleCookieWrite() {
  if (cookieTimer) return;
  cookieTimer = setTimeout(() => { cookieTimer = null; writeCookieFile(); }, 4000);
}
// jeder yt-dlp-Prozess bekommt eine eigene Kopie (yt-dlp schreibt die Datei beim Beenden zurueck)
function cookieArgs() {
  const none = { args: [], cleanup() {} };
  if (!fs.existsSync(COOKIE_FILE)) return none;
  const f = path.join(TMP, 'ck-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.txt');
  try { fs.copyFileSync(COOKIE_FILE, f); } catch { return none; }
  return { args: ['--cookies', f], cleanup: () => fs.rm(f, { force: true }, () => {}) };
}

// ---------- Chrome-Tarnung + Cookie-Import ----------
function spoofSession(part, withCookieHook) { // Chrome-Tarnung fuer Google/YouTube-Anfragen
  const ses = session.fromPartition(part);
  ses.setUserAgent(UA);
  if (withCookieHook) ses.cookies.on('changed', scheduleCookieWrite);
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://*.google.com/*', 'https://*.youtube.com/*', 'https://*.googleapis.com/*'] }, (d, cb) => {
    spoofHeaders(d.requestHeaders);
    cb({ requestHeaders: d.requestHeaders });
  });
}
function spoofHeaders(h) { // Client-Hints wie bei Chrome
  for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k)) delete h[k];
  h['sec-ch-ua'] = '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"';
  h['sec-ch-ua-mobile'] = '?0';
  h['sec-ch-ua-platform'] = '"Windows"';
}

let shieldTimer = null;
function scheduleShield() { // Zaehler fuer die Oberflaeche, hoechstens alle 0,7 Sekunden
  if (shieldTimer) return;
  shieldTimer = setTimeout(() => { shieldTimer = null; if (win && !win.isDestroyed()) win.webContents.send('shield', { count: shieldCount }); }, 700);
}
function protectSession(part, spoofGoogle) { // Tracking-Schutz + Datenschutz-Signale fuer normale Webseiten (nicht YouTube)
  const ses = session.fromPartition(part);
  ses.setUserAgent(UA);
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
    try {
      const top = d.resourceType === 'mainFrame' ? d.url : (d.webContents && !d.webContents.isDestroyed() ? d.webContents.getURL() : d.referrer || '');
      if (!shieldOffFor(top)) {
        if (shouldBlock(d.url, d.resourceType, top)) { shieldCount++; scheduleShield(); return cb({ cancel: true }); }
        if (d.resourceType === 'mainFrame' && d.method === 'GET') { const c = cleanUrl(d.url); if (c) return cb({ redirectURL: c }); }
      }
    } catch {}
    cb({});
  });
  ses.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (d, cb) => {
    const h = d.requestHeaders;
    h.DNT = '1'; h['Sec-GPC'] = '1'; // "Nicht verfolgen" und Global Privacy Control
    if (spoofGoogle && /^https:\/\/([^/]+\.)?(google\.com|youtube\.com|googleapis\.com)\//i.test(d.url)) spoofHeaders(h);
    cb({ requestHeaders: h });
  });
}
const protectedParts = new Set();
function ensureProtection(part) { // eigene Kategorien bekommen den Schutz beim ersten Tab
  if (part === PARTITION || part === FALLBACK_BROWSER.partition || protectedParts.has(part)) return;
  protectedParts.add(part);
  protectSession(part, false);
}
function setupSession() {
  spoofSession(PARTITION, true); // YouTube: nur Tarnung, bewusst KEIN Blockieren (sonst gehen Anmeldung und Downloads kaputt)
  protectSession(FALLBACK_BROWSER.partition, true);
}

async function importCookies() {
  const r = await dialog.showOpenDialog(win, {
    title: 'cookies.txt auswaehlen', properties: ['openFile'],
    filters: [{ name: 'Cookies (Netscape-Format)', extensions: ['txt'] }],
  });
  if (r.canceled || !r.filePaths[0]) return;
  const ses = session.fromPartition(PARTITION);
  let n = 0;
  for (let line of fs.readFileSync(r.filePaths[0], 'utf8').split(/\r?\n/)) {
    let httpOnly = false;
    if (line.startsWith('#HttpOnly_')) { httpOnly = true; line = line.slice(10); }
    if (!line || line.startsWith('#')) continue;
    const p = line.split('\t');
    if (p.length < 7) continue;
    const [domain, sub, pth, secure, exp, name, ...rest] = p;
    if (!/(^|\.)(google|youtube)\.[a-z.]+$/i.test(domain.replace(/^\./, ''))) continue; // nur Google/YouTube
    const host = domain.replace(/^\./, '');
    const sec = secure === 'TRUE';
    const c = { url: (sec ? 'https://' : 'http://') + host + pth, name, value: rest.join('\t'), path: pth, secure: sec, httpOnly };
    if (!name.startsWith('__Host-')) c.domain = sub === 'TRUE' || domain.startsWith('.') ? '.' + host : host;
    if (Number(exp) > 0) c.expirationDate = Number(exp);
    try { await ses.cookies.set(c); n++; } catch {}
  }
  await dialog.showMessageBox(win, { type: 'info', message: `${n} Cookies importiert.`, detail: 'YouTube wird jetzt neu geladen.' });
  const w = activeWeb();
  if (w) w.loadURL(HOME); else newWebTab(HOME);
}
ipcMain.on('cookies:import', () => importCookies());

// ---------- Anmeldung ueber Edge/Chrome (ein Klick, kein Dateiaustausch) ----------
const http = require('http');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let loginProc = null;
let loggingIn = false;

function isLogin(u) { try { return new URL(u).hostname === 'accounts.google.com'; } catch { return false; } }

function findBrowser() {
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const rel = ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe'];
  for (const r of rel) for (const b of pf) { const f = path.join(b, r); if (fs.existsSync(f)) return f; }
  return null;
}

function getJson(url) {
  return new Promise((res, rej) => {
    http.get(url, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
}

async function cdpCookies(port) {
  const info = await getJson(`http://127.0.0.1:${port}/json/version`);
  const WebSocket = require('ws');
  return new Promise((res, rej) => {
    const ws = new WebSocket(info.webSocketDebuggerUrl);
    ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'Storage.getCookies' })));
    ws.on('message', (m) => { const j = JSON.parse(m); if (j.id === 1) { ws.close(); res((j.result && j.result.cookies) || []); } });
    ws.on('error', rej);
  });
}

async function applyCookies(list, part = PARTITION) {
  const ses = session.fromPartition(part);
  const ss = { None: 'no_restriction', Lax: 'lax', Strict: 'strict' };
  for (const k of list) {
    const host = k.domain.replace(/^\./, '');
    if (!/(^|\.)(google|youtube)\.[a-z.]+$/i.test(host)) continue;
    const c = { url: (k.secure ? 'https://' : 'http://') + host + k.path, name: k.name, value: k.value, path: k.path,
                secure: !!k.secure, httpOnly: !!k.httpOnly };
    if (!k.name.startsWith('__Host-') && k.domain.startsWith('.')) c.domain = k.domain;
    if (k.expires > 0) c.expirationDate = k.expires;
    if (ss[k.sameSite]) c.sameSite = ss[k.sameSite];
    try { await ses.cookies.set(c); } catch {}
  }
}

async function startLogin(siteId = 'youtube') {
  if (loggingIn) return;
  if (siteId !== 'browser') siteId = 'youtube';
  const yt = siteId === 'youtube';
  const part = yt ? PARTITION : FALLBACK_BROWSER.partition;
  const exe = findBrowser();
  if (!exe) {
    dialog.showMessageBox(win, { type: 'warning', message: 'Weder Microsoft Edge noch Google Chrome gefunden.', detail: 'Eines der beiden wird fuer die Anmeldung benoetigt.' });
    return;
  }
  loggingIn = true;
  const port = 9333;
  const prof = path.join(TMP, 'login-profile-' + Date.now());
  fs.mkdirSync(prof, { recursive: true });
  const title = win.getTitle();
  win.setTitle('EdgarsBetterYoutube - bitte im geoeffneten Browser-Fenster bei Google anmelden ...');
  const url = yt ? 'https://accounts.google.com/ServiceLogin?service=youtube&hl=de&continue=' +
    encodeURIComponent('https://www.youtube.com/signin?action_handle_signin=true&app=desktop&hl=de&next=https%3A%2F%2Fwww.youtube.com%2F')
    : 'https://accounts.google.com/ServiceLogin?hl=de&continue=' + encodeURIComponent('https://www.google.com/');
  const proc = spawn(exe, [`--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${prof}`,
                           '--no-first-run', '--no-default-browser-check', url]);
  loginProc = proc;
  let closed = false;
  proc.on('close', () => { closed = true; });
  proc.on('error', () => { closed = true; });

  let ok = false;
  const started = Date.now();
  while (!closed && Date.now() - started < 15 * 60 * 1000) {
    await sleep(2000);
    try {
      const c = await cdpCookies(port);
      if (c.some((k) => k.name === 'SAPISID' && (yt ? /youtube\.com$/ : /google\.com$/).test(k.domain))) {
        await sleep(3000);
        await applyCookies(await cdpCookies(port), part);
        if (yt) await writeCookieFile();
        ok = true;
        break;
      }
    } catch {}
  }
  killTree(proc);
  loginProc = null;
  setTimeout(() => rmDir(prof), 2500);
  loggingIn = false;
  if (win && !win.isDestroyed()) win.setTitle(title);
  if (ok) { // Seiten dieser Kategorie neu laden, damit die Anmeldung gilt
    const mine = [...tabs.values()].filter((t) => t.kind === 'web' && t.site === siteId && !t.view.webContents.isDestroyed());
    if (mine.length) mine.forEach((t) => t.view.webContents.reload());
    else newWebTab(yt ? HOME : FALLBACK_BROWSER.main, true, siteId);
  }
}
ipcMain.on('login:start', (_e, siteId) => startLogin(String(siteId || 'youtube')));

// ---------- Updates (Button oben links) ----------
// <updater>
// Der Knopf liest ueber die GitHub-API das neueste Release, laedt die Setup-Datei daraus herunter und startet sie still:
// sie ersetzt die alte Version, danach startet die App neu. Die Dateien latest.yml/.blockmap werden dafuer nicht gebraucht.
const GH = (() => {
  try { const p = (require('./package.json').build.publish || [])[0] || {}; return { owner: p.owner || 'edgarTV11', repo: p.repo || 'EdgarsBetterYoutube' }; }
  catch { return { owner: 'edgarTV11', repo: 'EdgarsBetterYoutube' }; }
})();
const UPDATE_DIR = path.join(app.getPath('userData'), 'update'); // nicht im Temp-Ordner, der beim Beenden geleert wird
let upd = { status: 'none', version: app.getVersion(), latest: null, percent: 0 };
let updAsset = null; // { name, url, size, sha256 }
let updFile = null;  // heruntergeladene Setup-Datei
function sendUpd() { if (win && !win.isDestroyed()) win.webContents.send('update', upd); }
function setUpd(p) { upd = { ...upd, ...p }; sendUpd(); }

function cmpVersion(a, b) { // 1 = a ist neuer, -1 = a ist aelter, 0 = gleich
  const n = (v) => String(v).replace(/^v/i, '').split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const x = n(a), y = n(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
function pickAsset(assets) { // die Setup-Datei (.exe) des Releases
  const list = (assets || []).filter((a) => /\.exe$/i.test(a.name || '') && !/blockmap/i.test(a.name));
  return list.find((a) => /setup/i.test(a.name)) || list[0] || null;
}
function updError(e) {
  const m = String((e && e.message) || e);
  if (/net::|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ECONNRESET|fetch failed/i.test(m)) return 'keine Internetverbindung';
  return m.slice(0, 90);
}

async function checkForUpdate(manual) {
  if (upd.status === 'downloading' || upd.status === 'ready') return;
  if (manual) setUpd({ status: 'checking' });
  try {
    const r = await net.fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}/releases/latest`,
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EdgarsBetterYoutube' } });
    if (r.status === 404) throw new Error('Auf GitHub gibt es noch kein Release');
    if (!r.ok) throw new Error('GitHub antwortet mit Fehler ' + r.status);
    const j = await r.json();
    const latest = String(j.tag_name || '').replace(/^v/i, '');
    if (cmpVersion(latest, app.getVersion()) > 0) {
      const a = pickAsset(j.assets);
      if (!a) throw new Error(`Das Release ${latest} enthaelt keine Setup-Datei (.exe)`);
      updAsset = { name: a.name, url: a.browser_download_url, size: a.size, sha256: /^sha256:/i.test(a.digest || '') ? a.digest.slice(7) : null };
      setUpd({ status: 'available', latest, percent: 0 });
      if (manual) toast(`Update ${latest} verfuegbar - auf den blauen Knopf klicken`, 'info');
    } else {
      updAsset = null;
      setUpd({ status: 'none', latest: null });
      if (manual) toast(`Du hast die neueste Version (${app.getVersion()})`, 'info');
    }
  } catch (e) {
    setUpd({ status: upd.latest ? 'available' : 'none' });
    if (manual) toast('Update-Suche fehlgeschlagen: ' + updError(e), 'info');
  }
}

async function downloadUpdate() {
  if (!updAsset) return;
  setUpd({ status: 'downloading', percent: 0 });
  try {
    fs.mkdirSync(UPDATE_DIR, { recursive: true });
    const file = path.join(UPDATE_DIR, updAsset.name.replace(/[^\w.\-]/g, '_'));
    const r = await net.fetch(updAsset.url, { headers: { 'User-Agent': 'EdgarsBetterYoutube' } });
    if (!r.ok) throw new Error('Server antwortet mit Fehler ' + r.status);
    const total = Number(r.headers.get('content-length')) || updAsset.size || 0;
    const out = fs.createWriteStream(file);
    const hash = crypto.createHash('sha256');
    const reader = r.body.getReader();
    let got = 0, lastPct = -1;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      if (!out.write(value)) await new Promise((res) => out.once('drain', res));
      got += value.length;
      const pct = total ? Math.min(100, Math.floor((got / total) * 100)) : 0;
      if (pct !== lastPct) { lastPct = pct; setUpd({ status: 'downloading', percent: pct }); }
    }
    await new Promise((res, rej) => { out.on('finish', res); out.on('error', rej); out.end(); });
    if (total && got < total) throw new Error('Download unvollstaendig');
    const sum = hash.digest('hex');
    if (updAsset.sha256 && sum !== updAsset.sha256.toLowerCase()) throw new Error('Pruefsumme stimmt nicht - Datei verworfen');
    updFile = file;
    setUpd({ status: 'ready', percent: 100 });
    const ask = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Jetzt installieren', 'Spaeter'], defaultId: 0,
      message: `Update ${upd.latest} ist heruntergeladen.`,
      detail: 'Die alte Version wird automatisch ersetzt und die App startet neu. Deine Tabs bleiben erhalten.',
    });
    if (ask.response === 0) installUpdate();
  } catch (e) {
    try { fs.rmSync(UPDATE_DIR, { recursive: true, force: true }); } catch {}
    setUpd({ status: 'available', percent: 0 });
    toast('Update-Download fehlgeschlagen: ' + updError(e), 'info');
  }
}

function installUpdate() { // Setup still starten (ersetzt die alte Version), App beenden, danach startet sie neu
  if (!updFile || !fs.existsSync(updFile)) { setUpd({ status: 'available' }); toast('Update-Datei fehlt - bitte erneut herunterladen', 'info'); return; }
  const p = spawn(updFile, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true });
  p.once('error', (e) => toast('Installer konnte nicht gestartet werden: ' + updError(e), 'info'));
  p.once('spawn', () => { p.unref(); app.quit(); });
}
// </updater>

ipcMain.on('update:click', () => {
  if (!app.isPackaged) { toast('Updates gibt es nur in der installierten Version', 'info'); return; }
  if (upd.status === 'available') downloadUpdate();       // Klick auf den blau leuchtenden Knopf: herunterladen
  else if (upd.status === 'ready') installUpdate();        // schon geladen: installieren und neu starten
  else if (upd.status === 'none') checkForUpdate(true);    // manuell nach Updates suchen
});

function setupUpdater() {
  if (!app.isPackaged) return;
  try { fs.rmSync(UPDATE_DIR, { recursive: true, force: true }); } catch {} // alte Setup-Dateien aufraeumen
  setTimeout(() => checkForUpdate(false), 5000); // kurz nach dem Start pruefen
  setInterval(() => checkForUpdate(false), 4 * 60 * 60 * 1000);
}

// ---------- Start / Ende ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(() => {
    fs.rmSync(TMP, { recursive: true, force: true }); // Reste vom letzten Mal loeschen
    fs.mkdirSync(TMP, { recursive: true });
    ensureTabsDir();
    loadSettings();
    ensureSites();
    loadSites();
    try { let wt; fs.watch(SITES_DIR, () => { clearTimeout(wt); wt = setTimeout(() => { loadSites(); pushTabs(); }, 400); }); } catch {}
    const saved = loadSession();
    cleanOrphans(saved);
    prepareBinaries();
    setupSession();
    const cookiesReady = writeCookieFile();
    updateYtdlp();

    win = new BrowserWindow({
      width: 1280, height: 800, backgroundColor: '#0f0f0f', title: 'EdgarsBetterYoutube',
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    win.setMenuBarVisibility(false);
    win.on('close', () => { saveSession(); quitting = true; });
    setInterval(pauseOthers, 1500); // Sicherheitsnetz: nichts spielt in Tabs, die nicht sichtbar sind
    win.on('resize', layout);
    win.on('enter-full-screen', layout);
    win.on('leave-full-screen', layout);
    win.webContents.once('did-finish-load', () => { sendUpd(); cookiesReady.then(() => restoreSession(saved)); });
    win.loadFile(path.join(__dirname, 'ui', 'index.html'));
    setupUpdater();
  });

  app.on('before-quit', () => {
    if (!quitting) { saveSession(); quitting = true; }
    for (const t of tabs.values()) { killTree(t.proc); killTree(t.metaProc); killTree(t.sizeProc); }
    killTree(loginProc);
  });
  app.on('will-quit', () => {
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(COOKIE_FILE, { force: true }); } catch {}
  });
  app.on('window-all-closed', () => app.quit());
}
