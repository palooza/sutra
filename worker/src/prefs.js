// 雲端同步 (beta): a person signs in with Google once; their 常用 and 我的儀軌 are kept in one Durable Object per
// Google account, so every device they sign in on gets the same lists. Only these two lists are stored, with the
// account's email (shown back to them) and hashed session tokens. 刪除雲端資料 deletes all of it.
import { DurableObject } from 'cloudflare:workers';

const GOOGLE_ISS = ['accounts.google.com', 'https://accounts.google.com'];
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const MAX_DOC = 64 * 1024, MAX_SESS = 20, SESS_IDLE = 180 * 864e5, TOMB_MS = 400 * 864e5; // a device unused for 6 months signs in again; tombstones are dropped after ~13 months

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const b64json = s => JSON.parse(new TextDecoder().decode(b64u(s)));

// ---------- Google ID token (a JWT signed with one of Google's rotating keys) ----------
let JWKS = null, JWKS_EXP = 0, JWKS_TRY = 0;
async function googleKey(kid, fetcher = fetch) {
  const now = Date.now();
  const find = () => JWKS && JWKS.find(k => k.kid === kid && k.kty === 'RSA');
  if (find() && now < JWKS_EXP) return find();
  if (now - JWKS_TRY > 30e3 || !JWKS || now >= JWKS_EXP) { // Google rotates keys; fetch again when one is unknown (at most every 30 s)
    JWKS_TRY = now;
    const r = await fetcher(JWKS_URL);
    if (r.ok) {
      const age = +((r.headers.get('Cache-Control') || '').match(/max-age=(\d+)/) || [])[1] || 3600;
      JWKS = ((await r.json()).keys || []); JWKS_EXP = now + Math.min(age, 86400) * 1000;
    }
  }
  return find() || null;
}
// -> {sub, email} or a reason string
export async function verifyGoogle(tok, opts = {}) { try { return await verify(tok, opts) } catch (e) { return 'bad token' } }
async function verify(tok, { clientId, nonce, now = Date.now(), fetcher } = {}) {
  if (!clientId) return 'not configured';
  if (typeof tok !== 'string' || tok.length > 4096) return 'bad token';
  const p = tok.split('.'); if (p.length !== 3) return 'bad token';
  let h, c; try { h = b64json(p[0]); c = b64json(p[1]) } catch (e) { return 'bad token' }
  if (!obj(h) || !obj(c)) return 'bad token';
  if (h.alg !== 'RS256' || typeof h.kid !== 'string') return 'bad alg';
  const jwk = await googleKey(h.kid, fetcher); if (!jwk) return 'unknown key';
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  let sig; try { sig = b64u(p[2]) } catch (e) { return 'bad token' }
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(p[0] + '.' + p[1])))) return 'bad signature';
  const t = now / 1000;
  if (!GOOGLE_ISS.includes(c.iss)) return 'bad issuer';
  if (c.aud !== clientId || (c.azp && c.azp !== clientId)) return 'bad audience';
  if (!(c.exp > t - 60) || !(c.iat < t + 60) || !(c.iat > t - 300)) return 'expired'; // only a token issued in the last 5 minutes (and each is accepted once: Account.login)
  if (typeof nonce !== 'string' || !/^[\w-]{16,64}$/.test(nonce) || c.nonce !== nonce) return 'bad nonce';
  if (c.email_verified !== true || typeof c.email !== 'string' || c.email.length > 254) return 'email not verified';
  if (typeof c.sub !== 'string' || !/^\d{1,64}$/.test(c.sub)) return 'bad subject';
  return { sub: c.sub, email: c.email.toLowerCase() };
}

