# 共修 sync server

A Cloudflare Worker with one Durable Object per room. The leader's app sends its player state; the server keeps the
latest one and passes it to every follower over WebSockets. Runs on the Workers **Free** plan (hard limits, no billing).

## Deploy

```sh
cd worker
npm install          # wrangler, once
npx wrangler login   # once: opens the browser to sign in to Cloudflare
npx wrangler deploy  # prints the address, e.g. https://sutra-sync.<your-subdomain>.workers.dev
```

Then put that address in `SYNC_DEFAULT` in `app.js` (共修 section). Until it is set, the 共修 button is hidden.
To try another server without a release, open the app once with `?sync=<address>` (`?sync=` clears it).

## Local test

```sh
npx wrangler dev --port 8787                           # in worker/
python3 -m http.server 8000                            # in the repo root
open 'http://localhost:8000/?sync=http://127.0.0.1:8787'
```

## Protection

- Only pages listed in `ALLOWED_ORIGINS` (wrangler.toml) can open or join rooms.
- Per IP: 5 new rooms and 30 joins a minute (`[[ratelimits]]`). Per connection: 40 messages per 10 s, 8 KB each.
- At most 30 followers per room. Followers can only listen; only the leader (random token, stored hashed) can send.
- The leader's state is checked field by field; anything else is dropped.
- Rooms end when the leader ends them (followers leave and pause), 3 minutes after the leader's connection drops, or after 3 hours; their storage is deleted. Followers are told when the leader drops out (`{t:'lead', on}`) and keep playing meanwhile.
- Nothing personal is stored: a room holds the hashed token, two timestamps and the last player state.

## Protocol

- `POST /room[?code=1234]` → `{room, token}`: the requested 4-digit code if no open room uses it, otherwise a random free one; WebSocket `/room/<code>` (follower) or `/room/<code>?lead=<token>` (leader).
- Leader sends `{t:'st', pid, seq?, skip, counts, rate, st: idle|play|pause|sit|done, si, n, off, cue, at}` on every change
  and every 20 s; `{t:'end'}` ends the room. Anyone may send `{t:'time', c}` (answered with the server clock) or `ping`.
- Server sends the last state on join, then each new one; `{t:'n', n}` (follower count) to the leader; `{t:'end'}`.

## 雲端同步 (beta): Google sign-in

Syncs only 常用 and 我的儀軌. Code: `src/prefs.js`. One Durable Object per Google account (keyed by Google's account id, `sub`) stores
the email, the two lists with per-item change times, and hashed session tokens. Nothing else (no IPs, no other settings).

Setup, once:

1. Google Cloud Console → APIs & Services → **OAuth consent screen**: External, app name 蘭老師持誦, scopes only `openid` and `email`, then **Publish app** (In production; no review is needed for these scopes).
2. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized redirect URIs: `https://palooza.github.io/sutra/` only (no JavaScript origins are needed for the redirect flow).
     For local testing use a separate client ID with `http://localhost:8000/`, never the production one.
3. Put the client ID (`….apps.googleusercontent.com`, not a secret) in `GOOGLE_CLIENT_ID` in `wrangler.toml`, then `npx wrangler deploy`.
   Until it is set, `/auth/config` answers 404 and the app hides 雲端同步. No client secret is used.

Protocol (all `POST`, JSON, from `ALLOWED_ORIGINS` only):

- `/auth/config` → `{client_id}`.
- `/auth/google {id_token, nonce}` → `{token, email}`. The ID token must be signed by Google (keys from `oauth2/v3/certs`, cached, refetched for an unknown `kid`), for this client id, issued in the last 5 minutes, not used before, with the app's nonce and a verified email. 10 per minute per IP.
- `/prefs {doc}` with `Authorization: Bearer <token>` → `{doc, email}`: the server merges the device's lists into the stored ones (newest change per item wins; deleted rituals are kept as tombstones) and returns the result. Tombstones older than ~13 months are dropped. 64 KB at most; `/prefs`, `/logout` and `/account/delete` together 60 per minute per IP.
- Sessions expire after 6 months without use. `/logout` ends this device's session; `/account/delete` deletes everything stored for the account and signs out every device.
