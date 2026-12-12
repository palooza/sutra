// 計數 tab: a tap counter. Every tap lights one point; the points of one round (21 or 108) trace an
// auspicious figure from its centre outward, and the figure's lines glow in when the round is complete.
// The next round draws the next figure. app.js owns the settings record and calls Counter.show / hide.
self.Counter = (() => {
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
let G = null, save = () => {}, on = false, raf = 0, wl = null, figCache = {}, fx = [], bloomAt = 0, fadeFig = null, armReset = 0;

// ---------- geometry: every figure is a list of stroke groups in unit coordinates (radius 1) ----------
// A group is drawn in order, centre first; within a group the points of its strokes appear in turn,
// so the figure grows symmetrically. The group marked `fill` takes whatever points are left over.
const P = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
function circle(cx, cy, r, a0 = -Math.PI / 2, n = 72) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + i / n * TAU; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } return o }
function arc(cx, cy, r, a0, a1, n = 40) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } return o }
function quad(p0, c, p1, n = 24) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]) } return o }
const rot = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
const around = (m, f, a0 = -Math.PI / 2) => Array.from({ length: m }, (_, i) => f(a0 + i * TAU / m, i));
// a petal from radius r0 to r1 along angle a, half-width w: one closed stroke, starting at its tip
function petal(a, r0, r1, w) {
  const tip = P(r1, a), base = P(r0, a), mid = (r0 + r1) / 2, n = [-Math.sin(a), Math.cos(a)];
  const cl = [mid * Math.cos(a) + n[0] * w * 2, mid * Math.sin(a) + n[1] * w * 2], cr = [mid * Math.cos(a) - n[0] * w * 2, mid * Math.sin(a) - n[1] * w * 2];
  return [...quad(tip, cl, base), ...quad(base, cr, tip).slice(1)];
}
const bindu = { strokes: [[[0, 0]]], dot: true };
const FIGS = [
  { id: 'mandala', name: '壇城', groups: () => [bindu,
    { strokes: [circle(0, 0, .13)] },
    { strokes: around(8, a => petal(a, .15, .42, .07)) },
    { strokes: [circle(0, 0, .47)] },
    { strokes: around(4, a => rot(gateSide(.64), a + Math.PI / 2)), mid: true },
    { strokes: [circle(0, 0, .93)], fill: true }] },
  { id: 'flower', name: '生命之花', groups: () => [bindu,
    { strokes: [circle(0, 0, .3)] },
    { strokes: around(6, a => circle(...P(.3, a), .3, a)) },
    { strokes: around(6, a => circle(...P(.3 * Math.sqrt(3), a + Math.PI / 6), .3, a + Math.PI / 6)) },
    { strokes: around(6, a => circle(...P(.6, a), .3, a)) },
    { strokes: [circle(0, 0, .9)], fill: true }] },
  { id: 'knot', name: '吉祥結', groups: () => knot() },
  { id: 'vajra', name: '十字金剛杵', groups: () => [bindu,
    { strokes: [circle(0, 0, .1)] },
    { strokes: around(4, a => rot([[.14, 0], [.88, 0]], a)) },
    { strokes: around(4, a => rot(arc(.1, 0, .2, -1.1, 1.1, 20), a)) },
    { strokes: around(4, a => [rot(quad([.32, .1], [.56, .36], [.86, .03]), a), rot(quad([.32, -.1], [.56, -.36], [.86, -.03]), a)]).flat() },
    { strokes: [circle(0, 0, .95)], fill: true }] },
  { id: 'wheel', name: '法輪', groups: () => [bindu,
    { strokes: [circle(0, 0, .1)] },
    { strokes: around(3, a => arc(...P(.05, a), .15, a - .3, a + 2.2, 20)) },
    { strokes: around(8, a => [P(.24, a), P(.68, a)]) },
    { strokes: [circle(0, 0, .72)] },
    { strokes: around(8, a => petal(a, .8, .95, .035)) },
    { strokes: [circle(0, 0, .79)], fill: true }] },
  { id: 'lotus', name: '蓮花', groups: () => [bindu,
    { strokes: [circle(0, 0, .12)] },
    { strokes: around(8, a => petal(a, .14, .5, .1)) },
    { strokes: around(8, a => petal(a, .3, .8, .15), -Math.PI / 2 + Math.PI / 8) },
    { strokes: [circle(0, 0, .9)], fill: true }] },
  { id: 'gankyil', name: '喜旋三角', fixed: n => gankyil(n) },
];
// 喜旋三角: a triangle of golden tiles with its middle cut away (as a Sierpiński step), three joined
// spirals in the opening, and small triangles around it. Points sit on a lattice, so they are placed
// directly rather than spread along strokes.
function gankyil(N) {
  const big = N >= 108, n = big ? 12 : 4, R = .6, h = n / 2;
  const V = [P(R, -Math.PI / 2), P(R, Math.PI * 5 / 6), P(R, Math.PI / 6)]; // apex, bottom left, bottom right
  const bary = (a, b, c) => [(a * V[0][0] + b * V[1][0] + c * V[2][0]) / (n - 1), (a * V[0][1] + b * V[1][1] + c * V[2][1]) / (n - 1)];
  const strokes = [], pts = [], add = (x, y, si) => pts.push({ x, y, s: si, d: 0 });
  // three spirals around the centre, each turning out from its own eye
  const per = big ? 3 : 2, sp = [];
  for (let k = 0; k < 3; k++) {
    const a0 = -Math.PI / 2 + k * TAU / 3, c = P(.06, a0), st = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, r = .008 + .052 * t, a = a0 + Math.PI + t * TAU * 1.25; st.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]) }
    strokes.push(st); sp.push(st);
  }
  for (let j = 0; j < per; j++) sp.forEach((st, k) => { const p = at(st, len(st) * (j + 1) / (per + .3)); add(p[0], p[1], k) });
  // the big triangle, apex first, row by row
  const tri = strokes.length; strokes.push([V[0], V[1], V[2], V[0]]);
  const m = [bary(h, h, 0), bary(0, h, h), bary(h, 0, h)]; strokes.push([m[0], m[1], m[2], m[0]]);
  for (let row = 0; row < n; row++) for (let b = 0; b <= row; b++) {
    const a = n - 1 - row, c = row - b;
    if (a >= h || b >= h || c >= h) { const [x, y] = bary(a, b, c); add(x, y, tri) }
  }
  // small triangles in a ring
  const rows = big ? 3 : 1, gap = .075, ring = [];
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + Math.PI / 6 + k * Math.PI / 3, c = P(.8, a), u = [0, -1], v = [1, 0], q = []; // upright, as small pyramids
    for (let r = 0; r < rows; r++) for (let i = 0; i <= r; i++) { const along = (rows - 1) / 2 - r, side = i - r / 2; q.push([c[0] + (u[0] * along * .87 + v[0] * side) * gap, c[1] + (u[1] * along * .87 + v[1] * side) * gap]) }
    const e = rows * gap * .62, tip = [c[0] + u[0] * e, c[1] + u[1] * e], b1 = [c[0] - u[0] * e * .8 + v[0] * e * 1.05, c[1] - u[1] * e * .8 + v[1] * e * 1.05], b2 = [c[0] - u[0] * e * .8 - v[0] * e * 1.05, c[1] - u[1] * e * .8 - v[1] * e * 1.05];
    ring.push({ q, si: strokes.length }); strokes.push([tip, b1, b2, tip]);
  }
  for (let j = 0; j < ring[0].q.length; j++) ring.forEach(t => add(t.q[j][0], t.q[j][1], t.si));
  while (pts.length < N) add(0, 0, 0); // never short of points
  return { strokes, pts: pts.slice(0, N), name: '喜旋三角', tile: true };
}
function gateSide(h) { // one side of a square courtyard (y = -h), with a T-shaped gate in its middle
  const g = .1, d = .07;
  return [[-h, -h], [-g, -h], [-g, -h - d], [-g - .05, -h - d], [-g - .05, -h - 2 * d], [g + .05, -h - 2 * d], [g + .05, -h - d], [g, -h - d], [g, -h], [h, -h]];
}
function knot() { // the endless knot: a woven lattice of 4 + 4 lines, small loops on each side, large loops at the corners
  const s = .25, R = Math.PI / 4, T = pts => rot(pts.map(([u, v]) => [u * s, v * s]), R);
  const sym = f => around(4, (a, i) => T(rot(f(), i * Math.PI / 2)), 0);
  return [
    { strokes: [...sym(() => [[.5, -2], [.5, 2]]), ...sym(() => [[1.5, -2], [1.5, 2]])] },
    { strokes: sym(() => arc(0, 2, .5, Math.PI, 0, 16)) },
    { strokes: sym(() => arc(2, 2, .5, Math.PI, -Math.PI / 2, 30)), fill: true }];
}

