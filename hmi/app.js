// Operator screen: controls, alarms, tabs and the guided tour. The machine and the PLC live behind openSource().
import { openSource } from './source.js';
import { Scene, FONT } from './scene.js';
import { Schematic } from './schematic.js';
import { Trends } from './trends.js';
import { CodeView } from './code.js';
import { alarmText, MODES, FAULTS, AXIS } from './alarms.js';
import { SERIES } from './colours.js';
import { parseIo, CARDS } from '../sim/iolist.js';
import { CYL } from '../sim/geometry.js';

const $ = (s) => document.querySelector(s);
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const src = await openSource().catch((e) => { document.body.prepend(make('p', 'empty', `The demo could not start: ${e.message}. Open it through a web server, not as a file.`)); throw e; });
const op = src.op, scene = new Scene($('#scene')), hyd = new Schematic($('#p-hyd')), trends = new Trends($('#p-tr')), code = new CodeView($('#p-code'), src);
const hand = [0, 0, 0], keys = [0, 0, 0], script = [0, 0, 0];             // lever positions from pointer, keyboard and tour
const ui = { axis: 0, auto: null, wake: 0, broken: null, seen: 0, mode: -1, tab: 'hyd', tour: null, pose: null, line: false, pass: { depth: 0.3, slope: 0 }, err: [], lastSay: 0 };
let now = 0;

// ---------------------------------------------------------------- mode strip, tabs, gauges
const modes = MODES.map((m) => { const li = make('li', '', m); $('.modes').append(li); return li; });
const TABS = [['hyd', 'Hydraulics'], ['tr', 'Trends'], ['code', 'PLC code, live'], ['sig', 'Signals'], ['log', 'Event log']];
for (const [id, name] of TABS) { const b = make('button', '', name); b.type = 'button'; b.role = 'tab'; b.id = `t-${id}`; b.setAttribute('aria-controls', `p-${id}`); b.onclick = () => tab(id); $('.tabs').append(b); }
function tab(id) { ui.tab = id; for (const [t] of TABS) { $(`#t-${t}`).setAttribute('aria-selected', t === id); $(`#p-${t}`).hidden = t !== id; } if (id === 'code' && src.view) code.draw(); }
tab('hyd');

function gauge(name, unit, max, zones) {
  const g = make('div', 'gauge'), y = (v) => 84 - 80 * Math.min(1, v / max);
  g.innerHTML = `<svg width="40" height="88" viewBox="0 0 40 88" aria-hidden="true"><rect x="8" y="4" width="13" height="80" fill="#c2ccd1"/>${zones.map(([a, b, c]) => `<rect x="8" y="${y(b)}" width="13" height="${y(a) - y(b)}" fill="${c}"/>`).join('')}<rect x="8" y="4" width="13" height="80" fill="none" stroke="#55636b"/><path class="set" d="M4 0H25" stroke="#5b34d6" stroke-width="2.5" visibility="hidden"/><path class="now" d="M22 0L34-6V6Z" fill="#1d262b"/></svg><b></b><span></span>`;
  g.querySelector('span').textContent = name; $('.gauges').append(g); const b = g.querySelector('b'), p = g.querySelector('.now'), s = g.querySelector('.set');
  return (v, set, state = '') => { p.setAttribute('transform', `translate(0 ${y(v).toFixed(1)})`); if (set !== undefined) { s.setAttribute('transform', `translate(0 ${y(set).toFixed(1)})`); s.setAttribute('visibility', 'visible'); } const t = `${v.toFixed(0)} ${unit}`; if (b.textContent !== t) b.textContent = t; if (g.className !== `gauge ${state}`) g.className = `gauge ${state}`; };
}
const NORMAL = '#e7edf0';
const gP = gauge('Pump', 'bar', 250, [[14, 230, NORMAL]]), gQ = gauge('Flow', 'l/min', 100, [[0, 85, NORMAL]]), gT = gauge('Oil temp', '°C', 100, [[20, 70, NORMAL], [70, 80, '#fbd27a'], [80, 100, '#e79a9b']]);

