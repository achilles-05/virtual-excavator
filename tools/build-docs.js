// Fills the tables and drawings of the engineering pack from the code, so documents and program cannot drift apart.
// Everything between <!-- generated:name --> and <!-- /generated --> in docs/*.md is rewritten.
import { readFile, writeFile } from 'node:fs/promises';
import { loadPlcFromDisk } from '../sim/load.js';
import { Rig } from '../sim/rig.js';
import { Machine, HYD } from '../sim/machine.js';
import { GEO, CYL, armCyl, bucketCyl } from '../sim/geometry.js';
import { parseIo, CARDS } from '../sim/iolist.js';
import { schematicSvg } from '../hmi/schematic.js';
import { alarmText, ALL_CODES, MODES } from '../hmi/alarms.js';

const { files } = await loadPlcFromDisk(), src = (n) => files.find((f) => f.name.endsWith(n)).text;
const at = (name) => new URL(`../docs/${name}`, import.meta.url), n = (x, d = 0) => x.toFixed(d);
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const NAME = ['Boom', 'Arm', 'Bucket'], AX = [0, 1, 2], made = {};
const par = new Rig(files).par;

// ---- I/O list and settings, from the comments in the PLC source ----
made.io = table(['Signal', 'Type', 'Card', 'Meaning', 'Range'], parseIo(src('GVL_IO.st')).map((s) => [`\`${s.name}\``, s.dir, CARDS[s.card], s.what, s.range]));
made.settings = table(['Setting', 'Value', 'Meaning'], src('GVL_Par.st').split('(* Arm geometry')[0].split('\n').flatMap((l) => { const m = /^\s*(\w+)\s*:\s*\w+\s*:=\s*([^;]+);\s*\(\*\s*(.+?)\s*\*\)/.exec(l); return m ? [[`\`${m[1]}\``, m[2], m[3][0].toUpperCase() + m[3].slice(1)]] : []; }));
made.gains = table(['Setting per cylinder', ...NAME], [['lrVmax', 'Speed limit, m/s'], ['lrAcc', 'Lever ramp, m/s²'], ['lrFlowExt', 'Valve flow extending, l/min'], ['lrFlowRet', 'Valve flow retracting, l/min'], ['lrKp', 'Position gain, 1/s'], ['lrKi', 'Integral gain, 1/s²'], ['lrKd', 'Derivative gain']].map(([k, t]) => [`\`${k}\` ${t}`, ...AX.map((i) => par.AXIS[i][k])]));

// ---- What each event does in each mode, tried out on the running PLC program ----
const start = {
  Off: (r) => { r.op.key = false; r.run(0.05); }, Ready: () => {}, Manual: (r) => r.press('manual'), 'Auto Grade': (r) => r.press('auto'),
  Fault: (r) => { r.machine.fault.sensor[0] = 1; r.run(0.1); r.machine.repair(); r.run(0.1); }, 'E-stop': (r) => { r.op.estop = true; r.run(0.05); },
};
const event = {
  'Key on': (r) => { r.op.key = true; }, 'Manual button': (r) => r.press('manual'), 'Auto Grade button': (r) => r.press('auto'), 'Reset button': (r) => r.press('reset'),
  'Safety lever up': (r) => { r.op.pilot = false; }, 'Alarm': (r) => { r.machine.fault.sensor[0] = 1; }, 'Key off': (r) => { r.op.key = false; }, 'E-stop pressed': (r) => { r.op.estop = true; },
};
made.modes = table(['Mode', ...Object.keys(event)], Object.entries(start).map(([mode, go]) => [`**${mode}**`, ...Object.values(event).map((act) => {
  const r = new Rig(files); r.run(0.1); go(r); if (MODES[r.hmi.iMode] !== mode) throw new Error(`could not reach ${mode}`);
  act(r); r.run(0.1); return MODES[r.hmi.iMode] === mode ? '-' : MODES[r.hmi.iMode];
})]));