// stroke length and point at a distance along it
const segLen = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function len(st) { let L = 0; for (let i = 1; i < st.length; i++) L += segLen(st[i - 1], st[i]); return L }
function at(st, d) {
  for (let i = 1; i < st.length; i++) { const l = segLen(st[i - 1], st[i]); if (d <= l || i === st.length - 1) { const t = l ? Math.min(1, d / l) : 0; return [st[i - 1][0] + (st[i][0] - st[i - 1][0]) * t, st[i - 1][1] + (st[i][1] - st[i - 1][1]) * t] } d -= l }
  return st[0];
}
const closed = st => st.length > 2 && segLen(st[0], st[st.length - 1]) < 1e-6;
// spread N points over the figure: points per stroke in proportion to length (equal within a group),
// the `fill` group takes the remainder. Returns [{x, y, s, d}] in drawing order, plus the strokes.
function layout(fig, N) {
  const key = fig.name + N; if (figCache[key]) return figCache[key];
  if (fig.fixed) return figCache[key] = fig.fixed(N);
  const gs = fig.groups().map(g => ({ ...g, L: g.strokes.map(len) }));
  const total = gs.reduce((a, g) => a + (g.dot ? 0 : g.L.reduce((x, y) => x + y, 0)), 0), fixed = gs.filter(g => g.dot).length;
  let k; const fi = gs.findIndex(g => g.fill), m = gs[fi].strokes.length;
  fit: for (const min of [1, 0]) for (let f = 1; f > .05; f -= .05) { // with few points, small groups may get none
    k = gs.map(g => g.dot ? 1 : g.fill ? 0 : Math.max(min, Math.round((N - fixed) * f * g.L[0] / total)));
    const rest = N - k.reduce((a, x, i) => a + x * gs[i].strokes.length, 0);
    if (rest >= Math.max(3, m)) { k[fi] = rest / m; break fit }
  }
  const strokes = [], pts = [];
  gs.forEach((g, gi) => {
    const base = strokes.length, m = g.strokes.length, per = g.strokes.map((_, i) => Math.floor(k[gi]) + (i < Math.round((k[gi] % 1) * m) ? 1 : 0));
    g.strokes.forEach(st => strokes.push(st));
    const order = j => g.mid ? j % 2 ? (j + 1) / 2 : -j / 2 : j; // mid: grow from the middle of the stroke outward
    for (let jj = 0; jj < Math.max(...per); jj++) g.strokes.forEach((st, i) => {
      if (jj >= per[i]) return;
      const j = g.mid ? Math.floor((per[i] - 1) / 2) + order(jj) : jj;
      const L = g.L[i]; const d = g.dot ? 0 : closed(st) ? j / per[i] * L : (j + .5) / per[i] * L; const [x, y] = at(st, d);
      pts.push({ x, y, s: base + i, d });
    });
  });
  return figCache[key] = { strokes, pts: pts.slice(0, N), name: fig.name };
}