// ---------------------------------------------------------------- levers and keys
const LEVERS = [['Boom', 'Lower', 'Raise', 'A', 'Q'], ['Arm', 'Reach out', 'Pull in', 'W', 'S'], ['Bucket', 'Dump', 'Curl in', 'E', 'D']];
const knobs = LEVERS.map(([name, minus, plus, km, kp], i) => {
  const d = make('div', 'lever'); d.innerHTML = '<b><i></i></b><div class="track" role="slider" tabindex="0" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"><span><kbd></kbd><em style="font-style:normal"></em></span><span><em style="font-style:normal"></em><kbd></kbd></span><div class="knob"></div></div>';
  d.querySelector('b').append(name); d.querySelector('i').style.background = SERIES[i]; const t = d.querySelector('.track'), k = t.querySelector('.knob'), sp = t.querySelectorAll('span');
  t.setAttribute('aria-label', `${name} lever, ${minus.toLowerCase()} to ${plus.toLowerCase()}`); sp[0].children[0].textContent = km; sp[0].children[1].textContent = minus; sp[1].children[0].textContent = plus; sp[1].children[1].textContent = kp;
  const at = (e) => { const r = t.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2 - 15); hand[i] = Math.max(-1, Math.min(1, x)); };
  t.addEventListener('pointerdown', (e) => { t.setPointerCapture(e.pointerId); t.classList.add('held'); takeOver(); at(e); });
  t.addEventListener('pointermove', (e) => { if (t.hasPointerCapture(e.pointerId)) at(e); });
  const free = () => { hand[i] = 0; t.classList.remove('held'); }; t.addEventListener('pointerup', free); t.addEventListener('pointercancel', free); t.addEventListener('lostpointercapture', free);
  t.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (s) { e.preventDefault(); takeOver(); hand[i] = s * 0.7; } }); t.addEventListener('keyup', free); t.addEventListener('blur', free);
  $('#levers').append(d); return (v) => { const p = `calc(50% + ${(v * 50).toFixed(1)}% - ${(v * 15).toFixed(1)}px)`; if (k.style.left !== p) { k.style.left = p; t.setAttribute('aria-valuenow', Math.round(v * 100)); } };
});
const KEYS = { q: [0, 1], a: [0, -1], s: [1, 1], w: [1, -1], d: [2, 1], e: [2, -1] };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('select')) return; const k = e.key.toLowerCase();
  if (KEYS[k]) { if (!e.repeat) { takeOver(); keys[KEYS[k][0]] = KEYS[k][1]; } e.preventDefault(); } else if (k === 'escape' && !e.repeat) stop(true);
});
addEventListener('keyup', (e) => { const k = KEYS[e.key.toLowerCase()]; if (k && keys[k[0]] === k[1]) keys[k[0]] = 0; });
addEventListener('blur', () => { keys.fill(0); hand.fill(0); });

// ---------------------------------------------------------------- buttons
function takeOver() { ui.tour = null; script.fill(0); caption(''); hideIntro(); if (ui.auto) endAuto(); if (ui.pose) stopPose(); }
function hideIntro() { $('.intro').hidden = true; }
function stop(on) { op.estop = on; const b = $('#estop'); b.setAttribute('aria-pressed', on); b.firstChild.textContent = on ? 'RELEASE' : 'STOP'; log(on ? 'Emergency stop pressed' : 'Emergency stop released'); if (on) { ui.tour = null; ui.wake = 0; caption(''); hideIntro(); } }
$('#estop').onclick = () => stop(!op.estop);
$('#manual').onclick = () => { takeOver(); src.press('manual'); };
$('#reset').onclick = () => { takeOver(); src.press('reset'); };
$('#key').onchange = (e) => { takeOver(); ui.wake = 0; op.key = e.target.checked; log(`Key switched ${op.key ? 'on' : 'off'}`); };
$('#pilot').onchange = (e) => { takeOver(); ui.wake = 0; op.pilot = e.target.checked; log(`Safety lever ${op.pilot ? 'down, pilot oil allowed' : 'up, pilot oil blocked'}`); };
for (const b of document.querySelectorAll('[data-pose]')) b.onclick = () => { const again = ui.pose === b; takeOver(); if (again) return; op.pose = b.dataset.pose.split(',').map(Number); ui.pose = b; b.classList.add('on'); op.poseRun = false; ui.poseT = 0; };
function stopPose() { op.poseRun = false; if (ui.pose) ui.pose.classList.remove('on'); ui.pose = null; }
for (const [id, f] of [['depth', (x) => `${(+x).toFixed(2)} m`], ['slope', (x) => `${x > 0 ? '+' : ''}${x}°`]]) { const i = $(`#${id}`), show = () => { op[id] = +i.value; i.nextElementSibling.textContent = f(i.value); }; i.oninput = () => { show(); ui.line = true; scene.clearTrace(); $('.errcard').hidden = true; hideIntro(); }; show(); }
$('#auto').onclick = () => { if (ui.auto) return endAuto(); takeOver(); startAuto(); };
$('#drive').onclick = () => { hideIntro(); };
$('#tour').onclick = () => { hideIntro(); tour(); };

