// Side view of the excavator, drawn in metres from the same geometry the physics uses.
import { GEO, CYL, bucketCyl } from '../sim/geometry.js';
import { oilColour } from './colours.js';

const C = {
  body: '#eeb02a', bodyDark: '#c98d13', bodyLine: '#6b4c0c', dark: '#2b3338', darker: '#1c2226', steel: '#aab4ba', rod: '#e9eef0',
  glass: '#b7cdd6', soil: '#a08a72', soilDark: '#7d6a56', soilEdge: '#4f4234', stone: '#8c7763', grid: 'rgba(29,38,43,.075)', ink: '#1d262b', ink2: '#55636b',
  target: '#5b34d6',
};
const P = (d) => new Path2D(d);
const SHAPE = {
  boom: P('M-.13-.02Q-.13 .15 .02 .16L.75 .31Q1.32 .52 1.72 .48Q2.12 .44 2.55 .26L3.12 .13Q3.24 .09 3.24 0Q3.22-.12 3.08-.12L2.55-.01Q2.05 .15 1.68 .16Q1.32 .16 .8 .03L.04-.13Q-.12-.15-.13-.02Z'),
  boomEar: P('M1.34 .45L1.44 .57Q1.5 .62 1.56 .57L1.72 .44Z'),
  arm: P('M-.48 .2Q-.45 .27-.36 .25L-.02 .19L.2 .37Q.28 .42 .35 .36L.44 .22L1.55 .1Q1.7 .09 1.7 0Q1.7-.09 1.58-.09L.55-.14L.06-.16Q-.1-.16-.15-.06L-.46 .1Q-.51 .14-.48 .2Z'),
  bucket: P('M-.11 .02Q-.15 .24-.03 .29Q.1 .33 .2 .42Q.38 .56 .6 .49Q.83 .4 .94 .1L1 0L.9 .01Q.6-.03 .1-.1Q-.08-.12-.11 .02Z'),
  bucketInside: P('M.04-.04Q.02 .18 .16 .27Q.24 .33 .3 .38Q.44 .46 .58 .4Q.76 .33 .87 .05Q.5 0 .04-.04Z'),
  tooth: P('M.86 .16L1.0 0L.84 .015Z'),
  house: P('M-1.62 .84Q-1.7 1.6-1.4 1.72L-.6 1.72L-.6 .76L-1.5 .76Q-1.61 .76-1.62 .84Z'),
  houseBand: P('M-1.625 .84Q-1.65 1.08-1.63 1.16L-.6 1.16L-.6 .76L-1.5 .76Q-1.61 .76-1.625 .84Z'),
  deck: P('M-.62 .76L.42 .76L.42 1.0L-.62 1.0Z'),
  cab: P('M-.62 1L-.62 2.44Q-.62 2.58-.47 2.58L.1 2.58Q.22 2.58 .26 2.46L.5 1.66L.5 1Z'),
  glass: P('M-.5 1.5L-.5 2.44L.09 2.44L.37 1.6L.37 1.5Z'),
  bracket: P('M.1 1.2Q.25 1.3 .4 1.2L.5 .98L.74 .56Q.72 .4 .56 .38L.4 .42L.24 .78L.06 .9Z'),
};