// ---------- state ----------
const goal = () => G.cgoal === 21 ? 21 : 108;
const round = n => Math.floor(Math.max(0, n - 1) / goal()); // the round the n-th tap belongs to
const figOf = r => { const f = FIGS.find(f => f.id === G.cpat); return layout(f || FIGS[r % FIGS.length], goal()) }; // cpat: one figure, or '' to take turns
const inRound = n => n === 0 ? 0 : (n - 1) % goal() + 1;

// ---------- drawing ----------
let cv, cx, W = 0, H = 0, S = 0, OX = 0, OY = 0, dpr = 1, glow = null;
function size() {
  const r = cv.getBoundingClientRect(); dpr = Math.min(3, devicePixelRatio || 1);
  W = cv.width = Math.round(r.width * dpr); H = cv.height = Math.round(r.height * dpr);
  S = Math.min(W, H) / 2 * .94; OX = W / 2; OY = H / 2;
  const g = Math.max(8, Math.round(S * .09)); glow = document.createElement('canvas'); glow.width = glow.height = g * 2;
  const c = glow.getContext('2d'), rg = c.createRadialGradient(g, g, 0, g, g, g);
  rg.addColorStop(0, 'rgba(255,240,200,1)'); rg.addColorStop(.12, 'rgba(250,214,120,.95)'); rg.addColorStop(.35, 'rgba(231,169,47,.35)'); rg.addColorStop(1, 'rgba(231,169,47,0)');
  c.fillStyle = rg; c.fillRect(0, 0, g * 2, g * 2);
}
const X = p => OX + p.x * S, Y = p => OY + p.y * S;
function strokePath(st, upto) { // the stroke from its start to distance `upto`
  cx.moveTo(OX + st[0][0] * S, OY + st[0][1] * S);
  let d = 0;
  for (let i = 1; i < st.length; i++) {
    const l = segLen(st[i - 1], st[i]);
    if (d + l >= upto) { const t = l ? (upto - d) / l : 0; cx.lineTo(OX + (st[i - 1][0] + (st[i][0] - st[i - 1][0]) * t) * S, OY + (st[i - 1][1] + (st[i][1] - st[i - 1][1]) * t) * S); return }
    cx.lineTo(OX + st[i][0] * S, OY + st[i][1] * S); d += l;
  }
}
function drawFig(F, lit, t, alpha, full) {
  // faint lines join the lit points of each stroke; at the end of a round the whole figure glows in
  const reach = {}; for (let i = 0; i < lit; i++) { const p = F.pts[i]; reach[p.s] = Math.max(reach[p.s] ?? -1, p.d) }
  cx.lineWidth = Math.max(1, S * .006); cx.lineCap = cx.lineJoin = 'round';
  cx.strokeStyle = `rgba(246,207,107,${.16 * alpha})`; cx.beginPath();
  F.strokes.forEach((st, i) => { if (reach[i] > 0 && !full) strokePath(st, reach[i]) }); cx.stroke();
  if (full) {
    cx.save(); cx.shadowColor = 'rgba(246,207,107,.8)'; cx.shadowBlur = S * .04 * full;
    cx.strokeStyle = `rgba(246,207,107,${(.16 + .5 * full) * alpha})`; cx.beginPath();
    F.strokes.forEach(st => { if (st.length > 1) strokePath(st, Infinity) }); cx.stroke(); cx.restore();
  }
  const g = glow.width;
  for (let i = 0; i < lit; i++) {
    const p = F.pts[i], tw = .78 + .22 * Math.sin(t / 1400 + i * 2.39), k = (full ? .9 + .5 * full : 1) * tw * alpha, sz = g * (.55 + .1 * (full || 0));
    if (fx.some(f => f.kind === 'fly' && f.i === i && f.fig === F)) continue;
    cx.globalAlpha = Math.min(1, k);
    if (F.tile && p.s >= 3) { const r = S * .036; cx.drawImage(glow, X(p) - sz * .4, Y(p) - sz * .4, sz * .8, sz * .8); cx.fillStyle = '#e9b850'; cx.beginPath(); cx.moveTo(X(p), Y(p) - r); cx.lineTo(X(p) + r * .8, Y(p)); cx.lineTo(X(p), Y(p) + r); cx.lineTo(X(p) - r * .8, Y(p)); cx.fill() }
    else cx.drawImage(glow, X(p) - sz / 2, Y(p) - sz / 2, sz, sz);
  }
  cx.globalAlpha = 1;
}
function frame(t) {
  raf = 0; if (!on) return;
  cx.clearRect(0, 0, W, H);
  const n = G.cn, r = round(n), F = figOf(r), lit = inRound(n), done = lit === goal() && n > 0;
  if (fadeFig) { const a = 1 - (t - fadeFig.at) / 700; if (a <= 0) fadeFig = null; else drawFig(fadeFig.F, fadeFig.lit, t, a, 1) }
  const full = done ? Math.max(0, Math.min(1, (t - bloomAt) / 1600)) : 0;
  drawFig(F, lit, t, 1, !done ? 0 : bloomAt ? full : 1);
  fx = fx.filter(f => {
    const u = (t - f.at) / f.dur; if (u >= 1) return false; if (u < 0) return true;
    if (f.kind === 'fly') { // a spark from the finger to its place in the figure
      const e = 1 - Math.pow(1 - u, 3), x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(u * Math.PI) * S * .08, g = glow.width * (.55 + .5 * (1 - u));
      cx.globalAlpha = .9; cx.drawImage(glow, x - g / 2, y - g / 2, g, g); cx.globalAlpha = 1;
    } else if (f.kind === 'ring') { // a ripple from the centre at a milestone
      cx.strokeStyle = `rgba(246,207,107,${.35 * (1 - u)})`; cx.lineWidth = Math.max(1, S * .008 * (1 - u)); cx.beginPath(); cx.arc(OX, OY, S * (.1 + .95 * u), 0, TAU); cx.stroke();
    }
    return true;
  });
  raf = requestAnimationFrame(frame);
}