// ---- Alarms, the same texts the operator screen shows ----
made.alarms = ALL_CODES.filter((c) => c < 300 ? c % 100 === 1 : c !== 302 && c !== 303).map((c) => {
  const a = alarmText(c), group = c < 304 && c % 100 === 1, plain = (s) => (group ? s.replace(/^Boom/, 'One').replaceAll('the boom ', 'that ').replaceAll('boom ', '') : s);
  return `### ${group ? `${c}, ${c + 1}, ${c + 2}` : c}: ${plain(a.title)}\n\n${group ? 'The last digit names the cylinder: 1 boom, 2 arm, 3 bucket.\n\n' : ''}${table(['', ''], [['**What the PLC saw**', plain(a.seen)], ['**Likely cause**', plain(a.cause)], ['**First check**', plain(a.check)], ['**Machine now**', plain(a.safe)]])}`;
}).join('\n\n');

// ---- Sizing ----
const BARS = 250, kN = (bar, area) => bar * 1e5 * area / 1000, E = 2.1e11, I = (d) => Math.PI / 64 * d ** 4, TUBE = [0.125, 0.095, 0.078], V_MAX = [0.20, 0.18, 0.28];
// Buckling force of a pinned column made of a tube and a thinner rod. First root of tan(k1 L1)/k1 + tan(k2 L2)/k2 = 0.
function stepped(i) {
  const c = CYL[i], L1 = c.closed - 0.1, L2 = c.stroke + 0.1, e1 = E * (I(TUBE[i]) - I(c.bore)), e2 = E * I(c.rod);
  const f = (F) => { const a = Math.sqrt(F / e1), b = Math.sqrt(F / e2); return Math.sin(a * L1) * Math.cos(b * L2) * b + Math.sin(b * L2) * Math.cos(a * L1) * a; };
  for (let F = 1e3; ; F += 200) if (f(F) < 0) return F / 1000;
}
made.cylinders = table(['', ...NAME], [
  ['Bore / rod / stroke, mm', ...CYL.map((c) => `${n(c.bore * 1000)} / ${n(c.rod * 1000)} / ${n(c.stroke * 1000)}`)],
  ['Piston side / rod side area, cm²', ...CYL.map((c) => `${n(c.areaA * 1e4, 2)} / ${n(c.areaB * 1e4, 2)}`)],
  [`Push / pull at ${BARS} bar, kN`, ...CYL.map((c) => `${n(kN(BARS, c.areaA))} / ${n(kN(BARS, c.areaB))}`)],
  ['Top speed set in the PLC, m/s', ...AX.map((i) => n(par.AXIS[i].lrVmax, 2))],
  ['Speed limit of the data sheet, m/s', ...V_MAX.map((v) => n(v, 2))],
  ['Buckling safety, catalogue rule (bare rod)', ...CYL.map((c) => n(Math.PI ** 2 * E * I(c.rod) / (c.closed + c.stroke) ** 2 / 1000 / kN(BARS, c.areaA), 1))],
  ['Buckling safety, stiffer tube counted', ...AX.map((i) => n(stepped(i) / kN(BARS, CYL[i].areaA), 1))],
]);
const flow = (i, side) => par.AXIS[i].lrVmax * CYL[i][side] * 60000, sum = AX.reduce((a, i) => a + flow(i, 'areaA'), 0);
made.valves = table(['', ...NAME], [
  ['Flow for top speed, extending, l/min', ...AX.map((i) => n(flow(i, 'areaA')))], ['Spool flow chosen, port A, l/min', ...HYD.qExt.map((q) => n(q))],
  ['Flow for top speed, retracting, l/min', ...AX.map((i) => n(flow(i, 'areaB')))], ['Spool flow chosen, port B, l/min', ...HYD.qRet.map((q) => n(q, q % 1 ? 1 : 0))],
  ['Return flow while retracting, l/min (section limit 130)', ...AX.map((i) => n(flow(i, 'areaA')))],
]);
const visc = (t) => { const w = (v, T) => [Math.log10(Math.log10(v + 0.7)), Math.log10(T + 273.15)], [y1, x1] = w(46, 40), [y2, x2] = w(6.8, 100), b = (y1 - y2) / (x2 - x1); return 10 ** 10 ** (y1 + b * x1 - b * Math.log10(t + 273.15)) - 0.7; };
made.oil = table(['Oil temperature', ...[20, 45, 53, 70, 80].map((t) => `${t} °C`)], [['Viscosity of ISO VG 46, mm²/s', ...[20, 45, 53, 70, 80].map((t) => n(visc(t)))], ['What it means', 'cold start', 'start of the demo', 'hottest in the long runs', 'warning, 60% speed', 'trip']]);

