# Developer notes

Static, offline-capable PWA. No build step, no framework, no external fonts or CDNs (system fonts only). Served as static files from the repo root; it works at a domain root or in a subfolder. The user-facing guide, with the address, is [README.md](README.md). This code is shared by several apps: what belongs to one app is in `app.config.js` and its content files, see [TEMPLATE.md](TEMPLATE.md).

## Run locally

```sh
python3 -m http.server 8000   # in the repo root, then open http://localhost:8000
```

Phones need HTTPS (GitHub Pages) to install the app and use it offline. Add `?debug` to the URL to expose `window.__paw` (state, settings, audio element) for Playwright tests.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Markup and CSS for every screen (home tabs 常用 / 練習 / 儀軌 / 藏曆 / 計數, player, reader, ritual editor). |
| `app.js` | All app logic: library, player, reader, ritual playlists, Tibetan calendar UI, settings, service-worker status. |
| `counter.js` | The 計數 tab: tap counter whose points trace a figure per round (figures are stroke groups in unit coordinates; points are spread over them by length). State lives in the settings record as `cn` (count), `cgoal` (21 or 108), `cpat` ('' takes turns, or a figure id). |
| 共修 (app.js) | Group practice: a leader's player drives followers' players in real time through the sync server in `worker/` (Cloudflare Worker + Durable Object, see [worker/README.md](worker/README.md)). Followers adopt the leader's counts, skips and speed in memory only (never saved), jump when more than 0.25 s off and otherwise close the gap by playing up to 4% faster or slower (iPhone/iPad: never change the rate, jump only past 0.12 s, at most every 3 s, aiming ahead by the measured jump delay; positions are the median of 5 readings) (checked 5 times a second against the leader's position on the shared server clock; tested to stay within ~10 ms), and their own controls are off. Room codes are 4 digits, never shared by two open rooms; the leader may pick one (a busy one is replaced by a free one). When the leader ends 共修, followers leave and pause; if the leader's connection drops, followers keep playing and the room ends after 3 minutes. `syncServer` in `app.config.js` holds the server address; the 共修 button is hidden while it is empty and in bundled builds. |
| 雲端同步 (app.js, beta) | Optional Google sign-in in ⚙ 設定 that syncs only 常用 (`favs`) and 我的儀軌 (`seqs`) through the same Worker (`worker/src/prefs.js`, one Durable Object per Google account). Sign-in is a full-page redirect to Google (`response_type=id_token`, `openid email`, nonce + state); the Worker verifies the ID token with Google's keys and returns its own session token. `paw:cloud` holds the token, email and per-item change times; merging is newest-change-wins per item, with tombstones for deleted rituals. Sync: pull on open and on return to the foreground, push 4 s after a change and at once when the app is hidden. Shown only when the server answers `/auth/config` (its `GOOGLE_CLIENT_ID` is set), hidden in bundled builds. |
| `sw.js` | Service worker. The shell (html, js, json, practice manifests) is cached per version and downloaded again on each update. Large files (audio, images, sounds, icons) live in a `media` cache that survives updates, keyed by the content hash in `assets.json`: an update downloads only files whose hash changed (checked after download) and drops ones no longer listed. A file missing from `assets.json` falls back to the per-version cache. HD recordings are not precached: they are cached in a separate `hd` cache (kept across updates) the first time they are played. |
| `assets.json` | Content hash of every `data/*/*.mp3`, `img/thangka/*.jpg`, `sounds/*.mp3`, `icons/*.png`. **Run `python3 tools/build_assets.py` after adding or changing any of them**; CI fails when it is out of date. |
| `practices.json` | List of practices: `{id, title, subtitle, kind?, img?, files[]}`. `kind: "text"` marks a reading-only practice. `files` are fetched from `data/<id>/` and precached. |
| `rituals.json` | Built-in 儀軌 playlists: `{id, title, subtitle, items[]}`; an item is `{k, p}` (practice id) or `{k, t}` (text-only step, skipped in playback). `k` is a unique key within the ritual. |
| `app.config.js` | This app's name, texts, colours, tabs, practice groups, servers and storage prefix. Run `python3 tools/build_app.py` after changing it (CI checks): it rewrites the marked parts of `index.html`, and `manifest.webmanifest`, `home.html` and `privacy.html` whole. Fields: [TEMPLATE.md](TEMPLATE.md). |
| `editorGroups` (app.config.js) | Groups and orders 加入練習 in the ritual editor (發心・懺悔, 聖號, 心咒 佛→菩薩→佛母→上師, 修法, 其他, 迴向). Add a new practice's id there; unlisted ones fall back by `cat`. In the player, each ritual item and each of its sections has a 本次播放 checkbox at the far right (✓ plays, ✕ skipped); ▶ before a title is the only start-from-here control; item headers fold their sections (folded by default) (sessionStorage `paw:skip:<seq id>`, cleared on returning home). |
| `data/<id>/manifest.json` | One practice: sections, timings, captions (see below). |
| `data/<id>/*.mp3` | 64 kb/s mono audio. One continuous file per recording; sections are time offsets, never cut clips. |
| `data/<id>/*.<hash>.m4a` | HD version of each recording: AAC 160 kb/s mono, 44.1 kHz, cut from the source at exactly the same start and length as the MP3, so every timing applies unchanged. Named in the manifest's `hd` map; the hash in the name changes with the content, so a re-encoded file is downloaded again. |
| `t2s.js` | Generated Traditional → Simplified character map for the 繁／简 toggle. |
| `lib/tibetan-date.js` | Vendored Tibetan calendar calculator (Phugpa). |
| `lib/tib-days.js` | Special days: 修持日, 薈供日, festivals, 龍王食子 宜／不宜 tables. |
| `tools/build_t2s.py` | Rebuilds `t2s.js`. |
| `tools/build_reading.py` | Builds the text-only practices listed in `tools/readings.json` from the `texts/` folder. |
| `tools/new_app.py`, `engine.txt` | Make another app from the shared code, or update its shared code. See [TEMPLATE.md](TEMPLATE.md). |
| `tools/level_audio.py` | Reports the loudness of every recorded section. Given `data/<id>/audio.mp3=<source.wav>@<start s>`, rebuilds that recording from the original WAV with quiet sections (祈請, 開示) raised to -24 LUFS and HD at the same levels, encoded once. Never level from the MP3 or HD file: a second compression after a 10-20 dB boost sounds rough. |
| `tools/align/` | Caption alignment toolkit: forced alignment of the known text on letter posteriors (sung, spoken, fast), and a repetition finder for mantras. See [tools/align/README.md](tools/align/README.md). |
| `img/thangka/<key>.jpg`, `<key>-h.jpg` | Deity images: full (trimmed, ≤ 1100 px) shown in the player's 佛像 view, and 160 px head crop for the round practice icon. A practice picks one with `img` in `practices.json`. Precached. |
| `img/thangka.json` | Title, credit and source URL per image (shown when the image is enlarged). Generated. |
| `tools/fetch_thangka.py`, `tools/build_thangka.py` | Download the source scans (run on a home connection: Wikimedia rate-limits and the NPM IIIF server refuses cloud hosts), then trim, tone and crop them using `tools/thangka_sources.json` and `tools/thangka_heads.json`. |
| `home.html`, `privacy.html` | Plain public pages for the Google OAuth consent screen (app home page and privacy policy, Chinese + English). Not part of the app shell. Generated: edit `tools/templates/` instead. |
| `icons/`, `manifest.webmanifest` | Install icons and web app manifest. |