// ---------- the synced document ----------
// f:  {favId: [on 0|1, time]}       one entry per 常用 item ever added (removed ones stay with on=0)
// fo: [favId...], ft: time           the 常用 order, and when it last changed
// s:  {seqId: {t, title, items}}     我的儀軌, each with the time it last changed; items are {k, p}
// sd: {seqId: time}                  deleted 我的儀軌 (so another device does not bring them back)
const FAV = /^(seq:)?[\w~-]{1,70}$/, SEQ = /^u[0-9a-z]{4,40}$/, IK = /^[0-9a-z]{1,40}$/, PRAC = /^[\w~-]{1,70}$/;
const SAFE = k => !(k in Object.prototype); // no __proto__, constructor, toString… as keys
const isT = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
// keep only well-formed fields; times from the future are cut to now (a wrong clock can't win forever)
export function cleanDoc(d, now = Date.now()) {
  const max = now + 5 * 60e3, cap = v => Math.min(v, now), old = now - TOMB_MS;
  const out = { f: {}, fo: [], ft: 0, s: {}, sd: {} };
  if (!obj(d)) return out;
  if (obj(d.f)) for (const [k, v] of Object.entries(d.f).slice(0, 1000)) if (SAFE(k) && FAV.test(k) && Array.isArray(v) && (v[0] === 1 || (v[0] === 0 && v[1] > old)) && isT(v[1], max)) out.f[k] = [v[0], cap(v[1])];
  if (Array.isArray(d.fo)) out.fo = [...new Set(d.fo.filter(k => typeof k === 'string' && FAV.test(k)))].slice(0, 500);
  if (isT(d.ft, max)) out.ft = cap(d.ft);
  if (obj(d.s)) for (const [k, q] of Object.entries(d.s).slice(0, 300)) {
    if (!SAFE(k) || !SEQ.test(k) || !obj(q) || !isT(q.t, max) || !Array.isArray(q.items)) continue;
    const items = q.items.slice(0, 300).filter(it => obj(it) && typeof it.k === 'string' && IK.test(it.k) && typeof it.p === 'string' && PRAC.test(it.p)).map(it => ({ k: it.k, p: it.p }));
    out.s[k] = { t: cap(q.t), title: String(q.title || '我的儀軌').slice(0, 80), items };
  }
  if (obj(d.sd)) for (const [k, v] of Object.entries(d.sd).slice(0, 1000)) if (SAFE(k) && SEQ.test(k) && isT(v, max) && v > old) out.sd[k] = cap(v);
  return out;
}
// newest change wins, item by item (the app has the same function)
export function mergeDoc(a, b) {
  const out = { f: {}, fo: [], ft: 0, s: {}, sd: {} };
  for (const k of new Set([...Object.keys(a.f), ...Object.keys(b.f)])) { const x = a.f[k], y = b.f[k]; out.f[k] = !x ? y : !y ? x : y[1] > x[1] ? y : x }
  const o = b.ft > a.ft ? b : a; out.fo = o.fo; out.ft = o.ft;
  for (const k of new Set([...Object.keys(a.s), ...Object.keys(b.s), ...Object.keys(a.sd), ...Object.keys(b.sd)])) {
    const x = a.s[k], y = b.s[k], q = !x ? y : !y ? x : y.t > x.t ? y : x, del = Math.max(a.sd[k] || 0, b.sd[k] || 0);
    if (del && (!q || del >= q.t)) out.sd[k] = del; else if (q) out.s[k] = q;
  }
  return out;
}