// ---------- counting ----------
const MILE = [7, 21, 54]; // within a round of 108: soft ripple; 21 rounds end at 21
function buzz(p) {
  try { if (navigator.vibrate) { navigator.vibrate(p); return } } catch (e) {}
  // iOS Safari has no vibrate(); toggling a native switch gives a light tap (Safari 18+), harmless elsewhere
  const l = $('chap'); if (l) l.click();
}
function tap(px, py) {
  if (inRound(G.cn) === goal() && G.cn > 0) fadeFig = { F: figOf(round(G.cn)), lit: goal(), at: performance.now() };
  G.cn++; G.ctot++; save();
  const n = G.cn, i = inRound(n) - 1, F = figOf(round(n)), p = F.pts[i], now = performance.now();
  if (px != null) { const b = cv.getBoundingClientRect(); fx.push({ kind: 'fly', i, fig: F, x0: (px - b.left) * dpr, y0: (py - b.top) * dpr, x1: X(p), y1: Y(p), at: now, dur: 420 }) }
  const done = i + 1 === goal();
  if (done) { bloomAt = now + 300; fx.push({ kind: 'ring', at: now + 300, dur: 1600 }); buzz([30, 70, 30, 70, 60]) }
  else if (goal() === 108 && MILE.includes(i + 1)) { fx.push({ kind: 'ring', at: now + 200, dur: 1300 }); buzz([14, 50, 14]) }
  else buzz(9);
  text();
}
function undo() { if (G.cn > 0) { G.cn--; G.ctot = Math.max(0, G.ctot - 1); save(); fadeFig = null; bloomAt = 0; text() } }
function text() {
  const n = G.cn, r = round(n), lit = inRound(n), done = lit === goal() && n > 0;
  $('cnum').textContent = n.toLocaleString();
  $('cfig').textContent = done ? `${figOf(r).name}・圓滿` : '';
  $('cin').textContent = n ? `第 ${r + 1} 圈　${lit} / ${goal()}` : `一圈 ${goal()}`;
  $('ctot').textContent = G.ctot > n ? `累計 ${G.ctot.toLocaleString()}` : '';
  $('cminus').disabled = !n;
  for (const b of $('cgoal').children) b.setAttribute('aria-pressed', String(+b.dataset.g === goal()));
  $('creset').textContent = armReset ? '確定歸零？' : '歸零'; $('creset').classList.toggle('arm', !!armReset); $('creset').disabled = !n;
}