## Practice manifests

Audio practice (`data/<id>/manifest.json`):

```jsonc
{
  "id": "molizhi", "title": "摩利支天法", "subtitle": "…",
  "files": { "a": "audio.mp3" },          // file key -> file name; a section's "file" picks one (default first)
  "hd": { "a": "audio.1a2b3c4d.m4a" },  // optional: HD file per file key, used when HD is on for this practice or ritual
  "dur": 233.0,
  "sections": [
    { "id": "qq", "kind": "prayer", "label": "祈請文 × 3", "text": "…",
      "start": 0.0, "end": 21.69, "timing": [0.35, 0.36, …] },     // one onset per caption character
    { "id": "xin", "kind": "chant", "label": "摩利支天心咒", "text": "嗡阿題第亞 麻利紀梭哈",
      "start": 154.66, "end": 222.01,
      "cuts": [154.66, 157.67, …],          // start of each recorded repetition
      "timing": [[…], […], …],             // per repetition, one onset per character
      "count": 21 }                          // optional default count when it differs from cuts.length
  ]
}
```

A chant section with `"free": true` is 盡力念誦: recited too fast to follow or count. Its text is shown whole with no colouring, the beads and counter do not step, the bar runs once over the whole section, the recording plays through once and its count cannot be set.

Chant playback rule: the last recorded repetition usually ends with a long closing song, so it is always played as the final repetition. For a count of N, the player loops repetitions 1 … K-1 in order for N-1 times, then plays repetition K. Latin syllables such as `ra` are a single caption token.