// Auto Grade for visitors: choose the mode, hold the lever for them, let go at the end and return to Manual.
function startAuto() { ui.auto = 'enter'; ui.autoT = now; ui.line = true; if (src.view.hmi.iMode !== 3) src.press('auto'); $('#auto').textContent = 'Let go of the lever'; }
function endAuto() { if (ui.auto) { ui.auto = 'leave'; ui.autoT = now; } }
function autoStep(v) {
  const m = v.hmi.iMode, g = v.hmi.iGrade; if (!ui.auto) return 0;
  if (ui.auto === 'enter') { if (m === 3) ui.auto = 'pull'; else if (now - ui.autoT > 1.5) ui.auto = 'off'; }
  if (ui.auto === 'pull') { if (m !== 3) ui.auto = 'off'; else if (g === 6 || g === 7) { if (g === 6) log(`Auto Grade pass finished, largest tip error ${worst().toFixed(0)} mm`); else log('Auto Grade: this line is out of reach'); endAuto(); } }
  if (ui.auto === 'leave') { if (m !== 3) ui.auto = 'off'; else if (now - ui.autoT > 0.9) { src.press('manual'); ui.autoT = now; } }
  if (ui.auto === 'off') { ui.auto = null; $('#auto').textContent = 'Start Auto Grade'; }
  for (const i of ['#depth', '#slope']) $(i).disabled = ui.auto === 'pull';
  return ui.auto === 'pull' ? 1 : 0;
}
const worst = () => ui.err.reduce((a, [, e]) => Math.max(a, Math.abs(e)), 0);