// What the machine can do with these parts, from the arm geometry.
const o = [0, 0]; let arm = 0, bucket = 0;
for (let t = -160; t < -10; t++) { armCyl(t * Math.PI / 180, o); arm = Math.max(arm, Math.abs(o[1])); }
for (let t = -145; t < 30; t++) { bucketCyl(t * Math.PI / 180, o); if (o[0] > CYL[2].closed && o[0] < CYL[2].closed + CYL[2].stroke) bucket = Math.max(bucket, Math.abs(o[1])); }
const reach = new Machine({ soil: false, noise: false }); let need = [0, 0];
for (let b = 0.02; b < 0.9; b += 0.02) for (const k of [0.1, 0.2, 0.3, 0.4, 0.5]) { reach.reset([b, 0.02, k]); reach.soil.load = GEO.bucket.capacity; reach._kin(); reach._balance(); const p = reach.pA[0] / 1e5; if (p > need[0]) need = [p, reach.tip.x]; }
const top = par.PUMP_MAX, far = { ground: 0, deep: 0, high: 0 }, pose = new Machine({ soil: false, noise: false });
for (let b = 0; b <= CYL[0].stroke; b += 0.03) for (let a = 0; a <= CYL[1].stroke; a += 0.03) for (let k = 0; k <= CYL[2].stroke; k += 0.04) { pose.reset([b, a, k]); const { x, z } = pose.tip; if (Math.abs(z) < 0.03) far.ground = Math.max(far.ground, x); far.deep = Math.max(far.deep, -z); far.high = Math.max(far.high, z); }
made.machine = table(['Item', 'Value'], [
  ['Class', '6 t excavator, own geometry, no real model copied'],
  ['Length of boom, arm, bucket', [GEO.boom, GEO.arm, GEO.bucket].map((l) => `${n(l.len, 2)} m`).join(', ')],
  ['Weight of boom, arm, bucket', [GEO.boom, GEO.arm, GEO.bucket].map((l) => `${l.mass} kg`).join(', ')],
  ['Bucket', `${n(GEO.bucket.width * 1000)} mm wide, ${GEO.bucket.capacity} m³`],
  ['Bucket tip can reach', `${n(far.ground, 1)} m out at ground level, ${n(far.deep, 1)} m deep, ${n(far.high, 1)} m high`],
  ['Pump', '45 cm³ at 2000 rpm, 90 l/min, up to 230 bar in use'],
  ['PLC task', 'every 10 ms, 57 signals to the machine and the screen'],
]);
made.work = table(['Job', 'Result'], [
  ['Boom holds a full bucket (0.17 m³, about 270 kg) with the arm stretched out', `needs ${n(need[0])} bar, ${top} bar available`],
  [`Largest digging force at the bucket tip, arm cylinder at ${top} bar`, `${n(kN(top, CYL[1].areaA) * arm / (GEO.arm.len + GEO.bucket.len), 1)} kN`],
  [`Largest digging force at the bucket tip, bucket cylinder at ${top} bar`, `${n(kN(top, CYL[2].areaA) * bucket / GEO.bucket.len, 1)} kN`],
]);
made.pump = table(['Quantity', 'Calculation', 'Result'], [
  ['Pump flow', '45 cm³ x 2000 rpm', '90 l/min'],
  ['Largest single demand', 'boom up at top speed', `${n(flow(0, 'areaA'))} l/min, fits`],
  ['All three at top speed', AX.map((i) => n(flow(i, 'areaA'))).join(' + '), `${n(sum)} l/min, twice the pump flow, so the PLC shares`],
  ['Pressure setting', 'heaviest load + 20 bar', `14 to ${top} bar`],
  ['Hydraulic power at the corner', `90 l/min x ${top} bar / 600`, `${n(90 * top / 600, 1)} kW`],
  ['Shaft power at 88% efficiency', `${n(90 * top / 600, 1)} / 0.88`, `${n(90 * top / 600 / 0.88)} kW`],
]);
const warm = (HYD.tank.walls + HYD.tank.cooler) * (HYD.tank.fanFull - HYD.tank.ambient) / 1000;
made.cooler = `The cooler and tank walls remove ${n(warm)} kW at ${HYD.tank.fanFull} °C oil and ${HYD.tank.ambient} °C air.`;