Text-only practice (`kind: "text"`): sections are `{id, kind: prayer|chant|note, label, text, count}` with no timings. A seed syllable that the source shows as a Tibetan glyph is written `{om}` in the text and shown as the source's own glyph image `img/syl/om.png` (a mask in the text colour). A line that is only `{fig:name}` shows the visualization diagram `img/viz/name.jpg` as a folded 觀想示意圖 ▸ that opens to a small picture, which enlarges on a tap (≤ 1080 px wide; run `tools/build_assets.py` after adding one). Generate them with `tools/build_reading.py` from `texts/rituals/*.txt` blocks headed `# prayer: label × N`, `# chant: label × N`, `# note: label`. A chant without `× N` defaults to 3. A text-only practice opens in the player: each section is one step in the caption card (▶ / ⏭ next, ⏮ back, 共修 follows the leader's step); 引導閱讀 › opens the reader for that section. 全文閱讀 / 字幕畫面 (top right) switch between that and the whole-text reader; the choice is kept in settings (`tview`), and 共修 followers always get the caption screen. `{fig:}` pictures are folded (觀想示意圖 ▸) until tapped.

Partly recorded practice: an audio manifest may also hold text-only sections (`{id, kind, label, text, count}` with no `file`). The player turns each run of them into one reading step: a run of notes only (提示, 觀想) is shown in the player with a 繼續播放 button; any other run opens in the reader as `#<id>~<first>-<last>` (section indexes) and returns to the player when done. Fill them in from the full ritual text with `python3 tools/merge_text.py <id> texts/rituals/<file>.txt`: blocks whose label matches a recorded section keep the recording, the rest are inserted in order as text-only sections.

打坐 (sit) section: `{id, kind: "sit", label, text: "", count}` with `count` in minutes (0 = 不定時, tap to end). It has no audio of its own: the player pauses the ritual audio there (it stays loaded, so 迴向 starts at once) (like a reading step, after a 0.8 s silence in the rendered plan), plays `sounds/bell1.mp3` on a second audio element (`SAUD`, unlocked on the first tap), and for a timed sit builds one MP3 in the browser (bell1 + `sounds/silence.mp3`, one 26-byte MPEG-2 frame, repeated up to the chosen time + `sounds/bell3.mp3`), so the end bell rings on time with the screen locked. The time shown is wall-clock (`Date.now()`); if the audio was interrupted, the end bell rings as soon as the page runs again. Open sits loop a minute of silence to keep the app alive. The sounds are synthesized by `tools/make_bell.py`. A practice may reuse another practice's recording with `"files": {"a": "../<other>/audio.mp3"}` (`siwuliang`, `liuzi-changdiao`, `dazuo-huixiang`).

## User settings

One `localStorage` record, `paw:settings` (`v: 2`): script (繁/简), caption mode, current tab, favourites and order, per-practice counts (`counts[practice][section]`, stored only when different from the default), user rituals (`seqs[]`, ids start with `u`; counts under `counts['seq:<id>']`), reading mode and speed, keep-screen-on. Unknown practice ids are pruned on load. Changing a practice's id or section ids resets users' saved counts for it.

## Playback