// ---------------------------------------------------------------- break and repair
const seg = AXIS.map((n, i) => { const b = make('button', '', n); b.type = 'button'; b.role = 'radio'; b.onclick = () => pick(i); $('.seg').append(b); return b; });
function pick(i) { ui.axis = i; seg.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-checked', k === i); }); } pick(0);
const faultBtns = FAULTS.map((f) => { const b = make('button', '', f.name); b.type = 'button'; b.onclick = () => { takeOver(); breakIt(f, ui.axis); }; $('.faults').append(b); return b; });
function breakIt(f, axis) {
  src.inject(f.id, axis); const n = AXIS[axis].toLowerCase(); ui.broken = { f, axis, then: f.then(n), at: null, since: now };
  log(`Fault caused: ${f.name.toLowerCase()}${f.axis ? ` (${n})` : ''}`);
}
function repair() { ui.tour = null; caption(''); src.repair(); ui.broken = null; if (op.estop) stop(false); if (!op.key) { op.key = true; $('#key').checked = true; } if (!op.pilot) { op.pilot = true; $('#pilot').checked = true; } ui.wake = now + 0.15; log('Repaired'); }
$('#repair').onclick = repair;
$('#refill').onclick = () => { src.refill(); scene.clearTrace(); ui.err = []; $('.errcard').hidden = true; };

// Runs every PLC cycle: measures how long the PLC needs to notice a fault, and records the tip path.
function perCycle(t, hmi, io, tip) {
  const b = ui.broken;
  if (b && b.at === null) { const need = b.f.id === 'stuck' ? Math.abs(io[`rValve${AXIS[b.axis]}`]) > 8 : b.f.id === 'pump' ? hmi.rFlowNeed > 36 : true; if (need) b.at = b.f.id === 'stuck' || b.f.id === 'pump' ? t : t - 0.01; }
  if (hmi.iAlarm !== ui.seen) {
    ui.seen = hmi.iAlarm;
    if (hmi.iAlarm) { ui.wake = 0; ui.took = b && b.at !== null ? t - b.at : null; const a = alarmText(hmi.iAlarm); log(`Alarm ${a.code}: ${a.title}${ui.took !== null ? `, found after ${ui.took.toFixed(2)} s` : ''}`, true); stopPose(); showAlarm(a); if (b) b.found = true; }
  }
  scene.follow(tip, hmi.iGrade);
  if (hmi.iGrade === 1) { ui.err = []; ui.pass = { depth: op.depth, slope: op.slope }; }
  if (hmi.iGrade === 5) { const a = ui.pass.slope * Math.PI / 180; ui.err.push([tip.x, (tip.z + ui.pass.depth - (tip.x - 4) * Math.tan(a)) * Math.cos(a) * 1000]); }
}
if (!src.live) src.onCycle = (r) => perCycle(r.t, r.hmi, r.io, r.machine.tip);

function showAlarm(a, soft) {
  const box = $('.alarm'); box.replaceChildren(); box.className = `alarm${soft ? ' soft' : ''}`; box.hidden = false; box.dataset.code = a.code; if (!soft) hideIntro();
  const h = make('h2'); h.append(a.title); h.append(make('small', '', `${soft ? 'Warning' : 'Alarm'} ${a.code}${!soft && ui.took !== null ? `, found in ${ui.took.toFixed(2)} s` : ''}`)); box.append(h);
  for (const [k, t] of soft ? [['Check first', a.check]] : [['The PLC saw', a.seen], ['Likely cause', a.cause], ['Check first', a.check]]) { const q = make('p', k === 'Check first' ? 'first' : ''); q.append(make('b', '', `${k}:`), t); box.append(q); }
  const p = make('p'), b = make('button', 'main', 'Repair and carry on'); b.type = 'button'; b.onclick = repair; p.append(b); box.append(p);
}

// ---------------------------------------------------------------- event log and signals
const rows = []; $('#p-log').append(make('p', 'empty', 'Mode changes, faults and alarms appear here.'));
function log(text, bad) {
  const t = src.view ? src.view.t : 0; rows.unshift([t, text, bad]); if (rows.length > 200) rows.pop();
  const tb = make('table'), b = make('tbody'); tb.innerHTML = '<thead><tr><th style="width:110px">Time</th><th>Event</th></tr></thead>'; for (const [s, x, w] of rows) { const r = make('tr'), c = make('td'); c.append(make('span', w ? 'bad' : '', x)); r.append(make('td', 'num', `${s.toFixed(2)} s`), c); b.append(r); } tb.append(b); $('#p-log').replaceChildren(tb);
}
const signals = []; code.ready.then(() => {
  const list = parseIo(code.files.find((f) => f.name.endsWith('GVL_IO.st')).text), t = make('table'); t.innerHTML = '<thead><tr><th>Signal</th><th>Value now</th><th>Name in the PLC</th><th>Type</th><th>Range</th></tr></thead>'; const b = make('tbody'); t.append(b); $('#p-sig').append(t);
  for (const dir of ['Input', 'Output']) { const h = make('tr'), c = make('td', '', dir === 'Input' ? 'Inputs, machine to PLC' : 'Outputs, PLC to machine'); c.colSpan = 5; c.style.fontWeight = 600; h.append(c); b.append(h); for (const s of list.filter((x) => x.dir === dir)) { const r = make('tr'), v = make('td', 'num'), vs = make('span'); v.append(vs); r.append(make('td', '', s.what), v, make('td', 'code-name', s.name), make('td', '', CARDS[s.card] || s.card), make('td', '', s.range)); b.append(r); signals.push([s, vs]); } }
});
function drawSignals(v) { for (const [s, e] of signals) { const x = v.io[s.name], t = typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : s.type === 'REAL' ? `${x.toFixed(s.name.startsWith('rValve') ? 1 : 2)} ${s.name.endsWith('mA') ? 'mA' : '%'}` : String(x); if (e.textContent !== t) e.textContent = t; const bad = s.card === 'AI' && (x < 3.6 || x > 20.8) ? 'bad' : ''; if (e.className !== bad) e.className = bad; } }

// ---------------------------------------------------------------- one sentence about what the controller is doing
function explain(v) {
  const h = v.hmi, io = v.io, n = ['boom', 'arm', 'bucket'], y = [io.rValveBoom, io.rValveArm, io.rValveBucket], moving = y.map((c) => Math.abs(c) > 0.1);
  if (h.iMode === 0) return 'Key off. Valves closed, pump at standby.';
  if (h.iMode === 5) return op.estop ? 'Emergency stop. Valves closed and pilot oil off within one PLC cycle. Release the button, then press Reset.' : 'Emergency stop released. The PLC waits for Reset before anything can move.';
  if (h.iMode === 4) return v.cooling ? `Repaired. The oil is cooling down, ${v.T.toFixed(0)} °C now. The machine restarts below 70 °C.` : `Safe state. ${h.iAlarm ? alarmText(h.iAlarm).safe : ''}`;
  if (h.iMode === 1) return h.iHint === 1 ? 'The PLC refused: centre the levers first, so nothing jumps when the mode starts.' : h.iHint === 2 ? 'The PLC refused: put the safety lever down first. It switches the pilot oil on.' : op.pilot ? 'Ready, valves closed. Press Manual or start Auto Grade.' : 'Safety lever is up: no pilot oil, so no cylinder can move.';
  const b = ui.broken; if (b && !b.found) return b.f.id === 'seal' && now - b.since > 14 ? `No creep? In this position the ${n[b.axis]} cylinder carries no load, so nothing pushes the oil out. Move it and let go again.` : b.then;
  if (h.iMode === 3) return ['Auto Grade is on. Pull the arm lever.', 'Working out how far the bucket can follow the line.', 'Raising the boom until the bucket clears the ground.', 'Bringing arm and bucket to the start of the line.', 'Lowering the bucket to the start of the line.', `Following the line with all three cylinders. The tip is ${Math.abs(ui.err.length ? ui.err[ui.err.length - 1][1] : 0).toFixed(0)} mm off.`, `End of the line. Largest tip error in this pass: ${worst().toFixed(0)} mm.`, 'This line is out of reach. Try less depth or slope.'][h.iGrade];
  if (h.iWarning) return `Oil at ${v.T.toFixed(0)} °C. ${alarmText(500).safe}`;
  if (!moving.some(Boolean)) {
    const j = op.joy.findIndex((q, i) => Math.abs(q) > 0.1 && (q > 0 ? v.s[i] > CYL[i].stroke - 0.012 : v.s[i] < 0.012));
    return j >= 0 ? `Soft end stop: the PLC stopped the ${n[j]} cylinder just before the end of its stroke.` : v.P > 20 ? 'Levers centred. Valves closed, pump pressure falling to standby.' : 'Levers centred. Valves closed, pump at 14 bar standby.';
  }
  if (h.rFlowFactor < 0.985) return `The levers ask for ${h.rFlowNeed.toFixed(0)} l/min, more than the pump can give. The PLC slows every cylinder to ${(h.rFlowFactor * 100).toFixed(0)} %.`;
  let k = 0, p = -1; y.forEach((c, i) => { if (moving[i]) { const q = c > 0 ? v.pA[i] : v.pB[i]; if (q > p) { p = q; k = i; } } });
  return `Load sensing: the ${n[k]} needs ${p.toFixed(0)} bar, so the pump makes ${v.P.toFixed(0)}.`;
}
function caption(t) { const c = $('.caption'); c.textContent = t; c.hidden = !t; scene.bar = t ? c.offsetHeight : 0; }

// Small chart: distance of the tip from the line, true position from the model and not the PLC's own estimate
function drawErr() {
  const card = $('.errcard'), on = ui.err.length > 5 && $('.intro').hidden && $('.alarm').hidden && (ui.auto || ui.line); if (card.hidden === !!on) card.hidden = !on; if (!on) return;
  const cv = $('#err'), W = cv.clientWidth, H = cv.clientHeight, r = Math.min(2, devicePixelRatio || 1), g = cv.getContext('2d'); if (cv.width !== Math.round(W * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); const far = src.view.hmi.rLineFar, near = src.view.hmi.rLineNear, X = (x) => 34 + (far - x) / (far - near) * (W - 40), Y = (e) => H / 2 - Math.max(-38, Math.min(38, e)) / 38 * (H / 2 - 3);
  g.font = `11px ${FONT}`; g.fillStyle = '#55636b'; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const e of [30, 0, -30]) { g.fillText(e > 0 ? `+${e}` : e, 28, Y(e)); g.strokeStyle = e ? '#55636b' : '#aab4ba'; g.lineWidth = e ? 1.5 : 1; g.setLineDash(e ? [6, 4] : []); g.beginPath(); g.moveTo(34, Y(e)); g.lineTo(W - 4, Y(e)); g.stroke(); } g.setLineDash([]);
  g.strokeStyle = '#1d262b'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); ui.err.forEach(([x, e], i) => (i ? g.lineTo(X(x), Y(e)) : g.moveTo(X(x), Y(e)))); g.stroke();
  $('#errtxt').textContent = `largest ${worst().toFixed(0)} mm, limit 30`;
}

