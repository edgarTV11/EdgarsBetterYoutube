# Third-party software

The source code in this repository contains none of the programs below.
They are downloaded while building (`npm run fetch`, `npm install`) and are
bundled into the released installer. Each keeps its own license.

| Component | Used for | License | Source |
|---|---|---|---|
| Electron (Chromium, Node.js) | App shell / browser | MIT (plus Chromium licenses, shipped as `LICENSES.chromium.html`) | https://github.com/electron/electron |
| yt-dlp | Downloading videos | Unlicense | https://github.com/yt-dlp/yt-dlp |
| FFmpeg (LGPL build) | Merging video and audio streams | LGPL | https://ffmpeg.org, builds: https://github.com/yt-dlp/FFmpeg-Builds |
| Deno | JavaScript runtime needed by yt-dlp for YouTube | MIT | https://github.com/denoland/deno |
| electron-builder | Builds the Windows installer | MIT | https://github.com/electron-userland/electron-builder |
| ws | WebSocket client (browser sign-in) | MIT | https://github.com/websockets/ws |

FFmpeg is used unmodified as a separate executable (`ffmpeg.exe`). The exact
build that was bundled can be obtained from the FFmpeg-Builds link above; the
FFmpeg source code is available at https://ffmpeg.org/download.html.

"YouTube" is a trademark of Google LLC. This project is not affiliated with,
endorsed by, or sponsored by Google or YouTube.
