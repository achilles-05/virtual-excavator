// Rolling charts of the last 20 seconds. Pointing at a chart freezes all four and shows the values at that moment.
import { SERIES } from './colours.js';
import { FONT } from './scene.js';

const SPAN = 20, AX = ['Boom', 'Arm', 'Bucket'], three = AX.map((name, i) => ({ name, col: SERIES[i] }));
const load = (v) => {                                           // pressure on the side the pump feeds, highest of the three
  let p = 0; ['Boom', 'Arm', 'Bucket'].forEach((n, i) => { const y = v.io[`rValve${n}`]; if (Math.abs(y) > 0.1) p = Math.max(p, y > 0 ? v.pA[i] : v.pB[i]); }); return p;
};
const CHARTS = [
  { title: 'Valve commands', unit: '%', lo: -100, hi: 100, ticks: [-100, 0, 100], digits: 0, series: three, get: (v) => [v.io.rValveBoom, v.io.rValveArm, v.io.rValveBucket] },
  { title: 'Cylinder positions', unit: 'mm', lo: 0, hi: 1000, ticks: [0, 500, 1000], digits: 0, series: three, get: (v) => [v.hmi.rPosBoom, v.hmi.rPosArm, v.hmi.rPosBucket].map((x) => x * 1000) },
  { title: 'Position error', note: 'while position control is active', unit: 'mm', lo: -10, hi: 10, ticks: [-10, 0, 10], digits: 1, series: three, get: (v) => (v.hmi.xPosMode ? [v.hmi.rSetBoom - v.hmi.rPosBoom, v.hmi.rSetArm - v.hmi.rPosArm, v.hmi.rSetBucket - v.hmi.rPosBucket].map((x) => x * 1000) : [null, null, null]) },
  { title: 'Pump and heaviest load', unit: 'bar', lo: 0, hi: 250, ticks: [0, 100, 200], digits: 0, series: [{ name: 'Pump', col: '#6a4ce2' }, { name: 'Heaviest load', col: '#f2a600' }], get: (v) => [v.P, load(v)] },
];