// ---------------------------------------------------------------- guided tour
const waits = [], when = (f, limit = 25) => new Promise((ok) => waits.push({ f, ok, end: now + limit })), pause = (s) => { const t = now + s; return when(() => now >= t, s + 1); };
async function tour() {
  const me = ui.tour = {}, go = async (...p) => { await Promise.all(p); if (ui.tour !== me) throw me; }, V = () => src.view, lever = (a, b, c) => { script[0] = a; script[1] = b; script[2] = c; };
  try {
    tab('hyd'); if (V().hmi.iMode !== 2) { repair(); ui.tour = me; await go(when(() => V().hmi.iMode === 2)); }
    caption('Three levers move three cylinders. Below, red is oil under pressure and blue is oil on its way back.');
    lever(0.7, 0, 0); await go(pause(1.3)); lever(0, -0.8, 0); await go(pause(2)); lever(-0.5, 0, 0.6); await go(pause(1.8)); lever(0, 0, 0); await go(pause(0.6));
    caption('All levers at once ask for more oil than the pump has. The PLC slows every cylinder by the same factor.');
    lever(1, 1, -1); await go(pause(2.6)); lever(0, 0, 0); await go(pause(1.4));
    caption('Auto Grade: one lever, and the PLC moves all three cylinders to keep the bucket tip on the violet line.');
    startAuto(); await go(when(() => V().hmi.iGrade === 6)); await go(when(() => V().hmi.iMode === 2)); await go(pause(1.2));
    caption('Now something breaks. The boom valve is stuck, and the operator does not know it yet.');
    breakIt(FAULTS[0], 0); await go(pause(3)); lever(0.7, 0, 0); await go(when(() => V().hmi.iAlarm > 0, 6)); lever(0, 0, 0); caption(''); await go(pause(9));
    src.repair(); ui.broken = null; ui.wake = now + 0.1; await go(when(() => V().hmi.iMode === 2)); caption('Repaired, reset, back in Manual. Your turn: drive it, or break something else.'); await go(pause(5));
    caption('');
  } catch (e) { if (e !== me) throw e; } finally { if (ui.tour === me) { ui.tour = null; script.fill(0); } }
}