// ---- Drawings ----
await writeFile(at('schematic.svg'), schematicSvg({ doc: true }));
await writeFile(at('state-diagram.svg'), stateDiagram());
function stateDiagram() {
  const INK = '#1d262b', INK2 = '#55636b', RED = '#b3191f';
  const box = (x, y, w, h, name, sub, fill, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${fill}" stroke="${fill === '#fff' ? INK : fill}" stroke-width="1.8"/><text x="${x + w / 2}" y="${y + h / 2 - 2}" text-anchor="middle" font-size="17" font-weight="600" fill="${c}">${name}</text><text x="${x + w / 2}" y="${y + h / 2 + 16}" text-anchor="middle" font-size="12" fill="${c}">${sub}</text>`;
  const way = (d, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" marker-end="url(#${c === INK ? 'a' : 'r'})"/>`;
  const t = (x, y, s, a = 'middle', c = INK) => `<text x="${x}" y="${y}" text-anchor="${a}" fill="${c}">${s}</text>`;
  const head = (id, c) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 470" font-family="Bahnschrift, 'DIN Alternate', 'Segoe UI', Arial, sans-serif" font-size="13.5" role="img" aria-label="State diagram of the operating modes">
<defs>${head('a', INK)}${head('r', RED)}</defs><rect width="1080" height="470" fill="#fff"/>
<rect x="206" y="46" width="622" height="344" rx="12" fill="#f3f6f7" stroke="#b6c0c6" stroke-width="1.4" stroke-dasharray="7 5"/>
${way('M136 208H254')}${t(170, 200, 'Key on')}${way('M206 232H136')}${t(170, 251, 'Key off')}
${way('M306 178V98H610')}${t(455, 90, 'Manual button *')}${way('M610 122H352V178')}${t(480, 140, 'Safety lever up')}
${way('M306 254V338H610')}${t(455, 357, 'Auto Grade button *')}${way('M610 314H352V254')}${t(480, 304, 'Safety lever up')}
${way('M662 140V292')}${t(652, 220, 'Auto Grade button *', 'end')}${way('M698 292V140')}${t(708, 220, 'Manual button *', 'start')}
${way('M828 110H906', RED)}${t(866, 101, 'Alarm', 'middle', RED)}${way('M828 322H906', RED)}${t(866, 313, 'Pressed', 'middle', RED)}
${way('M976 78V20H230V188H254')}${t(604, 36, 'Fault repaired, then Reset')}
${way('M976 354V416H230V230H254')}${t(604, 409, 'Button released, then Reset')}
${box(26, 164, 110, 92, 'Off', 'key off', '#fff', INK)}${box(254, 178, 150, 76, 'Ready', 'valves closed', '#fff', INK)}
${box(610, 74, 160, 66, 'Manual', 'levers set the speed', INK, '#fff')}${box(610, 292, 160, 66, 'Auto Grade', 'tip follows a line', INK, '#fff')}
${box(906, 78, 146, 64, 'Fault', 'safe state', RED, '#fff')}${box(906, 290, 146, 64, 'E-stop', 'safe state', RED, '#fff')}
${t(26, 446, '* only with all levers centred and the safety lever down. Dark modes are the only ones in which valves can open.', 'start', INK2)}
${t(26, 464, 'Order of priority: emergency stop, key, alarm, buttons. The emergency stop works in every mode, also in Off and Fault.', 'start', INK2)}
</svg>
`;
}

// ---- Write everything into the documents ----
const used = new Set();
for (const f of ['engineering-pack.md', 'sizing.md', 'commissioning.md', 'service-guide.md']) {
  const text = await readFile(at(f), 'utf8');
  await writeFile(at(f), text.replace(/<!-- generated:(\w+) -->[\s\S]*?<!-- \/generated -->/g, (_, k) => { if (!made[k]) throw new Error(`${f}: nothing called ${k}`); used.add(k); return `<!-- generated:${k} -->\n${made[k]}\n<!-- /generated -->`; }));
}
const idle = Object.keys(made).filter((k) => !used.has(k));
console.log(`Documents filled: ${[...used].join(', ')}.${idle.length ? ` Not used anywhere: ${idle.join(', ')}.` : ''} Drawings: schematic.svg, state-diagram.svg`);