// pattern chooser: 輪替 (each round the next figure) or one figure every round; each choice shows its figure
function thumbs() {
  const opts = [{ id: '', name: '輪替' }, ...FIGS];
  $('cpats').innerHTML = opts.map(f => `<button data-p="${f.id}" aria-pressed="${String((G.cpat || '') === f.id)}"><canvas width="96" height="96"></canvas><span>${f.name}</span></button>`).join('');
  [...$('cpats').querySelectorAll('canvas')].forEach((c, i) => {
    const g = c.getContext('2d'), list = i ? [FIGS[i - 1]] : FIGS.slice(0, 3);
    list.forEach((f, j) => {
      const F = layout(f, 108), k = list.length > 1 ? .5 : 1, ox = list.length > 1 ? [30, 66, 48][j] : 48, oy = list.length > 1 ? [34, 34, 66][j] : 48, s = 44 * k;
      g.strokeStyle = 'rgba(246,207,107,.75)'; g.lineWidth = 1; g.lineJoin = 'round'; g.beginPath();
      F.strokes.forEach(st => { if (st.length < 2) return; g.moveTo(ox + st[0][0] * s, oy + st[0][1] * s); st.forEach(p => g.lineTo(ox + p[0] * s, oy + p[1] * s)) }); g.stroke();
      if (f.tile) { g.fillStyle = 'rgba(246,207,107,.9)'; F.pts.forEach(p => g.fillRect(ox + p.x * s - 1, oy + p.y * s - 1, 2, 2)) }
    });
  });
}