export class Scene {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.zoom = 0; this.trace = []; this.top = 3.4; this.pad = 0; this.bar = 0;
    let s = 5; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    this.stones = Array.from({ length: 170 }, () => [-6 + rnd() * 20, -0.12 - rnd() * 3.4, 0.015 + rnd() * 0.04, rnd() * 3]);
  }
  clearTrace() { this.trace.length = 0; }

  draw(v, op) {
    const { cv, g } = this, r = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    // The view keeps the whole arm in frame and moves gently when the arm goes high.
    const boomTop = GEO.boomPivot.z + GEO.boom.len * Math.sin(v.phi[0]) + 0.55, armTop = boomTop - 0.55 + GEO.arm.len * Math.max(0, Math.sin(v.phi[1])) + Math.max(0, Math.sin(v.phi[2])) + 0.3;
    const need = Math.max(3.4, boomTop, armTop); this.top += (need - this.top) * 0.06;
    this.pad += (this.bar - this.pad) * 0.12;                             // room for the caption bar
    const low = 1.55, k = Math.min((H - this.pad) / (this.top + low), W / 8.5), ox = W > 760 ? Math.max(208 + 1.7 * k, W * 0.42 - 2.15 * k) : W * 0.5 - 2.15 * k, oz = H - low * k;
    const X = (x) => ox + x * k, Z = (z) => oz - z * k;
    this.k = k; this.X = X; this.Z = Z;

    g.setTransform(r, 0, 0, r, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, oz); sky.addColorStop(0, '#cfd8dc'); sky.addColorStop(1, '#eef2f3');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    this.grid(X, Z, W, H);
    this.ground(v, X, Z, W, H, k);
    if (v.hmi.iMode === 3 || v.hmi.iGrade === 6 || this.preview) this.line(v, op, X, Z);

    g.save(); g.translate(ox, oz); g.scale(k, -k); g.lineJoin = 'round'; g.lineCap = 'round';
    this.machine(v, k);
    g.restore();
    this.tip(v, X, Z);
  }

  grid(X, Z, W, H) {
    const g = this.g; g.lineWidth = 1; g.strokeStyle = C.grid; g.beginPath();
    for (let x = Math.ceil(-X(0) / this.k); X(x) < W; x++) { const p = Math.round(X(x)) + 0.5; g.moveTo(p, 0); g.lineTo(p, Z(0)); }
    for (let z = 1; Z(z) > 0; z++) { const p = Math.round(Z(z)) + 0.5; g.moveTo(0, p); g.lineTo(W, p); }
    g.stroke();
  }

  ground(v, X, Z, W, H, k) {
    const g = this.g, h = v.soil, dx = 0.02;
    g.fillStyle = C.soilDark; g.fillRect(0, Z(0), W, H - Z(0));          // far wall of the trench
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, Z(0)); g.lineTo(X(0), Z(0));
    for (let i = 0; i < h.length; i++) g.lineTo(X(i * dx), Z(h[i]));
    g.lineTo(X((h.length - 1) * dx), Z(0)); g.lineTo(W, Z(0)); g.lineTo(W, H); g.closePath();
    g.fillStyle = C.soil; g.fill();
    g.save(); g.clip();
    g.fillStyle = C.stone;
    for (const [x, z, s, a] of this.stones) { g.beginPath(); g.ellipse(X(x), Z(z), s * k, s * k * 0.6, a, 0, 7); g.fill(); }
    g.restore();
    g.strokeStyle = C.soilEdge; g.lineWidth = 2; g.beginPath(); g.moveTo(0, Z(0)); g.lineTo(X(0), Z(0));
    for (let i = 0; i < h.length; i++) g.lineTo(X(i * dx), Z(h[i]));
    g.lineTo(W, Z(0)); g.stroke();
    // Depth and reach scale, as on a drawing
    g.font = '500 11px ' + FONT; g.fillStyle = 'rgba(255,255,255,.85)'; g.textBaseline = 'middle'; g.textAlign = 'right';
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1; g.beginPath();
    for (let z = 0; Z(z) < H - 8; z -= 0.5) { const p = Math.round(Z(z)) + 0.5; if (z) { g.moveTo(W - 8, p); g.lineTo(W, p); g.fillText(`${(-z).toFixed(1)} m deep`, W - 12, p); } }
    g.stroke(); g.textAlign = 'center';
    for (let x = 2; x <= 6; x++) if (X(x) < W - 90) g.fillText(`${x} m`, X(x), H - 10);
    g.textAlign = 'left';
  }

  // Target line and the path the tip has taken
  line(v, op, X, Z) {
    const g = this.g, a = op.slope * Math.PI / 180, z = (x) => (x - 4) * Math.tan(a) - op.depth;
    const far = v.hmi.rLineFar || 4.35, near = v.hmi.rLineNear || 2.1;
    const seg = (x0, x1, w, col, dash) => { g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(X(x0), Z(z(x0))); g.lineTo(X(x1), Z(z(x1))); g.stroke(); g.setLineDash([]); };
    g.lineCap = 'butt';
    seg(near - 0.5, far + 0.7, 5, 'rgba(255,255,255,.75)'); seg(near - 0.5, far + 0.7, 2, C.target, [9, 5]);
    if (this.trace.length > 1) {
      for (const [w, col] of [[6, 'rgba(255,255,255,.9)'], [3, C.ink]]) {
        g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
        this.trace.forEach(([x, zz], i) => (i ? g.lineTo(X(x), Z(zz)) : g.moveTo(X(x), Z(zz)))); g.stroke();
      }
    }
  }

  machine(v, k) {
    const g = this.g, px = 1 / k, L = GEO, fill = (p, c, s = C.bodyLine, w = 1.4) => { g.fillStyle = c; g.fill(p); if (s) { g.strokeStyle = s; g.lineWidth = w * px; g.stroke(p); } };
    const dot = (x, y, r, c, s) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); if (s) { g.strokeStyle = s; g.lineWidth = 1.2 * px; g.stroke(); } };
    const at = (x, z, a, f) => { g.save(); g.translate(x, z); g.rotate(a); f(); g.restore(); };
    const off = v.hmi.iMode === 0;

    // Undercarriage and upper body
    g.fillStyle = 'rgba(29,38,43,.22)'; g.beginPath(); g.ellipse(-0.3, 0, 1.75, 0.07, 0, 0, 7); g.fill();
    g.fillStyle = C.darker; g.fillRect(-0.85, 0.5, 0.95, 0.3);
    fill(SHAPE.house, C.body); g.fillStyle = C.bodyDark; g.fill(SHAPE.houseBand);
    g.strokeStyle = 'rgba(60,42,5,.55)'; g.lineWidth = 1.4 * px; g.beginPath(); for (let i = 0; i < 5; i++) { g.moveTo(-1.42, 1.3 + i * 0.07); g.lineTo(-1.02, 1.3 + i * 0.07); } g.stroke();
    fill(SHAPE.deck, C.dark, C.darker); fill(SHAPE.cab, C.dark, C.darker); fill(SHAPE.glass, off ? '#7f929a' : C.glass, C.darker);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3 * px; g.beginPath(); g.moveTo(-0.38, 1.72); g.lineTo(-0.12, 2.3); g.moveTo(-0.24, 1.66); g.lineTo(0.02, 2.26); g.stroke();
    // Alarm beacon on the roof, switched by the PLC output
    g.fillStyle = C.darker; g.fillRect(-0.47, 2.58, 0.16, 0.04);
    const on = v.io.xBeacon && Math.floor(v.t * 2.5) % 2 === 0; if (on) { g.fillStyle = 'rgba(255,170,0,.3)'; g.beginPath(); g.arc(-0.39, 2.68, 0.26, 0, 7); g.fill(); }
    g.fillStyle = on ? '#ffb000' : '#a56a00'; g.beginPath(); g.roundRect(-0.45, 2.61, 0.12, 0.13, 0.03); g.fill();

    // Arm geometry from the physics
    const p1 = L.boomPivot, a1 = v.phi[0], a2 = v.phi[1], a3 = v.phi[2];
    const p2 = { x: p1.x + L.boom.len * Math.cos(a1), z: p1.z + L.boom.len * Math.sin(a1) }, p3 = { x: p2.x + L.arm.len * Math.cos(a2), z: p2.z + L.arm.len * Math.sin(a2) };
    const w = (o, a, q) => ({ x: o.x + q.x * Math.cos(a) - q.y * Math.sin(a), z: o.z + q.x * Math.sin(a) + q.y * Math.cos(a) });
    const pts = {}; bucketCyl(a3 - a2, [0, 0], pts);
    const H = w(p3, a2, { x: pts.hx, y: pts.hy }), K = w(p3, a2, { x: pts.kx, y: pts.ky }), N = w(p2, a2, L.bucket.rocker);
    const cylinders = [
      [{ x: p1.x + L.boom.cylBase.x, z: p1.z + L.boom.cylBase.y }, w(p1, a1, L.boom.cylRod)],
      [w(p1, a1, L.arm.cylBase), w(p2, a2, L.arm.cylRod)],
      [w(p2, a2, L.bucket.cylBase), H],
    ];
    fill(SHAPE.bracket, C.dark, C.darker);
    this.cylinder(v, 0, ...cylinders[0], px);
    at(p1.x, p1.z, a1, () => { fill(SHAPE.boomEar, C.bodyDark); fill(SHAPE.boom, C.body); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(0.1, 0.1); g.lineTo(0.78, 0.24); g.quadraticCurveTo(1.35, 0.44, 1.72, 0.41); g.quadraticCurveTo(2.1, 0.37, 2.5, 0.2); g.stroke(); });
    this.cylinder(v, 1, ...cylinders[1], px);
    // Bucket, then its linkage and the arm in front
    at(p3.x, p3.z, a3, () => {
      fill(SHAPE.bucket, '#4a555c', C.darker);
      if (v.load > 0.002) {
        const f = Math.min(1, v.load / L.bucket.capacity);
        g.save(); g.clip(SHAPE.bucketInside); g.fillStyle = C.soil; g.fillRect(-0.2, 0.5 - 0.56 * Math.sqrt(f), 1.3, 0.8); g.restore();
        if (f > 0.7) { g.fillStyle = C.soil; g.beginPath(); g.moveTo(0.06, -0.06); g.quadraticCurveTo(0.4, -0.06 - 0.3 * (f - 0.7), 0.82, 0.01); g.closePath(); g.fill(); }
      }
      fill(SHAPE.tooth, C.rod, C.darker, 1);
    });
    this.cylinder(v, 2, ...cylinders[2], px);
    g.strokeStyle = C.darker; g.lineCap = 'round'; g.lineWidth = 0.1; g.beginPath(); g.moveTo(H.x, H.z); g.lineTo(K.x, K.z); g.stroke();
    g.strokeStyle = C.steel; g.lineWidth = 0.065; g.beginPath(); g.moveTo(H.x, H.z); g.lineTo(K.x, K.z); g.stroke();
    at(p2.x, p2.z, a2, () => fill(SHAPE.arm, C.body));
    g.strokeStyle = C.darker; g.lineWidth = 0.1; g.beginPath(); g.moveTo(N.x, N.z); g.lineTo(H.x, H.z); g.stroke();
    g.strokeStyle = C.steel; g.lineWidth = 0.065; g.beginPath(); g.moveTo(N.x, N.z); g.lineTo(H.x, H.z); g.stroke();
    for (const q of [p1, p2, p3]) dot(q.x, q.z, 0.075, C.steel, C.darker);
    for (const q of [N, H, K, ...cylinders.flat()]) dot(q.x, q.z, 0.042, C.steel, C.darker);

    // Track in front
    g.fillStyle = C.darker; g.beginPath(); g.roundRect(-1.62, 0.0, 2.62, 0.62, 0.31); g.fill();
    g.fillStyle = '#3a444a'; g.beginPath(); g.roundRect(-1.53, 0.09, 2.44, 0.44, 0.22); g.fill();
    g.strokeStyle = '#4b575e'; g.lineWidth = 0.022; g.beginPath();
    for (let x = -1.3; x < 0.75; x += 0.12) { g.moveTo(x, 0); g.lineTo(x, 0.05); g.moveTo(x, 0.57); g.lineTo(x, 0.62); } g.stroke();
    for (const x of [-1.31, 0.69]) { dot(x, 0.31, 0.2, C.dark, C.darker); dot(x, 0.31, 0.07, C.steel); }
    for (const x of [-0.95, -0.6, -0.25, 0.1, 0.4]) dot(x, 0.17, 0.075, C.steel, C.darker);
  }

  // Cylinder shown cut open: the colour of the oil on each side of the piston is its pressure
  cylinder(v, i, a, b, px) {
    const g = this.g, c = CYL[i], D = c.bore * 1.75, L = Math.hypot(b.x - a.x, b.z - a.z), barrel = c.stroke + 0.2, x0 = 0.11, xp = x0 + Math.min(c.stroke, Math.max(0, v.s[i]));
    g.save(); g.translate(a.x, a.z); g.rotate(Math.atan2(b.z - a.z, b.x - a.x));
    g.fillStyle = C.rod; g.strokeStyle = C.darker; g.lineWidth = 1.2 * px;
    g.beginPath(); g.rect(barrel - 0.03, -D * 0.29, L - barrel + 0.03, D * 0.58); g.fill(); g.stroke();
    g.fillStyle = C.darker; g.beginPath(); g.roundRect(-0.03, -D * 0.68, barrel + 0.05, D * 1.36, 0.03); g.fill();
    g.fillStyle = oilColour(v.pA[i]); g.fillRect(x0, -D / 2, xp - x0, D);
    g.fillStyle = oilColour(v.pB[i]); g.fillRect(xp, -D / 2, x0 + c.stroke + 0.03 - xp, D);
    g.fillStyle = C.rod; g.fillRect(xp, -D * 0.25, barrel - xp + 0.03, D * 0.5);
    g.fillStyle = C.darker; g.fillRect(xp - 0.022, -D / 2, 0.044, D);
    g.fillStyle = C.dark; g.fillRect(barrel - 0.03, -D * 0.72, 0.07, D * 1.44);
    g.restore();
  }

  tip(v, X, Z) {
    const g = this.g, x = X(v.tip.x), z = Z(v.tip.z);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, z, 5, 0, 7); g.stroke();
    g.strokeStyle = C.target; g.lineWidth = 2; g.beginPath(); g.arc(x, z, 5, 0, 7); g.stroke();
  }

  // Called every PLC cycle: remember where the tip went while grading
  follow(tip, grade) {
    if (grade === 1) this.trace.length = 0;
    if (grade !== 5) return;
    const l = this.trace[this.trace.length - 1];
    if (!l || Math.hypot(l[0] - tip.x, l[1] - tip.z) > 0.012) this.trace.push([tip.x, tip.z]);
  }
}
export const FONT = 'Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif';
