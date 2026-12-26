# EdgarsBetterYoutube

**English** | [Deutsch](README.de.md)

A small Windows desktop browser built around a **sidebar of websites**. On YouTube, every video you click opens in its own tab, is downloaded in the background with [yt-dlp](https://github.com/yt-dlp/yt-dlp), and then plays in a custom player. Each website is controlled by a plain text file that decides where you land and which addresses are allowed. Everything else (ad redirects, pop-ups, unknown new tabs) is blocked.

> **Made with AI.** This project was designed and written with the help of an AI assistant (Claude, by Anthropic), guided by the author. See [AI notice](#ai-notice) and [Disclaimer](#disclaimer) before using it.

<!-- Add screenshots here, e.g. ![Main window](docs/screenshot.png) -->

## Table of contents

- [Download](#download)
- [What it does](#what-it-does)
- [Features](#features)
- [Sidebar and allowed pages](#sidebar-and-allowed-pages)
- [Player and keyboard shortcuts](#player-and-keyboard-shortcuts)
- [Signing in](#signing-in)
- [Where files are stored](#where-files-are-stored)
- [Updates](#updates)
- [Build it yourself](#build-it-yourself)
- [Publishing a release](#publishing-a-release)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [AI notice](#ai-notice)
- [Disclaimer](#disclaimer)
- [License](#license)

## Download

Get the installer from the **[Releases](https://github.com/edgarTV11/EdgarsBetterYoutube/releases)** page: `EdgarsBetterYoutube-Setup-x.y.z.exe`.

- Windows 10/11, 64-bit.
- Everything needed (yt-dlp, ffmpeg, Deno) is inside the installer, so no extra installation and no internet connection are needed to install it. You can copy the single file to another PC.
- The installer asks whether to create a desktop shortcut.
- Windows SmartScreen may warn about an unknown publisher because the installer is not code-signed. Choose *More info → Run anyway*.

## What it does

1. You browse YouTube inside the app (with your own account if you sign in).
2. You click a video. A **new tab** opens, and yt-dlp downloads the video in the background. Progress is shown in the tab title (for example `⬇ 45% Title`), even while you work in another tab.
3. When the download is finished, the video appears in a custom player in that tab. It starts **paused** until you press play. Whenever you switch to another tab or another site, the video is **paused automatically**.
4. When you close the tab, the downloaded video is **deleted**.
5. If you close the app, your tabs and downloads stay. Unfinished downloads continue the next time you start it.

## Features

**Browsing and tabs**
- Left sidebar with one icon per website (YouTube, the built-in **Browser**, and any site you add yourself).
- **Browser category (🌐):** a normal browser for **all websites**, with none of the download features. Typing something that is not an address searches with Google. Sign-in pop-ups work, and sites must ask before using camera, microphone, location or notifications (you are asked once per site, your answer is remembered in `permissions.json`). Google sign-in works with the lock button (it uses Edge or Chrome, like on YouTube). Its start page and rules are in `Browser.txt`.
- **Tracking protection (Browser and your own sites, not YouTube):** blocks known tracker and ad requests (Google Analytics/Ads/DoubleClick, Meta/Facebook pixel, X, LinkedIn, TikTok, Microsoft Clarity and Bing ads, Hotjar, Criteo, Taboola and about 100 more), click pings (`<a ping>`, beacons) and CSP reports, and removes tracking parameters (`utm_*`, `fbclid`, `gclid`, `msclkid`, ...) from addresses. Google and Facebook link wrappers (`google.com/url?q=...`) are opened directly. The app also sends *Do Not Track* and *Global Privacy Control*. The shield button in the toolbar shows how many requests were blocked; click it to switch the protection off for the current site only if that site ever breaks.
- Each site has its own tabs and its own login.
- Clicking a video opens a new tab. Right-click, middle-click, or Ctrl+click opens it **in the background** so you stay on your current page.
- Tabs and downloads survive a restart. Interrupted downloads are resumed.
- True fullscreen: when a video goes fullscreen, the tab bar and address bar disappear.

**Downloads**
- Powered by yt-dlp, up to 1080p, merged with ffmpeg.
- **Download queue (YouTube only):** one download runs at a time. When several videos wait, the **smallest one is downloaded first**. A running download is never interrupted.
- **Tab colors (YouTube only):** 🟢 green = already downloaded, 🟡 yellow = downloading right now, 🔴 red = waiting in the queue. Waiting tabs show their size, for example `⏳ 84 MB Title`.
- **Pause button (YouTube only):** the button in the toolbar pauses **all downloads** at once. Running downloads are stopped (the partial file stays) and continue where they left off when you press the button again. While paused, new videos wait in the queue.
- **Download quality (YouTube only):** a switch in the toolbar sets the quality for new downloads: **Bad** (up to 360p), **Medium** (up to 720p), **Good** (up to 1080p, the default), **Best** (highest available, files can be very large). The choice is remembered. Running and finished downloads keep their quality.
- **Priority:** right-click a video tab in the tab bar and choose **★ Download with priority**. That tab is downloaded first. A running download of another tab is paused and continues right afterwards. Priority tabs show a ★ in their title. Right-click again to remove it.
- **Move tabs:** drag tabs in the tab bar to reorder them. The order is remembered.
- **Retry failed downloads:** if a download fails with a temporary error (for example *HTTP Error 503*), it is retried automatically after **5 minutes**. Reload the tab (**F5**, **Ctrl+R**, the reload button, or the *Retry* button on the error screen) to retry immediately.
- **QuickWatch (YouTube only, off by default):** for videos longer than **50 minutes** whose full download would take more than **1 minute**, the video is downloaded in sections. The first section is as long as the estimated download time of the whole video (at least 2 minutes, at most 50 minutes), followed by sections of 50 minutes each, one right after the other. You can start watching after the first section, and the next section is ready before the previous one ends, so playback continues without a pause. You can only skip within the already downloaded part. Switch it on with the **QuickWatch** button in the toolbar.
- Videos are stored in a `Tabs` folder inside the installation directory and are removed when their tab is closed.
- If YouTube answers with *"Sign in to confirm you're not a bot"*, the download is retried automatically with your login from the app.

**Custom player**
- Title overlay in the top-left corner that fades in with the controls when you move the mouse.
- Seek bar with buffer display, volume (remembered between videos and restarts), playback speed, fullscreen.
- Optional info area: description, top comments, and recommended videos (toggle with the ⓘ button or the `i` key). Click a recommendation to open it in a new tab, right-click to open it in the background.

**Sidebar sites with allow-lists**
- Each site is defined by a simple `.txt` file: first line is the home page, the following lines are allowed URL parts.
- Any navigation or new tab whose address does not contain an allowed part is blocked, and a short *"Blocked: …"* notice appears at the top.

**Installer and updates**
- Standard Windows installer with an optional desktop shortcut.
- An **update button** in the top-left corner glows blue when a new version is published on the Releases page. One click downloads it, replaces the old version, and restarts the app.
- yt-dlp updates itself on every start.

## Sidebar and allowed pages

Every site in the sidebar is one text file in this folder:

```
%APPDATA%\EdgarsBetterYoutube\Seiten
```

Right-click a sidebar icon to open its text file. The pencil icon at the bottom of the sidebar opens the folder.

Example (`YouTube.txt`):

```
# Lines starting with # are comments.

https://www.youtube.com        <- first line: home page (opened when you click the icon)

youtube.com/watch              <- following lines: allowed URL parts, one per line
youtube.com/shorts
youtu.be
consent.google.com
```

Rules:

- The **first non-comment line** is the home page. Its address is allowed automatically.
- Every other line is an **allowed URL part**. An address is opened only if it contains at least one of these parts.
- Only the host and path are checked, without `https://`, without `www.`, and without `?parameters`. So `youtube.com/watch` allows `https://www.youtube.com/watch?v=abc`.
- A part like `youtube.com` allows everything on YouTube. More specific parts are stricter.
- Links, redirects, pop-ups, new tabs, and addresses typed into the address bar are all checked.
- The file name is the name of the site. **To add a site, add a new `.txt` file** to the folder. A file without a home page stays hidden, so empty template files (`Seite3.txt`, `Seite4.txt`) are included as free slots.
- Changes take effect immediately, no restart needed.
- To ship a file by default, put it in the `sites-default` folder of the project. It is copied to the folder above on the first start of a fresh installation.

> **All websites in your own category:** write a line with only `*` into the text file of a site. The star allows every `http`/`https` address (never `javascript:`, `data:` or `file:`). The built-in Browser works exactly like that.

> Streaming services that use DRM (copy protection) need Widevine, which this app does not include. Such pages open, but playback will probably fail.

## Player and keyboard shortcuts

| Key | Action |
|---|---|
| Space / `k` | Play / pause |
| ← / → | Back / forward 5 seconds |
| `j` / `l` | Back / forward 10 seconds |
| ↑ / ↓ | Volume up / down |
| `m` | Mute |
| `f` | Fullscreen |
| `i` | Show / hide the info area |
| Ctrl+T / Ctrl+W | New tab / close tab |
| Ctrl+L | Jump to the address bar |
| Ctrl + / Ctrl - / Ctrl 0 | Zoom in / out / reset (web tabs) |
| F5 / Ctrl+R | Reload the tab / restart a failed download |

Switching to another tab or site pauses the video automatically.

## Signing in

Google blocks sign-in inside embedded browsers, so the app signs you in through a real browser:

1. Click the lock icon (visible on the YouTube site and in the Browser) or the *Sign in* link on YouTube.
2. A window of Microsoft Edge (or Google Chrome) opens. Sign in normally.
3. The app detects the login, takes over the session, closes that window, and reloads YouTube.

You only need to do this once per computer. Signing in is optional: downloads work without it, you just don't get your personal recommendations and subscriptions.

## Where files are stored

| What | Where |
|---|---|
| Downloaded videos | `<installation folder>\Tabs` (falls back to the app data folder if not writable) |
| Site text files | `%APPDATA%\EdgarsBetterYoutube\Seiten` |
| Open tabs / session | `%APPDATA%\EdgarsBetterYoutube\session.json` |
| Login and cookies of the browser | `%APPDATA%\EdgarsBetterYoutube` (Electron profile) |
| yt-dlp / ffmpeg copies | `%APPDATA%\EdgarsBetterYoutube\bin` |

Cookies are only handed to yt-dlp when YouTube asks for a login. A temporary copy is used for each download and deleted afterwards. Nothing is sent anywhere except to YouTube/Google (for browsing and downloading) and GitHub (for updates).

## Updates

- **yt-dlp** is updated automatically every time the app starts (requires internet).
- **The app** asks the [GitHub Releases](https://github.com/edgarTV11/EdgarsBetterYoutube/releases) for the newest release on start and every few hours. The release only needs the `EdgarsBetterYoutube-Setup-x.y.z.exe` file attached, and its tag (for example `v1.4.2`) must be higher than the installed version. When a newer version exists, the **update button** in the top-left corner (above the site icons) glows **blue**. Click it to download the update (the button shows the progress). When it is ready, it turns **green** and asks to restart: the old version is replaced automatically and the app starts again with your tabs. Without a click, nothing is downloaded. Click the grey button at any time to check manually.
- Updates keep your `Tabs` folder, your sites, and your login.
- The button only works in the installed version, not when started from source.

## Build it yourself

Requirements: Windows 10/11 (64-bit) and internet. You do **not** need to install Node.js.

1. Download the project (*Code → Download ZIP*) and unzip it.
2. Double-click `BUILD.bat`. It downloads a portable Node.js, yt-dlp, ffmpeg, and Deno and builds the installer.
3. The installer is created in the `dist` folder.

If you see an error about *symbolic links*, turn on Developer Mode in Windows (Settings → For developers).

### Development

With your own Node.js (version 20 or newer):

```
npm install
npm run fetch     # downloads yt-dlp, ffmpeg and Deno into ./bin
npm start         # run the app
npm run dist      # build the installer into ./dist
```

## Publishing a release

1. Raise `version` in `package.json` (for example `1.2.0`) and commit it.
2. On GitHub, create a release with the matching tag `v1.2.0` (or push the tag).
3. GitHub Actions builds the installer and attaches it to the release. The tag must match the version in `package.json`.

Forks publish to their own repository automatically with the same workflow.

## Project structure

| File / folder | Purpose |
|---|---|
| `main.js` | Main process: tabs, downloads, session, sign-in, sites and blocking, updates |
| `ui/` | Sidebar, tab bar, address bar |
| `player/` | Player page (controls, description, comments, recommendations) |
| `web-preload.js` | Runs in web tabs (intercepts clicks on videos) |
| `player-preload.js`, `preload.js` | Bridges between the pages and the main process |
| `sites-default/` | Default text files for the sidebar |
| `build/installer.nsh` | Installer extras (desktop shortcut question) |
| `fetch-binaries.ps1` | Downloads yt-dlp, ffmpeg, and Deno |
| `scripts/set-repo.js`, `.github/workflows/release.yml` | Automatic release build |

## Known limitations

- Windows only (64-bit).
- QuickWatch cuts the sections at keyframes, so the seam between two sections can repeat or skip a second or two. The speed it assumes is 4 MB/s until a real download has been measured. With QuickWatch on, each video needs a short size check (a few seconds) before it starts.
- The tracker list is built in and is not updated automatically. Third-party cookies and the Google Tag Manager are deliberately **not** blocked, because many sites stop working without them. The protection does not apply to YouTube (it would break sign-in and downloads).
- Google can change its sign-in or page structure at any time. Recommendations and comments are read from the YouTube page and may stop working until the code is adapted. Comments need an extra yt-dlp request and are sometimes unavailable.
- The allow-list blocks navigations and new tabs. It does not remove ads that are embedded directly inside a page.
- DRM-protected services (Widevine) are not supported.
- The installer is not code-signed, so Windows shows a SmartScreen warning.

## AI notice

This project was created with the help of an AI assistant (**Claude**, by Anthropic). The AI wrote most of the code, scripts, and documentation based on instructions from the author, who also tested the result. AI-generated code can contain mistakes, security issues, or behavior you do not expect. Please review the code yourself before relying on it, especially before using it with your own accounts. Pull requests and bug reports are welcome.

## Disclaimer

- **Legal use.** Downloading videos from YouTube or other services may violate their terms of service and may infringe copyright. Only download content you have the right to download, for example your own videos or content under a license that permits it. You alone are responsible for how you use this software.
- **No affiliation.** This project is not affiliated with, endorsed by, or sponsored by Google, YouTube, or any other service shown in it. All names and trademarks belong to their respective owners.
- **Account risk.** Using your account with automated tools such as yt-dlp can, in rare cases, lead to restrictions on that account. Consider using a secondary account.
- **No warranty.** The software is provided "as is", without warranty of any kind. The authors are not liable for any damage, data loss, account problems, or legal consequences resulting from its use. Use it at your own risk.
- **Third-party software.** The released installer bundles Electron, yt-dlp, ffmpeg, and Deno. They keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

This project is released under the **MIT License**. See [LICENSE](LICENSE).

<details>
<summary>Full license text</summary>

```
MIT License

Copyright (c) 2026 Edgar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>
