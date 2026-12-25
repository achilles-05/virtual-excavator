// Hydraulic circuit in ISO 1219 style. One drawing, two uses: live on the operator screen,
// where colours, spools and pistons follow the simulation, and as a file for the engineering pack.
import { oilColour, RETURN, PILOT, SERIES } from './colours.js';
import { CYL } from '../sim/geometry.js';

const INK = '#1d262b', INK2 = '#55636b', OFF = '#98a5ac', X0 = [430, 680, 930], NAME = ['Boom', 'Arm', 'Bucket'];
const F = 'font-family="Bahnschrift, DIN Alternate, Segoe UI, sans-serif"';
const YP = 232, YT = 272, WORK = '#c2302c';                  // pressure and return rails

const ln = (d, a = '') => `<path d="${d}" ${a}/>`;
const thin = `fill="none" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"`;
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 12}" fill="${o.fill || INK}" text-anchor="${o.at || 'start'}" ${o.w ? `font-weight="${o.w}"` : ''} ${o.k ? `data-k="${o.k}"` : ''}>${s}</text>`;
const pipe = (k, d, col, dash = '') => `<path data-k="${k}" d="${d}" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round" ${dash}/>`;
const flow = (k, d) => `<path data-k="${k}" d="${d}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 12" stroke-linecap="round" opacity="0"/>`;
const arrow = (x1, y1, x2, y2, s = 4) => {
  const a = Math.atan2(y2 - y1, x2 - x1), p = (b) => `${(x2 - s * 1.7 * Math.cos(a + b)).toFixed(1)} ${(y2 - s * 1.7 * Math.sin(a + b)).toFixed(1)}`;
  return `M${x1} ${y1}L${x2} ${y2}M${p(0.42)}L${x2} ${y2}L${p(-0.42)}`;
};
const tank = (x, y) => ln(`M${x - 9} ${y}V${y + 8}H${x + 9}V${y}`, thin);
const spring = (x, y, w) => { let d = `M${x} ${y}`; for (let i = 1; i <= 5; i++) d += `L${(x + w * i / 5).toFixed(1)} ${y + (i === 5 ? 0 : i % 2 ? -4 : 4)}`; return d; };
const item = (n, x, y) => `<g><circle cx="${x}" cy="${y}" r="9" fill="#fff" stroke="${INK}" stroke-width="1.2"/>${text(x, y + 4, n, { at: 'middle', size: 11, w: 600 })}</g>`;

