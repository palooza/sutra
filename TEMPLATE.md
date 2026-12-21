# One code, several apps

Each app is its own repo and its own site: a copy of the shared code plus its own content. Nothing is loaded from another app, and there is no build server.

- **Shared code** is the list in [engine.txt](engine.txt): the player, reader, ritual editor, calendar, counter, service worker and tools. Change it in the main app's repo only, then update the others.
- **An app's own files** are everything else: `app.config.js`, `practices.json`, `rituals.json`, `notes.json`, `data/`, `img/`, `icons/`, `t2s.js`, `version.js`, `tools/readings.json`, `tools/thangka_*.json`, `README.md`.

## Make a new app

```sh
pip install pillow opencc-python-reimplemented
python3 tools/new_app.py ../my-app --id myapp --name 我的持誦 --tagline 持誦練習 --icon icon.png
cd ../my-app && python3 -m http.server 8000
```

It starts with one short sample practice. 藏曆, 共修 and 雲端同步 are off. Then:

1. Fill in `app.config.js` and run `python3 tools/build_app.py`.
2. Add practices as described in [DEVELOPER.md](DEVELOPER.md) (caption timing: [tools/align](tools/align/README.md)), and remove `sample`. Publish a recording only with permission from whoever holds the rights, and credit it.
3. Run `python3 tools/build_assets.py` and `python3 tools/build_t2s.py`, raise the version in `version.js`, and publish the folder on any static host with HTTPS.

## Bring code updates to an app

From the main app's repo:

```sh
python3 tools/new_app.py ../my-app --update
```

It replaces the shared files, rebuilds the generated ones and raises the app's version. Commit the app's own changes first; anything edited by hand in a shared file there is overwritten.

## app.config.js

| Field | Meaning |
| --- | --- |
| `id` | Short name of the app, lower case. |
| `store`, `cache` | Prefixes for everything the app keeps on a phone (settings; offline files). Different for every app, so two apps on the same domain stay apart. **Never change them after release**: people would lose their settings and download everything again. |
| `name`, `shortName`?, `nameEn` | App name; name under the icon when it should be shorter; English name for `home.html` and `privacy.html` (may be empty). |
| `tagline`, `description`, `about` | Line under the title; install description; 關於 on the 說明 page. |
| `home`, `homeEn` | Introduction on `home.html`. |
| `contact` | `{label, url}` in the privacy policy; `mailto:` works. An empty `url` leaves the section out. |
| `privacyUpdated` | Date shown on the privacy policy. |
| `googleVerification` | Search Console tag, or empty. |
| `colors` | `bg` background, `glow` its lighter top, `line` borders, `gold` and `gold2` accents. |
| `tabs` | Tabs to show, from `fav` 常用, `all` 練習, `seq` 儀軌, `cal` 藏曆, `cnt` 計數. `all` is required. |
| `syncServer` | 共修 server ([worker/](worker/README.md) in the main repo); empty hides 共修. The app's origin must be in the server's `ALLOWED_ORIGINS`. |
| `cloud` | 雲端同步. Turn it on in one app per server only: the server keeps one list of 常用 and 我的儀軌 per Google account, so two apps would mix them. |
| `cats` | Order of the groups on the 練習 tab (`cat` in `practices.json`). |
| `editorGroups` | Groups in the ritual editor: `{name, ids, cat?}`. A practice in no `ids` goes to the group with its `cat`, otherwise to 其他. Empty: grouped by `cats`. |
| `sitImages` | Images offered for 打坐 (keys of `img/thangka.json`), the default first. |