// ---------- one Durable Object per Google account ----------
export class Account extends DurableObject {
  async login(sub, email, tokHash) { // -> a new session secret (stored hashed), or null if this ID token was used already
    const st = this.ctx.storage, now = Date.now();
    const seen = ((await st.get('seen')) || []).filter(x => now - x.at < 10 * 60e3);
    if (seen.some(x => x.h === tokHash)) return null;
    seen.push({ h: tokHash, at: now }); await st.put('seen', seen.slice(-50));
    const meta = (await st.get('meta')) || { sub, created: now };
    meta.email = email; meta.sub = sub;
    const sess = ((await st.get('sess')) || []).filter(s => now - s.used < SESS_IDLE).slice(-(MAX_SESS - 1));
    const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
    sess.push({ h: await sha(secret), used: now });
    await st.put({ meta, sess });
    return secret;
  }
  async session(secret) { // -> the session list with this one marked used, or null
    if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) return null;
    const now = Date.now(), h = await sha(secret), sess = (await this.ctx.storage.get('sess')) || [];
    const s = sess.find(x => x.h === h && now - x.used < SESS_IDLE); if (!s) return null;
    if (now - s.used > 864e5) { s.used = now; await this.ctx.storage.put('sess', sess) }
    return sess;
  }
  async sync(secret, doc) { // merge the device's lists with the stored ones; -> {doc, email} or null
    if (!(await this.session(secret))) return null;
    const st = this.ctx.storage, meta = await st.get('meta');
    const merged = mergeDoc(cleanDoc(await st.get('doc')), cleanDoc(doc));
    if (JSON.stringify(merged).length > MAX_DOC) return { error: 'too big' };
    await st.put('doc', merged);
    return { doc: merged, email: meta ? meta.email : '' };
  }
  async logout(secret) {
    const sess = await this.session(secret); if (!sess) return false;
    const h = await sha(secret); await this.ctx.storage.put('sess', sess.filter(x => x.h !== h)); return true;
  }
  async wipe(secret) { // 刪除雲端資料: everything this account stored, and every device's sign-in
    if (!(await this.session(secret))) return false;
    await this.ctx.storage.deleteAll(); return true;
  }
}

// ---------- HTTP: POST /auth/config, /auth/google, /prefs, /logout, /account/delete ----------
export async function handlePrefs(req, env, url, json, ip) {
  const p = url.pathname;
  if (req.method !== 'POST' || !['/auth/config', '/auth/google', '/prefs', '/logout', '/account/delete'].includes(p)) return null;
  if (!env.ACCOUNTS || !env.GOOGLE_CLIENT_ID) return json({ error: 'not configured' }, 404);
  if (+(req.headers.get('Content-Length') || 0) > MAX_DOC + 4096) return json({ error: 'too big' }, 413);
  if (p !== '/auth/config' && env.PREFS_LIMIT && !(await env.PREFS_LIMIT.limit({ key: ip })).success) return json({ error: 'busy' }, 429);
  if (p === '/auth/config') return json({ client_id: env.GOOGLE_CLIENT_ID }); // the app shows 雲端同步 only when this answers
  const text = await req.text(); if (text.length > MAX_DOC + 4096) return json({ error: 'too big' }, 413);
  let body; try { body = JSON.parse(text || '{}') } catch (e) { return json({ error: 'bad request' }, 400) }
  if (!obj(body)) return json({ error: 'bad request' }, 400);
  if (p === '/auth/google') {
    if (env.AUTH_LIMIT && !(await env.AUTH_LIMIT.limit({ key: ip })).success) return json({ error: 'busy' }, 429);
    const who = await verifyGoogle(body.id_token, { clientId: env.GOOGLE_CLIENT_ID, nonce: body.nonce });
    if (typeof who === 'string') return json({ error: who }, 401);
    const id = env.ACCOUNTS.idFromName('google:' + who.sub);
    const secret = await env.ACCOUNTS.get(id).login(who.sub, who.email, await sha(body.id_token));
    if (!secret) return json({ error: 'used token' }, 401);
    return json({ token: id.toString() + '.' + secret, email: who.email });
  }
  // the rest need a session: "Bearer <account id>.<secret>"
  const m = (req.headers.get('Authorization') || '').match(/^Bearer ([0-9a-f]{64})\.([0-9a-f]{64})$/);
  if (!m) return json({ error: 'signed out' }, 401);
  let id; try { id = env.ACCOUNTS.idFromString(m[1]) } catch (e) { return json({ error: 'signed out' }, 401) }
  const acct = env.ACCOUNTS.get(id);
  if (p === '/prefs') {
    const r = await acct.sync(m[2], body.doc);
    if (!r) return json({ error: 'signed out' }, 401);
    return r.error ? json(r, 413) : json(r);
  }
  const ok = p === '/logout' ? await acct.logout(m[2]) : await acct.wipe(m[2]);
  return ok ? json({ ok: true }) : json({ error: 'signed out' }, 401);
}