function section(i, doc) {
  const x = X0[i], a = x - 82, b = x + 8.5, p = x - 8.5, y = 138, s = 34;
  const lineA = `M${p} ${y}V122H${a}V60`, lineB = `M${b} 60V${y}`, work = doc ? WORK : INK, px = a + [0.62, 0.41, 0.66][i] * 94;
  let o = `<g>`;
  // Lines first, so symbols sit on top
  o += pipe(`p${i}`, `M${p} ${YP}V${y + s}`, work) + pipe(`t${i}`, `M${b} ${y + s}V${YT}`, RETURN) + pipe(`a${i}`, lineA, work) + pipe(`b${i}`, lineB, work);
  o += flow(`fp${i}`, `M${p} ${YP}V${y + s}`) + flow(`ft${i}`, `M${b} ${y + s}V${YT}`) + flow(`fa${i}`, lineA) + flow(`fb${i}`, lineB);
  o += `<circle cx="${p}" cy="${YP}" r="3.6" fill="${INK}"/><circle cx="${b}" cy="${YT}" r="3.6" fill="${INK}"/>`;
  // Cylinder: barrel, both oil chambers, piston and rod. The piston position is live.
  o += `<rect data-k="ca${i}" x="${x - 90}" y="26" width="${(px - x + 90).toFixed(1)}" height="34" fill="${oilColour(80)}"/><rect data-k="cb${i}" x="${px.toFixed(1)}" y="26" width="${(x + 20 - px).toFixed(1)}" height="34" fill="${oilColour(15)}"/>`;
  o += `<rect x="${x - 90}" y="26" width="110" height="34" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  o += `<g data-k="rod${i}" transform="translate(${px.toFixed(1)} 0)"><rect x="0" y="37.5" width="106" height="11" fill="#f4f7f8" stroke="${INK}" stroke-width="1.3"/><rect x="-4" y="26" width="8" height="34" fill="${INK}"/></g>`;
  // Port relief valves with anti-cavitation function
  for (const [q, d] of [[a, -1], [b, 1]]) {
    const c = q + d * 25;
    o += ln(`M${q} 74H${q + d * 18}`, thin) + `<circle cx="${q}" cy="74" r="2.6" fill="${INK}"/><rect x="${c - 7}" y="67" width="14" height="14" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln(arrow(c - d * 5, 74, c + d * 5, 74, 2.6), thin) + ln(`M${c + d * 7} 74h${d * 5}v10`, thin) + ln(`M${c + d * 12 - 5} 84v4h10v-4`, thin);
  }
  // Load-holding valves: a ball on its seat, lifted by pilot oil
  for (const [q, k] of [[a, 'ha'], [b, 'hb']]) {
    o += `<rect x="${q - 12}" y="92" width="24" height="24" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln(`M${q - 7} 102L${q} 111L${q + 7} 102`, thin) + `<circle data-k="${k}${i}" cx="${q}" cy="102" r="5" fill="${INK}"/>`;
  }
  // Pressure compensator in the P line
  o += `<rect x="${p - 9}" y="196" width="18" height="18" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln(arrow(p, 212, p, 198, 3), thin) + ln(spring(p - 23, 205, 14), thin);
  // Proportional spool: the three boxes slide so the active one sits on the ports
  const bx = (k) => x + k * s - s / 2;
  o += `<g data-k="sp${i}"><rect x="${bx(-1)}" y="${y}" width="${3 * s}" height="${s}" fill="#fff" stroke="${INK}" stroke-width="1.6"/>` + ln(`M${bx(0)} ${y}v${s}M${bx(1)} ${y}v${s}`, thin);
  o += ln(`M${bx(-1)} ${y - 4}h${3 * s}M${bx(-1)} ${y + s + 4}h${3 * s}`, `fill="none" stroke="${INK}" stroke-width="1.1"`);
  o += ln(arrow(p - s, y + s - 1, p - s, y + 2) + arrow(b - s, y + 1, b - s, y + s - 2), thin);
  o += ln(arrow(p + s, y + s - 1, b + s - 1, y + 2) + arrow(p + s, y + 1, b + s - 1, y + s - 2), thin);
  for (const q of [p, b]) o += ln(`M${q} ${y}v8M${q - 4} ${y + 8}h8M${q} ${y + s}v-8M${q - 4} ${y + s - 8}h8`, thin);
  for (const d of [-1, 1]) {
    const e = x + d * 1.5 * s, c = e + d * 21;
    o += ln(spring(e, y + 27, d * 12), thin) + `<rect x="${c - 9}" y="${y + 3}" width="18" height="16" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln(`M${e} ${y + 11}H${c - d * 9}M${c - 5} ${y + 19}L${c + 5} ${y + 3}`, thin) + ln(arrow(c - 11, y + 22, c + 11, y - 1, 3), thin);
  }
  o += `</g>`;
  // Names and live numbers
  o += `<rect x="${x - 90}" y="9" width="10" height="10" rx="2" fill="${SERIES[i]}"/>` + text(x - 75, 18.5, NAME[i], { size: 14, w: 600 });
  if (doc) {
    const c = CYL[i];
    o += text(x - 66 + NAME[i].length * 8.7, 18.5, `${(c.bore * 1000).toFixed(0)}/${(c.rod * 1000).toFixed(0)} x ${(c.stroke * 1000).toFixed(0)}`, { fill: INK2, size: 12 });
  } else {
    o += text(x - 84, 47.5, '', { k: `na${i}`, size: 12, w: 600 }) + text(x + 14, 72 - 45 + 21, '', { k: `nb${i}`, size: 12, w: 600, at: 'end' });
    o += text(x + 126, 18.5, '', { k: `ma${i}`, at: 'end', fill: INK2 });
    o += text(x + 22, 190, '', { k: `sq${i}`, size: 12.5, w: 600 }) + text(x + 22, 205, '', { k: `sy${i}`, fill: INK2 });
    o += `<g data-k="fv${i}" style="display:none"><rect x="${x - 88}" y="${y - 9}" width="176" height="${s + 14}" rx="5" fill="none" stroke="#dc3c3d" stroke-width="2.4" stroke-dasharray="7 4"/>${text(x + 92, y - 1, 'stuck', { fill: '#b3191f', w: 600 })}</g>`;
    o += `<g data-k="fc${i}" style="display:none"><rect x="${x - 96}" y="21" width="122" height="44" rx="5" fill="none" stroke="#dc3c3d" stroke-width="2.4" stroke-dasharray="7 4"/>${text(x + 32, 32, 'leaking', { fill: '#b3191f', w: 600 })}</g>`;
  }
  return o + `</g>`;
}

export function schematicSvg({ doc = false } = {}) {
  const W = 1080, H = doc ? 560 : 322;
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${F} role="img" aria-label="Hydraulic circuit: pump, three proportional valves with load-holding valves, and three cylinders">`;
  if (doc) o += `<rect width="${W}" height="${H}" fill="#fff"/>`;
  // Rails
  o += pipe('P', `M143 ${YP}H${X0[2] - 8.5}`, doc ? WORK : INK) + pipe('T', `M${X0[2] + 8.5} ${YT}H206V288`, RETURN) + pipe('S', `M58 288V${YP}H96`, RETURN);
  o += flow('fP', `M154 ${YP}H${X0[2] - 8.5}`) + flow('fT', `M${X0[2] + 8.5} ${YT}H206V288`) + flow('fS', `M58 288V${YP}H96`);
  // Pilot oil: solenoid valve and dashed line to every load-holding valve
  const pilot = X0.flatMap((x) => [x - 82, x + 8.5]).map((q) => `M${q + 18} 85V104H${q + 12}`).join('');
  o += `<path data-k="X" d="M189 74V60H232V85H${X0[2] + 26.5}${pilot}" fill="none" stroke="${doc ? PILOT : OFF}" stroke-width="1.7" stroke-dasharray="6 4"/>`;
  o += ln(`M189 ${YP}V96`, thin) + `<circle cx="189" cy="${YP}" r="3.6" fill="${INK}"/>` + ln('M202 96V104M196 104v5h12v-5', thin);
  o += `<rect x="150" y="74" width="60" height="22" fill="#fff" stroke="${INK}" stroke-width="1.4"/>` + ln('M180 74v22', thin) + ln(arrow(159, 95, 159, 76, 3) + 'M172 96v-6M168 90h8' + arrow(189, 75, 202, 95, 3) + 'M189 96v-6M185 90h8', thin) + ln(spring(210, 85, 14), thin);
  o += `<rect x="134" y="78" width="16" height="14" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln('M137 92L147 78', thin);
  o += text(20, 82, 'Pilot oil', { size: 14, w: 600 }) + (doc ? '' : text(20, 98, '', { k: 'np', w: 600 }));
  // Engine, pump with electric pressure control, tank
  o += `<rect x="104" y="148" width="32" height="28" fill="#fff" stroke="${INK}" stroke-width="1.4"/>` + text(120, 167, 'M', { at: 'middle', size: 14, w: 600 }) + ln(`M117.5 176V${YP - 24}M122.5 176V${YP - 24}`, thin);
  o += `<circle cx="120" cy="${YP}" r="24" fill="#fff" stroke="${INK}" stroke-width="1.8"/><path d="M144 ${YP}L131 ${YP - 8}V${YP + 8}Z" fill="${INK}"/>` + ln(arrow(98, YP + 26, 142, YP - 26, 4.5), thin);
  o += `<rect x="103" y="${YP + 29}" width="34" height="18" fill="#fff" stroke="${INK}" stroke-width="1.3"/>` + ln(`M120 ${YP + 24}V${YP + 29}M137 ${YP + 38}h8`, thin) + `<rect x="145" y="${YP + 31}" width="16" height="14" fill="#fff" stroke="${INK}" stroke-width="1.2"/>` + ln(`M148 ${YP + 45}L158 ${YP + 31}`, thin) + ln(arrow(143, YP + 49, 163, YP + 28, 3), thin) + text(120, YP + 42, 'ER72', { at: 'middle', size: 10.5 });
  o += tank(58, 284) + tank(206, 284);
  // Main relief valve
  o += ln(`M250 ${YP}V${YT}`, thin) + `<circle cx="250" cy="${YP}" r="3.6" fill="${INK}"/><circle cx="250" cy="${YT}" r="3.6" fill="${INK}"/><rect x="241" y="243" width="18" height="18" fill="#fff" stroke="${INK}" stroke-width="1.3"/>` + ln(arrow(250, 245, 250, 259, 3), thin) + ln(spring(259, 252, 13), thin) + ln('M250 238H235V252H241', thin + ' stroke-dasharray="3 2"');
  // Cooler and filter in the return line
  o += `<g data-k="cooler"><path d="M318 ${YT - 14}L332 ${YT}L318 ${YT + 14}L304 ${YT}Z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>` + ln(arrow(318, YT - 4, 318, YT - 22, 3) + arrow(318, YT + 4, 318, YT + 22, 3), thin) + `</g>`;
  o += `<path d="M282 ${YT - 12}L294 ${YT}L282 ${YT + 12}L270 ${YT}Z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>` + ln(`M282 ${YT - 12}V${YT + 12}`, thin + ' stroke-dasharray="3 2.5"');
  o += section(0, doc) + section(1, doc) + section(2, doc);
  if (!doc) {
    o += text(20, 160, 'Pump', { size: 14, w: 600 }) + text(20, 177, '', { k: 'nP', w: 600 }) + text(20, 192, '', { k: 'nQ', fill: INK2 }) + text(20, 207, '', { k: 'nS', fill: INK2 });
    o += text(170, YP + 42, '', { k: 'mA', fill: INK2, size: 11 }) + text(58, 310, '', { k: 'nT', at: 'middle', w: 600 });
    o += `<g data-k="fpump" style="display:none"><circle cx="120" cy="${YP}" r="32" fill="none" stroke="#dc3c3d" stroke-width="2.4" stroke-dasharray="7 4"/>${text(146, YP - 26, 'worn', { fill: '#b3191f', w: 600 })}</g>`;
    o += `<g data-k="fcool" style="display:none"><circle cx="318" cy="${YT}" r="26" fill="none" stroke="#dc3c3d" stroke-width="2.4" stroke-dasharray="7 4"/>${text(318, YT + 40, 'blocked', { fill: '#b3191f', w: 600, at: 'middle' })}</g>`;
    o += key(770, 306);
  } else o += notes();
  return o + '</svg>';
}

function key(x, y) {
  let o = text(x, y + 4, 'Oil pressure', { fill: INK2 });
  for (let i = 0; i <= 25; i++) o += `<rect x="${x + 72 + i * 5}" y="${y - 5}" width="5.4" height="10" fill="${oilColour(i * 10)}"/>`;
  return o + text(x + 208, y + 4, '0 to 250 bar', { fill: INK2 });
}

const PARTS = [
  ['1', 'Variable pump', 'A10VO 45, ER72 pressure control, 14 to 250 bar'],
  ['2', 'Main relief valve', 'Set to 265 bar, protects the pump line'],
  ['3', 'Pilot oil valve', 'Solenoid valve. Off closes every load-holding valve'],
  ['4', 'Proportional spool', 'M4-12 section, closed centre, spring centred'],
  ['5', 'Pressure compensator', 'Keeps 10 bar across the spool, so flow follows opening'],
  ['6', 'Load-holding valve', 'Seat valve at each port, opened by pilot oil'],
  ['7', 'Port relief valve', 'Set to 250 bar, with anti-cavitation function'],
  ['8', 'Cylinder', 'CDH1, with position and pressure sensors'],
  ['9', 'Cooler and filter', 'In the return line, 50 to 58 °C fan control'],
];
function notes() {
  const x = X0[0];
  let o = item('1', 86, YP - 26) + item('2', 284, 238) + item('3', 142, 62) + item('4', x + 92, 134) + item('5', x - 42, 200) + item('6', x - 108, 112) + item('7', x - 122, 60) + item('8', x + 138, 30) + item('9', 344, 294);
  o += ln('M40 336H1040', `stroke="${INK}" stroke-width="1"`);
  PARTS.forEach(([n, name, what], i) => {
    const cx = 50 + (i % 2) * 500, cy = 362 + Math.floor(i / 2) * 27;
    o += item(n, cx, cy) + text(cx + 18, cy + 4.5, name, { w: 600, size: 13 }) + text(cx + 162, cy + 4.5, what, { fill: INK2, size: 12 });
  });
  o += text(40, 516, 'Sensors: position on each cylinder, pressure on both cylinder ports, pump pressure and tank temperature. All 4 to 20 mA.', { fill: INK2, size: 12 });
  o += text(40, 536, 'Red: working pressure. Blue: return and suction. Dashed: pilot oil. Part choices come from public data sheets and still need checking by the supplier.', { fill: INK2, size: 12 });
  return o;
}

export class Schematic {
  constructor(host) {
    host.innerHTML = schematicSvg(); this.e = {}; this.off = {}; this.txt = {};
    for (const n of host.querySelectorAll('[data-k]')) this.e[n.dataset.k] = n;
    this.last = 0;
  }
  set(k, attr, val) { const id = k + attr; if (this.txt[id] !== val) { this.txt[id] = val; this.e[k].setAttribute(attr, val); } }
  say(k, s) { if (this.txt[k] !== s) { this.txt[k] = s; this.e[k].textContent = s; } }
  show(k, on) { const id = k + '?'; if (this.txt[id] !== on) { this.txt[id] = on; this.e[k].style.display = on ? '' : 'none'; } }
  move(k, lpm, dt) {                                          // dashes travel with the oil
    this.off[k] = ((this.off[k] || 0) - Math.sign(lpm) * Math.min(110, Math.abs(lpm) * 2.2) * dt) % 16;
    this.set(k, 'opacity', Math.abs(lpm) > 0.6 ? 0.95 : 0); this.set(k, 'stroke-dashoffset', this.off[k].toFixed(1));
  }
  update(v, dt) {
    const open = v.hold > 0.5, still = matchMedia('(prefers-reduced-motion: reduce)').matches; if (still) dt = 0;
    this.set('P', 'stroke', oilColour(v.P)); this.set('X', 'stroke', v.io.xPilotValve ? PILOT : OFF); this.say('np', v.io.xPilotValve ? 'on' : 'off');
    let back = 0, sum = 0;
    for (let i = 0; i < 3; i++) {
      const c = CYL[i], qa = v.v[i] * c.areaA * 6e4, qb = v.v[i] * c.areaB * 6e4, f = Math.max(0, Math.min(1, v.s[i] / c.stroke)), px = X0[i] - 82 + f * 94;
      const mv = Math.abs(v.v[i]) > 0.002 && open, ret = mv ? (qa > 0 ? qb : -qa) : 0; back += ret; sum += v.qIn[i];
      this.set(`a${i}`, 'stroke', oilColour(v.pA[i])); this.set(`b${i}`, 'stroke', oilColour(v.pB[i])); this.set(`p${i}`, 'stroke', oilColour(v.P));
      this.set(`ca${i}`, 'fill', oilColour(v.pA[i])); this.set(`cb${i}`, 'fill', oilColour(v.pB[i]));
      this.set(`ca${i}`, 'width', (px - X0[i] + 90).toFixed(1)); this.set(`cb${i}`, 'x', px.toFixed(1)); this.set(`cb${i}`, 'width', (X0[i] + 20 - px).toFixed(1));
      this.set(`rod${i}`, 'transform', `translate(${px.toFixed(1)} 0)`);
      this.set(`sp${i}`, 'transform', `translate(${(v.x[i] * 34).toFixed(1)} 0)`);
      this.set(`ha${i}`, 'cy', open ? 98.5 : 103); this.set(`hb${i}`, 'cy', open ? 98.5 : 103);
      this.move(`fa${i}`, mv ? qa : 0, dt); this.move(`fb${i}`, mv ? qb : 0, dt); this.move(`fp${i}`, v.qIn[i], dt); this.move(`ft${i}`, ret, dt);
      this.say(`na${i}`, px - X0[i] > -48 ? `${v.pA[i].toFixed(0)} bar` : v.pA[i].toFixed(0)); this.say(`nb${i}`, '');
      this.e[`na${i}`].setAttribute('fill', v.pA[i] > 105 ? '#fff' : INK);
      const io = v.io, mA = io[`rPos${NAME[i]}_mA`]; this.say(`ma${i}`, `sensor ${mA.toFixed(1)} mA`);
      this.e[`ma${i}`].setAttribute('fill', mA < 3.6 || mA > 20.8 ? '#b3191f' : INK2);
      this.say(`sq${i}`, `${v.qIn[i].toFixed(0)} l/min`); this.say(`sy${i}`, `spool ${(v.x[i] * 100).toFixed(0)} %`);
      this.show(`fv${i}`, v.fault.stuck[i]); this.show(`fc${i}`, v.fault.seal[i]);
    }
    this.move('fP', sum, dt); this.move('fT', back, dt); this.move('fS', v.q, dt);
    this.say('nP', `${v.P.toFixed(0)} bar`); this.say('nQ', `${v.q.toFixed(0)} l/min`); this.say('nS', `${(v.swash * 100).toFixed(0)} % stroke`); this.say('mA', `${v.io.rPumpSol_mA.toFixed(0)} mA`); this.say('nT', `${v.T.toFixed(0)} °C`);
    this.show('fpump', v.fault.pump); this.show('fcool', v.fault.cooler);
  }
}
