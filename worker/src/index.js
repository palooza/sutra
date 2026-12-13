// 共修 sync server (and 雲端同步 in prefs.js). One Durable Object per room: the leader's device sends the player state, the server keeps the
// latest one and passes it to every follower. Nothing personal is stored: a room holds a hashed leader token, two
// timestamps and the last player state, and is deleted when it ends, after 10 idle minutes, or after 3 hours.
import { DurableObject } from 'cloudflare:workers';
import { handlePrefs } from './prefs.js';
export { Account } from './prefs.js';

const CODE = /^\d{4}$/; // 4-digit room code: easy to read aloud and type
const MAX_PEERS = 30, IDLE_MS = 3 * 60e3, MAX_MS = 3 * 3600e3, MAX_MSG = 8192, MSG_WIN = 10e3, MSG_MAX = 40;

const rand = n => { const b = crypto.getRandomValues(new Uint8Array(n)); return b };
const newCode = () => { for (;;) { const x = new Uint16Array(rand(2).buffer)[0]; if (x < 60000) return String(x % 10000).padStart(4, '0') } }; // unbiased 0000–9999
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    const okOrigin = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(origin);
    const cors = okOrigin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
    if (url.pathname === '/') return new Response('ok');
    if (!okOrigin) return new Response('forbidden', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    const ip = req.headers.get('CF-Connecting-IP') || '?';

    if (url.pathname === '/room' && req.method === 'POST') {
      if (env.CREATE_LIMIT && !(await env.CREATE_LIMIT.limit({ key: ip })).success) return json({ error: 'busy' }, 429);
      const want = url.searchParams.get('code');
      for (let i = 0; i < 40; i++) { // the leader's own number if free; a code in use (an open room) is never handed out twice
        const room = i === 0 && want && CODE.test(want) ? want : newCode(), token = await env.ROOMS.get(env.ROOMS.idFromName(room)).create();
        if (token) return json({ room, token });
      }
      return json({ error: 'busy' }, 503);
    }
    const pr = await handlePrefs(req, env, url, json, ip); // 雲端同步 (beta)
    if (pr) return pr;
    const m = url.pathname.match(/^\/room\/(\d{4})$/);
    if (m && req.headers.get('Upgrade') === 'websocket') {
      if (!CODE.test(m[1])) return json({ error: 'no room' }, 404);
      if (env.JOIN_LIMIT && !(await env.JOIN_LIMIT.limit({ key: ip })).success) return json({ error: 'busy' }, 429);
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    return json({ error: 'not found' }, 404);
  }
};