- Foreground playback uses Web Audio scheduling with short crossfades at chant loop points.
- For lock-screen playback, the whole plan is rendered with `OfflineAudioContext` (32 kHz, or 22.05 kHz past 15 min) into a WAV blob played by one `<audio>` element, with Media Session metadata and prev/next/seek handlers. Plans longer than 45 min fall back to live Web Audio.
- A Screen Wake Lock is held while playing (toggle ☀ 螢幕常亮, on by default).
- HD (player toggle, per practice or ritual, stored in `G.hd`): plays the manifest's `hd` files instead, decodes and renders at a higher rate (44.1 kHz render up to 15 min, 32 kHz up to 40 min; plans past 40 min use the same rates as standard). The files download only when HD is turned on; offline without them, the player falls back to standard. Hidden in bundled builds (`self.BUNDLED`).

## Releasing a change

1. Edit files. If you add a practice, add it to `practices.json` (and to `rituals.json` if it belongs in a built-in ritual).
2. If any Chinese text changed (UI, practices, manifests, `lib/tib-days.js`), rebuild the Simplified map:
   ```sh
   pip install opencc-python-reimplemented
   python3 tools/build_t2s.py
   ```
3. **Bump `self.APP_VERSION` in `version.js`** (YYYY.MM.DD.n) on every change to any file. The ↻ check reads version.js from the network and registers `sw.js?v=<new version>`, so phones (iOS Safari included) install the new files and then show the red dot on ↻.
4. Test locally, then push to `main`. GitHub Pages redeploys within a minute or two.

More than one person (and agent) pushes to `main`: fetch and rebase before pushing. `version.js` is the usual conflict; take the higher number and bump once more.

## Audio pipeline (outside this repo)

Source recordings are GarageBand exports (Share → Export Song to Disk, WAVE). Short practices arrive pre-split as `<name>_prayer.wav` and `<name>_chanting_<count>.wav`; whole rituals arrive as one WAV. The working folder with sources and scripts lives on the maintainer's Mac (`~/mantra_paw`: `audio/`, `texts/`, `prototype/pipeline/`).

Per recording:

1. Convert to mono and encode as 64 kb/s MP3 (`ffmpeg -ac 1 -b:a 64k`). For HD, cut the same span from the source (mono mix), encode AAC 160 kb/s (`afconvert -f m4af -d aac -b 160000 -q 127`), name it `<stem>.<sha1[:8]>.m4a` and add it to the manifest's `hd`. Check alignment by cross-correlating the decoded HD file with the source (lag 0, same sample count as the decoded MP3).
2. Transcribe prayers with faster-whisper large-v3 (no initial prompt), then match to the reference text by pinyin to place each character. Whisper hallucinates on mantras, so mantra captions come from the known text plus onset detection.
3. Find chant repetitions by MFCC/chroma autocorrelation and template matching (`pipeline/common.py`, `make_<id>.py`); re-cut long chant blocks with DTW against a median repetition (`pipeline/realign.py`). If a melody alternates over two repetitions, the period finder can lock onto two reps: check the autocorrelation at half the period. A second check that does not depend on the melody: count syllable nuclei (energy peaks) per repetition and compare with the number of syllables in the text; about twice as many means each cut holds two repetitions (金剛薩埵心咒 and the short 六字大明咒 were cut one per breath, but the teacher recites twice per breath).
4. Write `data/<id>/manifest.json`, add the practice to `practices.json`, run `tools/build_t2s.py`, bump `version.js`.
5. Run `python3 tools/level_audio.py`; for each recording it marks as needing leveling, run it again with `data/<id>/audio.mp3=<source.wav>@<start s>`. Then `python3 tools/build_assets.py`.

A recording that is too fast is slowed in the file itself, never with a per-practice speed (the speed setting is one value for the whole app, rituals and 共修): stretch it with the pitch kept (`rubberband -3 --time 1/<speed>`) from the original WAV, after leveling, encode MP3 and HD again, and multiply every time in the manifests that use it (`dur`, `start`, `end`, `cuts`, `timing`, `loopStart`) by 1/<speed>. 煨桑 (and 四無量心, which reuses its file) is at 0.85× of the original.

Texts use Traditional Chinese. Rare mantra characters are replaced with common characters or short Latin syllables (e.g. 唵 → 嗡, svaha → 梭哈, RA → ra).