// ---------------------------------------------------------------- main loop
{ const m = /^([\w-]+)\.github\.io$/.exec(location.hostname), repo = location.pathname.split('/')[1]; if (m && repo) { $('#repo').href = `https://github.com/${m[1]}/${repo}`; $('#repo').hidden = false; } }
if (src.live) $('h1').textContent = 'Virtual Excavator, over OPC UA';
let last = performance.now(), booted = false, n = 0;
function frame(ms) {
  const dt = Math.min(0.1, (ms - last) / 1000); last = ms; now += dt; n++;
  const v0 = src.view, pull = v0 ? autoStep(v0) : 0;
  for (let i = 0; i < 3; i++) { op.joy[i] = hand[i] || keys[i] || script[i] || (i === 1 ? pull : 0); knobs[i](op.joy[i]); }
  src.advance(dt); const v = src.view;
  if (!v) { if (n % 30 === 0) $('.says').textContent = 'Waiting for the PLC. Is the bridge connected?'; return requestAnimationFrame(frame); }
  if (src.live) perCycle(v.t, v.hmi, v.io, v.tip);
  const h = v.hmi;

  // Start in Manual, and return there after a repair, so a visitor can drive straight away
  if (!booted && (h.iMode === 1 || src.live)) { booted = true; ui.wake = now; }
  if (ui.wake && now >= ui.wake) { if (h.iMode === 2 || h.iMode === 3) ui.wake = 0; else { if (h.iMode === 1) src.press('manual'); else if (!(h.iAlarm === 501 && v.T > 69)) src.press('reset'); ui.wake = now + 0.3; } }
  if (ui.pose) { ui.poseT += dt; if (h.iMode !== 2) stopPose(); else { op.poseRun = true; const d = Math.max(...op.pose.map((p, i) => Math.abs(p - v.s[i]))); if ((d < 0.002 && ui.poseT > 0.5) || ui.poseT > 14) { if (d < 0.005) log(`Position reached, largest cylinder error ${(d * 1000).toFixed(1)} mm`); stopPose(); } } }
  if (h.iMode !== ui.mode) { if (ui.mode >= 0) log(`Mode: ${MODES[h.iMode]}`); ui.mode = h.iMode; modes.forEach((li, i) => { li.className = i === h.iMode ? `now${i > 3 ? ' bad' : ''}` : ''; }); $('#manual').classList.toggle('on', h.iMode === 2); }
  const box = $('.alarm'), code500 = !h.iAlarm && h.iWarning === 500 && !v.cooling; if (code500 && (box.hidden || box.dataset.code !== '500')) showAlarm(alarmText(500), true); else if (!h.iAlarm && !code500 && !box.hidden) box.hidden = true;
  faultBtns.forEach((b, i) => { const f = FAULTS[i], w = f.id === 'wire' ? v.fault.sensor.some((s) => s === 1) : f.id === 'jump' ? v.fault.sensor.some((s) => s === 2) : f.axis ? v.fault[f.id].some(Boolean) : v.fault[f.id]; if (b.classList.contains('active') !== w) b.classList.toggle('active', w); });
  if (h.iMode === 2 && !ui.auto && (hand.some(Boolean) || keys.some(Boolean)) && ui.line) { ui.line = false; }

  scene.preview = ui.line; scene.draw(v, ui.auto || h.iMode === 3 ? ui.pass : op);
  gP(v.P, h.rPumpSet); gQ(v.q); gT(v.T, undefined, v.T > 80 ? 'crit' : v.T > 70 ? 'warn' : '');
  trends.push(v); drawErr();
  if (ui.tab === 'hyd') hyd.update(v, dt); if (ui.tab === 'tr') trends.draw(); if (n % 10 === 0) { if (ui.tab === 'code') code.draw(); if (ui.tab === 'sig') drawSignals(v); }
  if (now - ui.lastSay > 0.18) { ui.lastSay = now; const s = explain(v), e = $('.says'); if (e.textContent !== s) e.textContent = s; }
  for (let i = waits.length - 1; i >= 0; i--) if (waits[i].f() || now > waits[i].end) waits.splice(i, 1)[0].ok();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
export { src, ui };