export class Trends {
  constructor(host) {
    this.data = []; this.host = host; this.at = null; this.held = null;
    host.innerHTML = `<div class="tr-bar"><span class="tr-note"></span><button type="button" class="small" aria-pressed="false">Show as table</button></div><div class="tr-grid"></div><div class="tr-table" hidden></div>`;
    this.note = host.querySelector('.tr-note'); this.grid = host.querySelector('.tr-grid'); this.table = host.querySelector('.tr-table');
    const b = host.querySelector('button');
    b.onclick = () => { const t = this.table.hidden; this.table.hidden = !t; this.grid.hidden = t; b.setAttribute('aria-pressed', t); b.textContent = t ? 'Show as charts' : 'Show as table'; if (t) this.fillTable(); };
    this.charts = CHARTS.map((c) => {
      const f = document.createElement('figure'); f.innerHTML = '<figcaption><b></b><span class="unit"></span></figcaption><div class="keys"></div><div class="plot"><canvas tabindex="0"></canvas></div>';
      f.querySelector('b').textContent = c.title; f.querySelector('.unit').textContent = c.unit; const cv = f.querySelector('canvas'); cv.setAttribute('aria-label', `${c.title}, last 20 seconds. Use the left and right arrow keys to read values.`); cv.setAttribute('role', 'img');
      const keys = c.series.map((s) => { const k = document.createElement('span'); k.innerHTML = '<i></i><em></em> <strong></strong>'; k.querySelector('i').style.background = s.col; k.querySelector('em').textContent = s.name; f.querySelector('.keys').append(k); return k.querySelector('strong'); });
      cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); this.hold((e.clientX - r.left - 34) / (r.width - 40)); });
      cv.addEventListener('pointerleave', () => this.release()); cv.addEventListener('blur', () => this.release());
      cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); this.hold((this.at ?? 1) + (e.key === 'ArrowLeft' ? -0.01 : 0.01)); } else if (e.key === 'Escape') this.release(); });
      this.grid.append(f); return { ...c, cv, keys };
    });
  }
  hold(f) { this.at = Math.max(0, Math.min(1, f)); if (!this.held) this.held = this.data.slice(); this.note.textContent = 'Frozen while you point at a chart'; }
  release() { this.at = null; this.held = null; this.note.textContent = ''; }
  push(v) {
    const l = this.data[this.data.length - 1]; if (l && v.t < l.t) this.data.length = 0; if (l && v.t === l.t) return;
    this.data.push({ t: v.t, y: CHARTS.map((c) => c.get(v)) });
    while (this.data.length && this.data[0].t < v.t - SPAN) this.data.shift();
  }
  fillTable() {
    const d = this.held || this.data; if (!d.length) return; const end = d[d.length - 1].t, rows = [];
    for (let s = 0; s <= SPAN; s++) { const p = nearest(d, end - s); if (p) rows.push([s, p]); }
    const head = CHARTS.map((c) => c.series.map((x) => `<th>${c.title}<br>${x.name}, ${c.unit}</th>`).join('')).join('');
    this.table.innerHTML = `<table><thead><tr><th>Seconds ago</th>${head}</tr></thead><tbody>${rows.map(([s, p]) => `<tr><td>${s}</td>${CHARTS.map((c, i) => p.y[i].map((y) => `<td>${y === null ? '' : y.toFixed(c.digits)}</td>`).join('')).join('')}</tr>`).join('')}</tbody></table>`;
  }
  draw() {
    if (!this.table.hidden) { if ((this.n = (this.n || 0) + 1) % 30 === 0) this.fillTable(); return; }
    const d = this.held || this.data; if (!d.length) return;
    const end = d[d.length - 1].t, t0 = end - SPAN, r = Math.min(2, devicePixelRatio || 1), pick = this.at === null ? d[d.length - 1] : nearest(d, t0 + this.at * SPAN);
    this.charts.forEach((c, ci) => {
      const { cv } = c, W = cv.clientWidth, H = cv.clientHeight, g = cv.getContext('2d'); if (!W) return;
      if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
      const x0 = 34, x1 = W - 6, y0 = 8, y1 = H - 18, X = (t) => x0 + (t - t0) / SPAN * (x1 - x0), Y = (v) => y1 - (Math.max(c.lo, Math.min(c.hi, v)) - c.lo) / (c.hi - c.lo) * (y1 - y0);
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); g.font = `11px ${FONT}`; g.fillStyle = '#55636b'; g.textBaseline = 'middle'; g.lineWidth = 1;
      for (const k of c.ticks) { const y = Math.round(Y(k)) + 0.5; g.strokeStyle = k === 0 ? '#aab4ba' : '#dde3e6'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.textAlign = 'right'; g.fillText(k, x0 - 6, y); }
      g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText('20 s ago', x0, H - 3); g.textAlign = 'right'; g.fillText('now', x1, H - 3);
      g.lineWidth = 2; g.lineJoin = g.lineCap = 'round'; let any = false;
      c.series.forEach((s, si) => {
        g.strokeStyle = s.col; g.beginPath(); let pen = false;
        for (const p of d) { const y = p.y[ci][si]; if (y === null) { pen = false; continue; } any = true; if (pen) g.lineTo(X(p.t), Y(y)); else { g.moveTo(X(p.t), Y(y)); pen = true; } } g.stroke();
      });
      if (!any && c.note) { g.fillStyle = '#55636b'; g.textAlign = 'center'; g.fillText(`Shown ${c.note}`, (x0 + x1) / 2, y0 + 16); }
      if (this.at !== null) {
        const x = X(pick.t); g.strokeStyle = '#1d262b'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
        c.series.forEach((s, si) => { const y = pick.y[ci][si]; if (y === null) return; g.beginPath(); g.arc(x, Y(y), 4, 0, 7); g.fillStyle = s.col; g.fill(); g.strokeStyle = '#f7f9fa'; g.lineWidth = 2; g.stroke(); });
      }
      c.keys.forEach((k, si) => { const y = pick.y[ci][si], s = y === null ? '' : y.toFixed(c.digits); if (k.textContent !== s) k.textContent = s; });
    });
  }
}
function nearest(d, t) { let a = 0, b = d.length - 1; if (t < d[0].t - 0.5) return null; while (b - a > 1) { const m = (a + b) >> 1; if (d[m].t < t) a = m; else b = m; } return t - d[a].t < d[b].t - t ? d[a] : d[b]; }
