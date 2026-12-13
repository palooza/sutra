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