// ---------- screen ----------
async function wake(want) {
  if (!('wakeLock' in navigator)) return;
  if (want && on && G.awake && document.visibilityState === 'visible') { if (!wl) { try { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null }) } catch (e) {} } }
  else if (wl) { try { wl.release() } catch (e) {} wl = null }
}
function fit() { // the pane fills the screen between the top bar and the tab bar
  const pane = $('p-cnt'), top = pane.getBoundingClientRect().top + scrollY, tabs = $('tabs').getBoundingClientRect().height;
  pane.style.height = Math.max(320, innerHeight - top - tabs - 8) + 'px';
  size();
}
function show(g, saveG) {
  G = g; save = saveG; if (!(G.cn >= 0)) G.cn = 0; if (!(G.ctot >= G.cn)) G.ctot = G.cn;
  if (!cv) init();
  on = true; fit(); text(); wake(true);
  if (!raf) raf = requestAnimationFrame(frame);
}
function hide() { if (!on) return; $('cpats').hidden = true; on = false; cancelAnimationFrame(raf); raf = 0; fx = []; fadeFig = null; armReset = 0; wake(false) }
function init() {
  cv = $('ccv'); cx = cv.getContext('2d');
  $('ctap').addEventListener('pointerdown', e => { if (!on || e.button > 0) return; e.preventDefault(); armReset = 0; if (!$('cpats').hidden) { $('cpats').hidden = true; $('cpat').setAttribute('aria-expanded', 'false'); return } tap(e.clientX, e.clientY) });
  $('cminus').onclick = undo;
  $('cgoal').onclick = e => { const b = e.target.closest('button'); if (!b) return; G.cgoal = +b.dataset.g; save(); figCache = {}; bloomAt = 0; fadeFig = null; text() };
  $('cpat').onclick = () => { const o = $('cpats').hidden; $('cpats').hidden = !o; $('cpat').setAttribute('aria-expanded', String(o)); if (o) thumbs() };
  $('cpats').onclick = e => { const b = e.target.closest('button'); if (!b) return; G.cpat = b.dataset.p; save(); bloomAt = 0; fadeFig = null; $('cpats').hidden = true; $('cpat').setAttribute('aria-expanded', 'false'); text() };
  $('creset').onclick = () => {
    if (!armReset) { armReset = setTimeout(() => { armReset = 0; text() }, 3000); text(); return }
    clearTimeout(armReset); armReset = 0; G.cn = 0; save(); fadeFig = null; bloomAt = 0; text();
  };
  addEventListener('resize', () => { if (on) fit() });
  addEventListener('keydown', e => { if (on && !$('home').hidden && (e.code === 'Space' || e.key === 'Enter') && !e.target.closest('button,input')) { e.preventDefault(); tap() } });
  document.addEventListener('visibilitychange', () => wake(true));
}
return { show, hide, FIGS, layout };
})();
