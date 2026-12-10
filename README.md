# 蘭老師儀軌 PWA

Static, offline-capable web app. No build step.

- `index.html`, `app.js`: library + player (hash routes: `#jiefu-zhou`, `#dabai-sangai`)
- `sw.js`: caches the app and every practice for offline use. Bump `VERSION` whenever any file changes.
- `practices.json`: list of practices and their files (the service worker precaches these)
- `data/<id>/manifest.json`: sections (prayer | chant), times in seconds, per-character caption timings
- `data/<id>/*.mp3`: 64 kb/s mono audio

Test locally: `python3 -m http.server 8000` in this folder, then open http://localhost:8000.
Phones need HTTPS (GitHub Pages) to install it and use it offline.