// ---------- the player state a leader may send: only these fields, only these shapes ----------
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isStr = (v, max, re) => typeof v === 'string' && v.length <= max && (!re || re.test(v));
const ID = /^[\w-]{1,60}$/, PID = /^(seq:)?[\w~-]{1,70}$/, KEY = /^[\w:/~-]{1,80}$/;
const STATES = ['idle', 'play', 'pause', 'sit', 'done'];
function cleanState(d, now) {
  if (!isStr(d.pid, 80) || (d.pid && !PID.test(d.pid)) || !STATES.includes(d.st)) return null;
  if (!isInt(d.si, -1, 5000) || !isInt(d.n, 0, 100000) || !isNum(d.off, 0, 1e6) || !isInt(d.cue, -1, 5000) || !isNum(d.rate, 0.25, 4)) return null;
  if (!Array.isArray(d.skip) || d.skip.length > 300 || !d.skip.every(s => isStr(s, 80, KEY))) return null;
  if (!d.counts || typeof d.counts !== 'object' || Array.isArray(d.counts)) return null;
  const ce = Object.entries(d.counts);
  if (ce.length > 300 || !ce.every(([k, v]) => KEY.test(k) && isInt(v, 0, 100000))) return null;
  const out = { t: 'st', pid: d.pid, st: d.st, si: d.si, n: d.n, off: d.off, cue: d.cue, rate: d.rate, skip: d.skip, counts: Object.fromEntries(ce),
    at: isNum(d.at, now - 10e3, now + 10e3) ? d.at : now };
  if (d.seq != null) { // a ritual of the leader's own: followers don't have it
    const q = d.seq;
    if (!q || typeof q !== 'object' || !isStr(q.title, 80) || !Array.isArray(q.items) || q.items.length > 120) return null;
    const items = [];
    for (const it of q.items) {
      if (!it || !isStr(it.k, 40, ID)) return null;
      if (it.p != null) { if (!isStr(it.p, 60, ID)) return null; items.push({ k: it.k, p: it.p }) }
      else if (it.t != null) { if (!isStr(it.t, 80)) return null; items.push({ k: it.k, t: it.t }) }
      else return null;
    }
    out.seq = { title: q.title, items };
  }
  return out;
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.last = null; this.saved = 0; this.active = 0; // the latest state, kept in memory; written to storage now and then
  }
  async create() { // -> leader token, or null when this code is taken
    if (await this.ctx.storage.get('meta')) return null;
    const token = hex(rand(16)), now = Date.now();
    await this.ctx.storage.put({ meta: { th: await sha(token), created: now }, active: now });
    await this.ctx.storage.setAlarm(now + IDLE_MS);
    return token;
  }
  async fetch(req) {
    const meta = await this.ctx.storage.get('meta');
    if (!meta) return new Response('no room', { status: 404 });
    const now = Date.now();
    if (now - meta.created > MAX_MS) { await this.end(); return new Response('ended', { status: 410 }) }
    const tok = new URL(req.url).searchParams.get('lead');
    const lead = !!tok;
    if (lead && (await sha(tok)) !== meta.th) return new Response('forbidden', { status: 403 });
    if (!lead && this.ctx.getWebSockets('fol').length >= MAX_PEERS) return new Response('full', { status: 429 });
    if (lead) for (const w of this.ctx.getWebSockets('lead')) { try { w.close(4001, 'replaced') } catch (e) {} } // the leader reconnected
    if (lead) this.toFollowers('{"t":"lead","on":true}');
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [lead ? 'lead' : 'fol']);
    server.serializeAttachment({ lead, w: now, n: 0 });
    // a bare "ping" is answered without waking the room (keeps the connection open through idle proxies)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    await this.touch(now);
    const last = await this.lastState();
    if (last) server.send(last);
    this.sendCount();
    return new Response(null, { status: 101, webSocket: client });
  }
  async lastState() { return this.last || (this.last = (await this.ctx.storage.get('last')) || null) }
  async touch(now, force) { // remember activity (in memory; in storage at most once a minute)
    this.active = now;
    if (force || now - this.saved > 60e3) { this.saved = now; await this.ctx.storage.put(this.last ? { active: now, last: this.last } : { active: now }) }
  }
  toFollowers(msg) { for (const w of this.ctx.getWebSockets('fol')) { try { w.send(msg) } catch (e) {} } }
  sendCount() {
    const n = this.ctx.getWebSockets('fol').filter(w => w.readyState === 1).length, msg = JSON.stringify({ t: 'n', n });
    for (const w of this.ctx.getWebSockets('lead')) { try { w.send(msg) } catch (e) {} }
  }
  async webSocketMessage(ws, msg) {
    const now = Date.now(), a = ws.deserializeAttachment() || { lead: false, w: now, n: 0 };
    if (typeof msg !== 'string' || msg.length > MAX_MSG) return ws.close(1009, 'too big');
    if (now - a.w > MSG_WIN) { a.w = now; a.n = 0 }
    if (++a.n > MSG_MAX) return ws.close(4008, 'too many');
    ws.serializeAttachment(a);
    let d; try { d = JSON.parse(msg) } catch (e) { return ws.close(1003, 'bad') }
    if (!d || typeof d !== 'object') return ws.close(1003, 'bad');
    if (d.t === 'time' && isNum(d.c, 0, 1e15)) return ws.send(JSON.stringify({ t: 'time', c: d.c, s: now })); // clock sync
    if (!a.lead) return; // followers only listen
    if (d.t === 'st') {
      const s = cleanState(d, now); if (!s) return;
      const prev = this.last && JSON.parse(this.last), out = JSON.stringify(s);
      this.last = out;
      // write through on a real change (not a heartbeat), so a room woken from hibernation still has it
      await this.touch(now, !prev || prev.pid !== s.pid || prev.st !== s.st || prev.si !== s.si || prev.cue !== s.cue);
      for (const w of this.ctx.getWebSockets('fol')) { try { w.send(out) } catch (e) {} }
    } else if (d.t === 'end') {
      for (const w of this.ctx.getWebSockets('fol')) { try { w.send('{"t":"end"}') } catch (e) {} }
      await this.end();
    }
  }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye') } catch (e) {} await this.gone(ws) }
  async webSocketError(ws) { try { ws.close(1011, 'error') } catch (e) {} await this.gone(ws) }
  async gone(ws) { // the leader dropped out: followers keep playing; the room ends if the leader isn't back in IDLE_MS
    this.sendCount();
    const a = ws.deserializeAttachment();
    if (!a || !a.lead || this.ctx.getWebSockets('lead').some(w => w !== ws && w.readyState === 1)) return;
    if (!(await this.ctx.storage.get('meta'))) return;
    this.toFollowers('{"t":"lead","on":false}');
    const now = Date.now(); await this.touch(now, true); await this.ctx.storage.setAlarm(now + IDLE_MS);
  }
  async alarm() {
    const meta = await this.ctx.storage.get('meta'); if (!meta) return;
    const now = Date.now(), active = Math.max(this.active, (await this.ctx.storage.get('active')) || 0);
    const busy = this.ctx.getWebSockets('lead').some(w => w.readyState === 1); // an open leader connection keeps the room (it sends a heartbeat)
    if (now - meta.created >= MAX_MS || (!busy && now - active >= IDLE_MS)) return this.end();
    await this.ctx.storage.setAlarm(Math.min(meta.created + MAX_MS, (busy ? now : active) + IDLE_MS));
  }
  async end() {
    for (const w of this.ctx.getWebSockets()) { try { w.close(4000, 'ended') } catch (e) {} }
    this.last = null;
    await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll();
  }
}
