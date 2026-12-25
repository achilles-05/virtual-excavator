// Every measurement behind the tests and the test report. Each function runs the real PLC program against the
// machine model and returns plain numbers. The tests compare them with limits, tools/report.js writes them down.

import { loadPlcFromDisk } from '../sim/load.js';
import { Plc } from '../sim/st.js';
import { Rig } from '../sim/rig.js';
import { Machine, HYD, BAR, LPM, G } from '../sim/machine.js';
import { GEO, CYL, boomCyl, armCyl, bucketCyl, anglesFromStrokes, tipPosition } from '../sim/geometry.js';
import { RandomOperator } from '../sim/operator.js';
import { inject } from '../hmi/alarms.js';

const { files } = await loadPlcFromDisk();
export const AXIS = ['boom', 'arm', 'bucket'], AX = [0, 1, 2];
const rad = Math.PI / 180, mm = 1000;

const bench = (opts) => { const r = new Rig(files, opts); r.run(0.1); return r; };
const inManual = (opts) => { const r = bench(opts); r.press('manual'); return r; };
const untilAlarm = (r, limit) => { const t0 = r.t; r.run(limit, () => r.hmi.iAlarm === 0); return r.hmi.iAlarm ? r.t - t0 : null; };
const row = (name, hand, sim, unit) => ({ name, hand, sim, unit, diff: Math.abs(sim - hand) / Math.abs(hand) * 100 });

// ---- Hand calculations ----------------------------------------------------------------------------------------

// Independent mechanics: positions of the three centres of mass, straight from the link angles.
function masses(phi) {
  const g = GEO, at = (p, c, a) => ({ x: p.x + c.x * Math.cos(a) - c.y * Math.sin(a), z: p.z + c.x * Math.sin(a) + c.y * Math.cos(a) });
  const p1 = at({ x: 0, z: 0 }, { x: g.boom.len, y: 0 }, phi[0]), p2 = at(p1, { x: g.arm.len, y: 0 }, phi[1]);
  return [at({ x: 0, z: 0 }, g.boom.com, phi[0]), at(p1, g.arm.com, phi[1]), at(p2, g.bucket.com, phi[2])];
}
const LINKS = [GEO.boom, GEO.arm, GEO.bucket];
const potential = (phi) => masses(phi).reduce((u, c, i) => u + LINKS[i].mass * G * c.z, 0);
function kinetic(phi, om) {
  const e = 1e-6, a = masses(phi.map((p, i) => p + e * om[i])), b = masses(phi.map((p, i) => p - e * om[i]));
  return LINKS.reduce((k, l, i) => k + 0.5 * l.inertia * om[i] ** 2 + 0.5 * l.mass * (((a[i].x - b[i].x) / 2 / e) ** 2 + ((a[i].z - b[i].z) / 2 / e) ** 2), 0);
}

export function handCalculations() {
  const out = [];
  // Cylinder speed = valve flow / piston area, with the spool half open and the pump well above the load.
  const mid = [0.45, 0.35, 0.30];
  for (const i of AX) for (const dir of [1, -1]) {
    const m = new Machine({ soil: false, noise: false }); m.reset(mid);
    const u = { y: [0, 0, 0], pumpBar: 230, pilot: true }; u.y[i] = 0.5 * dir;
    for (let k = 0; k < 60; k++) m.step(u, 0.01);
    const s0 = m.s[i]; for (let k = 0; k < 40; k++) m.step(u, 0.01);
    const open = (0.5 - HYD.overlap[i]) / (1 - HYD.overlap[i]) * HYD.gain[i];
    const q = (dir > 0 ? HYD.qExt : HYD.qRet)[i] * LPM * open, area = dir > 0 ? CYL[i].areaA : CYL[i].areaB;
    out.push(row(`${AXIS[i]} cylinder ${dir > 0 ? 'extending' : 'retracting'}, spool at 50 %`, q / area * mm, Math.abs(m.s[i] - s0) / 0.4 * mm, 'mm/s'));
  }
  // Force that holds the arm still = change of potential energy per metre of stroke (virtual work).
  const pose = [0.80, 0.10, 0.20], r = inManual({ soil: false }), m = r.machine;
  r.op.pose = pose; r.op.poseRun = true; r.run(12); r.op.estop = true; r.run(3);
  const s = m.s.slice(), e = 1e-4;
  for (const i of AX) {
    const up = s.slice(), dn = s.slice(); up[i] += e; dn[i] -= e;
    const F = (potential(anglesFromStrokes(up)) - potential(anglesFromStrokes(dn))) / (2 * e), c = CYL[i];
    const big = F > 0, back = big ? m.pB[i] * c.areaB : m.pA[i] * c.areaA;
    const p = (Math.abs(F) + back) / (big ? c.areaA : c.areaB);
    out.push(row(`${AXIS[i]} pressure holding the stretched arm, ${big ? 'piston' : 'rod'} side`, p / BAR, (big ? m.pA[i] : m.pB[i]) / BAR, 'bar'));
  }
  // Load sensing: pump pressure = heaviest load + 20 bar.
  const l = inManual({ soil: false }), n = l.machine; n.reset([0.35, 0.35, 0.3]); l.boot(); l.run(0.1); l.press('manual');
  l.op.joy = [0.6, 0, 0]; l.run(1.2); let load = 0, pump = 0;
  l.run(0.5, () => { load += n.pA[0] / BAR / 50; pump += n.P / BAR / 50; });
  out.push(row('pump pressure while raising the boom', load + 20, pump, 'bar'));
  // Everything wide open: pump at full stroke, displacement * speed less leakage.
  const w = new Machine({ soil: false, noise: false }); w.reset([0.2, 0.15, 0.1]); let q = 0, P = 0;
  for (let k = 0; k < 90; k++) { w.step({ y: [1, 1, 1], pumpBar: 250, pilot: true }, 0.01); if (k >= 60) { q += AX.reduce((a, i) => a + w.v[i] * CYL[i].areaA, 0) / LPM / 30; P += w.P / BAR / 30; } }
  out.push(row('oil reaching the cylinders, pump at full stroke', 90 - 90 * 0.05 * P / 250 - 1.2 * P / 100, q, 'l/min'));
  out.push(naturalFrequency());
  return out;
}

// The arm bounces on its oil columns. Lowest natural frequency from stiffness and mass, against a kick in the model.
function naturalFrequency() {
  const m = new Machine({ soil: false, noise: false }); m.reset([0.45, 0.35, 0.30]);
  const phi = m.phi.slice(), o = [0, 0], r = [];
  boomCyl(phi[0], o); r[0] = o[1]; armCyl(phi[1] - phi[0], o); r[1] = o[1]; bucketCyl(phi[2] - phi[1], o); r[2] = o[1];
  const J = [[r[0], 0, 0], [-r[1], r[1], 0], [0, -r[2], r[2]]];
  const k = AX.map((i) => HYD.beta * (CYL[i].areaA ** 2 / (HYD.deadA[i] + CYL[i].areaA * m.s[i]) + CYL[i].areaB ** 2 / (HYD.deadB[i] + CYL[i].areaB * (CYL[i].stroke - m.s[i]))));
  const K = AX.map((a) => AX.map((b) => AX.reduce((x, i) => x + J[i][a] * k[i] * J[i][b], 0)));
  const unit = (a, b) => AX.map((i) => Number(i === a) + Number(i === b)), T = (w) => kinetic(phi, w);
  const M = AX.map((a) => AX.map((b) => (a === b ? 2 * T(AX.map((i) => Number(i === a))) : T(unit(a, b)) - T(AX.map((i) => Number(i === a))) - T(AX.map((i) => Number(i === b))))));
  const mul = (A, x) => A.map((v) => v[0] * x[0] + v[1] * x[1] + v[2] * x[2]);
  const det = (A) => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  const solve = (A, b) => { const d = det(A); return AX.map((c) => det(A.map((v, i) => v.map((x, j) => (j === c ? b[i] : x)))) / d); };
  let x = [1, 1, 1], lam = 0; for (let n = 0; n < 60; n++) { const y = solve(K, mul(M, x)), size = Math.hypot(...y); lam = size / Math.hypot(...x); x = y.map((v) => v / size); }
  // Preload the rod sides so no chamber runs empty, then kick the arm in its own mode shape.
  AX.forEach((i) => { m.pA[i] += 100 * BAR * CYL[i].areaB / CYL[i].areaA; m.pB[i] += 100 * BAR; });
  const big = Math.max(...J.map((v) => Math.abs(v[0] * x[0] + v[1] * x[1] + v[2] * x[2]))), p0 = m.pA[0];
  m.om = x.map((v) => v / big * 0.06); const at = []; let old = 0;
  for (let n = 0; n < 1600 && at.length < 7; n++) { m.step({ y: [0, 0, 0], pumpBar: 14, pilot: false }, 0.0005); const d = m.pA[0] - p0; if (old * d < 0) at.push(m.t); old = d; }
  return row('lowest natural frequency of the arm on its oil', 1 / (2 * Math.PI * Math.sqrt(lam)), (at.length - 1) / 2 / (at.at(-1) - at[0]), 'Hz');
}

// ---- Is the solver itself right? ------------------------------------------------------------------------------
const MOVES = [[[0.8, 0, 0], 1.2], [[0.5, 0.9, 0.3], 1.5], [[-0.6, 0.3, 0.9], 1.5], [[0, -1, 0], 1.5], [[0, 0, 0], 1], [[0.7, -0.5, -0.8], 1.2], [[0, 0, 0], 1.5]];

export function solver() {
  // Same movement with half the time step. Noise off, so only the step size differs.
  const track = (h) => { const r = inManual({ h, noise: false, soil: false }), at = []; for (const [joy, t] of MOVES) { r.op.joy = joy; r.run(t, () => { at.push(r.machine.s.slice()); }); } return at; };
  const a = track(0.0005), b = track(0.00025); let step = 0; a.forEach((s, k) => AX.forEach((i) => { step = Math.max(step, Math.abs(s[i] - b[k][i])); }));
  // Energy of the moving arm must equal the work the cylinders put in, friction taken off.
  const r = inManual({ noise: false, soil: false }), m = r.machine, old = m._mechanics.bind(m); let work = 0, most = 0, worst = 0;
  const E = () => potential(m.phi) + kinetic(m.phi, m.om), e0 = E(); m._mechanics = (h) => { const v0 = m.v.slice(); old(h); AX.forEach((i) => { work += m.F[i] * (v0[i] + m.v[i]) / 2 * h; }); };
  for (const [joy, t] of MOVES) { r.op.joy = joy; r.run(t, () => { const d = E() - e0; most = Math.max(most, Math.abs(d)); worst = Math.max(worst, Math.abs(d - work)); }); }
  return { step_mm: step * mm, energy_pct: worst / most * 100, energy_kJ: most / 1000 };
}

// The arm geometry exists twice: in the machine model and in the PLC. Compare the two over the working range.
export function kinematics() {
  const src = `PROGRAM PRG_Main VAR b, a, k, x, z, f, w, b2, a2, k2 : LREAL; ok, ok2 : BOOL; END_VAR
    ok := F_ForwardKin(lrBoom := b, lrArm := a, lrBucket := k, lrTipX => x, lrTipZ => z, lrPhi => f, lrWristZ => w);
    ok2 := F_InverseKin(lrTipX := x, lrTipZ := z, lrPhi := f, lrBoom => b2, lrArm => a2, lrBucket => k2); END_PROGRAM`;
  const p = new Plc(files.map((q) => (q.name.endsWith('PRG_Main.st') ? { ...q, text: src } : q))), v = p.inst; let n = 0, there = 0, back = 0;
  for (let b = 0.02; b < 0.9; b += 0.08) for (let a = 0.02; a < 0.72; a += 0.08) for (let k = 0.02; k < 0.57; k += 0.09) {
    Object.assign(v, { b, a, k }); p.cycle(); const tip = tipPosition(anglesFromStrokes([b, a, k])); n++;
    there = Math.max(there, Math.hypot(v.x - tip.x, v.z - tip.z)); back = Math.max(back, Math.abs(v.b2 - b), Math.abs(v.a2 - a), Math.abs(v.k2 - k));
  }
  return { poses: n, tip_mm: there * mm, stroke_mm: back * mm };
}

// ---- Operating the machine ------------------------------------------------------------------------------------
export function estop() {
  let same = 0, n = 0, time = 0, travel = 0;
  for (let k = 0; k < 24; k++) {
    const r = inManual({ seed: k + 1 }), m = r.machine; r.op.joy = [[1, 1, 1], [-1, -1, -1], [1, -1, 0.5], [0, 1, -1]][k % 4]; r.run(0.3 + k * 0.05);
    const s0 = m.s.slice(); r.op.estop = true; r.cycle(); n++;
    if (r.u.y.every((y) => y === 0) && !r.u.pilot && r.hmi.iMode === 5) same++;
    let t = 0; r.run(1.5, () => { t += 0.01; return m.v.some((v) => Math.abs(v) > 0.005); });
    time = Math.max(time, t); travel = Math.max(travel, ...m.s.map((s, i) => Math.abs(s - s0[i])));
  }
  return { cases: n, sameCycle: same, stop_s: time, travel_mm: travel * mm };
}

export function modes() {
  const out = {}, r = bench(), m = r.machine, is = (n) => r.hmi.iMode === n;
  const moved = (f, t) => { const s = m.s.slice(); f(); r.run(t); return Math.max(...m.s.map((x, i) => Math.abs(x - s[i]))) * mm; };
  out.startsReady = is(1); out.readyMoved_mm = moved(() => { r.op.joy = [1, 1, 1]; }, 2);
  r.press('manual'); out.leverHeldRefused = is(1) && r.hmi.iHint === 1; r.op.joy = [0, 0, 0];
  r.op.pilot = false; r.press('manual'); out.safetyLeverRefused = is(1) && r.hmi.iHint === 2; r.op.pilot = true;
  r.press('manual'); out.manual = is(2); out.deadband_mm = moved(() => { r.op.joy = [0.07, -0.07, 0.07]; }, 2);
  r.op.joy = [0, 0.8, 0]; r.run(0.5); r.op.pilot = false; r.cycle(); out.safetyLeverStops = is(1) && !r.u.pilot && r.u.y.every((y) => y === 0); r.op.pilot = true; r.op.joy = [0, 0, 0]; r.run(0.5);
  r.press('auto'); out.auto = is(3); r.op.estop = true; r.cycle(); out.estop = is(5); r.press('reset'); out.estopHolds = is(5);
  r.op.estop = false; r.run(0.1); out.estopNeedsReset = is(5); r.press('reset'); out.afterReset = is(1);
  r.op.key = false; r.cycle(); out.off = is(0); r.op.key = true; r.run(0.05); out.keyOn = is(1);
  return out;
}

export function manualDriving() {
  // Full lever into both ends of every cylinder. The soft stop has to slow it down before the metal does.
  let gap = Infinity, jerk = 0;
  for (const i of AX) for (const dir of [1, -1]) {
    const r = inManual({ soil: false }), m = r.machine, lim = r.par.AXIS[i].lrAcc * 0.01; r.op.joy[i] = dir; let old = 0;
    r.run(9, () => { const v = r.plc.inst.fbAxis[i].lrSpeedCmd; if (Math.abs(v) > Math.abs(old)) jerk = Math.max(jerk, Math.abs(v - old) / lim); old = v; });
    gap = Math.min(gap, dir > 0 ? CYL[i].stroke - m.s[i] : m.s[i]);
  }
  // All levers at full: the pump cannot feed everything, so everything slows down by the same share.
  const share = (joy) => { const r = inManual({ soil: false }), m = r.machine; m.reset([0.25, 0.1, 0.05]); r.boot(); r.run(0.1); r.press('manual'); r.op.joy = joy; r.run(0.9); const v = [0, 0, 0]; let f = 0; r.run(0.4, () => { AX.forEach((i) => { v[i] += m.v[i] / 40; }); f += r.hmi.rFlowFactor / 40; }); return { v, f }; };
  const alone = AX.map((i) => share(AX.map((k) => Number(k === i))).v[i]), all = share([1, 1, 1]);
  return { endGap_mm: gap * mm, rampOfLimit: jerk, factor: all.f, kept: AX.map((i) => all.v[i] / alone[i]) };
}

export function atRest(part = 0, parts = 1) {
  let q = 7 + part; const rnd = (a, b) => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return a + (b - a) * q / 4294967296; };
  const r = inManual({ seed: part + 1 }), m = r.machine, all = [];
  for (let k = 0; k < 60 / parts; k++) {
    r.op.pose = [rnd(0.62, 0.88), rnd(0.03, 0.69), rnd(0.03, 0.55)]; r.op.poseRun = true; r.run(11);
    const w = [0, 0, 0]; r.run(3, () => { AX.forEach((i) => { w[i] = Math.max(w[i], Math.abs(m.s[i] - r.op.pose[i])); }); }); all.push(...w.map((x) => x * mm)); r.op.poseRun = false; r.run(0.2);
  }
  return { errors: all, alarm: r.hmi.iAlarm };
}

// ---- Auto Grade -----------------------------------------------------------------------------------------------
export function gradePass(depth, slope, lever = 1, seed = 1, each) {
  const r = bench({ seed }), m = r.machine, a = slope * rad; r.op.depth = depth; r.op.slope = slope; r.press('auto'); r.op.joy[1] = lever;
  let worst = 0, sum = 0, n = 0;
  r.run(70, () => {
    if (r.hmi.iGrade === 5) { const e = (m.tip.z + depth - (m.tip.x - 4) * Math.tan(a)) * Math.cos(a) * mm; worst = Math.max(worst, Math.abs(e)); sum += e * e; n++; if (each) each(m, e); }
    return r.hmi.iAlarm === 0 && r.hmi.iGrade < 6;
  });
  return { depth, slope, lever, state: r.hmi.iGrade, alarm: r.hmi.iAlarm, worst, rms: Math.sqrt(sum / Math.max(1, n)), seconds: n / 100, length: (r.hmi.rLineFar - r.hmi.rLineNear) / Math.cos(a) };
}
export const SWEEP = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8].flatMap((d) => [-12, -8, -4, 0, 4, 8, 12].flatMap((s) => [0.35, 1].map((l) => [d, s, l])));
export const gradeSweep = (part, parts) => SWEEP.flatMap(([d, s, l], k) => (k % parts === part ? [gradePass(d, s, l, k + 1)] : []));

// ---- Faults ---------------------------------------------------------------------------------------------------
export function faults() {
  const out = [], add = (name, i, want, r, t) => out.push({ name, axis: i === null ? '' : AXIS[i], want, got: r.hmi.iAlarm, seconds: t, safe: r.hmi.iMode === 4 && r.u.y.every((y) => y === 0) && !r.u.pilot });
  for (const i of AX) for (const dir of [1, -1]) {
    let r = inManual(); r.run(1); inject(r.machine.fault, 'stuck', i); r.run(0.4); r.op.joy[i] = dir * 0.6; add('Stuck valve', i, 101 + i, r, untilAlarm(r, 20));
    r = inManual(); r.run(1.5); if (dir < 0) { r.op.joy[i] = 0.6; r.run(0.8); r.op.joy[i] = 0; } inject(r.machine.fault, 'seal', i); add('Leaking cylinder', i, 201 + i, r, untilAlarm(r, 40));
    r = inManual(); r.op.joy[i] = dir * 0.6; r.run(0.4); inject(r.machine.fault, 'wire', i); add('Position sensor, broken wire', i, 301 + i, r, untilAlarm(r, 5));
    r = inManual(); r.op.joy[i] = dir * 0.6; r.run(0.4); inject(r.machine.fault, 'jump', i); add('Position sensor, sudden jump', i, 301 + i, r, untilAlarm(r, 5));
  }
  for (const joy of [[1, 0, 0], [1, 1, 1], [0.6, 0.8, 0], [0, 1, 0]]) { const r = inManual(); inject(r.machine.fault, 'pump'); r.op.joy = joy; add('Worn pump', null, 401, r, untilAlarm(r, 10)); }
  const r = inManual(); inject(r.machine.fault, 'cooler'); let warn = null; const t0 = r.t, t = (() => { r.run(60, () => { if (r.hmi.iWarning === 500 && warn === null) warn = r.t - t0; return r.hmi.iAlarm === 0; }); return r.t - t0; })(); add('Hot oil', null, 501, r, t); out.at(-1).warn = warn;
  r.machine.repair(); r.run(60, () => r.machine.T > 60); r.press('reset'); out.at(-1).recovers = r.hmi.iMode === 1 && r.hmi.iAlarm === 0;
  return out;
}

// The same faults in the middle of an Auto Grade pass.
export function faultsWhileGrading() {
  const out = [];
  for (const [id, base] of [['stuck', 101], ['seal', 201], ['wire', 301], ['jump', 301], ['pump', 401], ['cooler', 501]]) for (const i of base > 400 ? [0] : AX) {
    const r = bench({ seed: 5 }), m = r.machine; r.op.depth = 0.4; r.press('auto'); r.op.joy[1] = 1; r.run(40, () => r.hmi.iGrade !== 5); r.run(1.5);
    inject(m.fault, id, i); const t = untilAlarm(r, 60), s = m.s.slice(); r.run(2);
    out.push({ id, axis: base > 400 ? '' : AXIS[i], want: base > 400 ? base : base + i, got: r.hmi.iAlarm, seconds: t, after_mm: Math.max(...m.s.map((x, k) => Math.abs(x - s[k]))) * mm });
  }
  return out;
}

// A leak can only be seen where the cylinder carries load, so try many positions of the arm.
export function leaks(part = 0, parts = 1) {
  const out = []; let n = 0;
  for (const b of [0.15, 0.45, 0.7, 0.907]) for (const a of [0.05, 0.115, 0.3, 0.55, 0.7]) for (const k of [0.1, 0.38, 0.55]) {
    if (tipPosition(anglesFromStrokes([b, a, k])).z < 0.15) continue;
    for (const i of AX) {
      if (n++ % parts !== part) continue;
      const r = new Rig(files, { seed: n }), m = r.machine; m.reset([b, a, k]); r.boot(); r.run(0.1); r.press('manual'); r.run(1.5);
      const bar = Math.max(m.pA[i], m.pB[i]) / BAR; inject(m.fault, 'seal', i); const t = untilAlarm(r, 60); r.run(8);
      out.push({ axis: i, bar, got: r.hmi.iAlarm, right: r.hmi.iAlarm === 201 + i, seconds: t });
    }
  }
  return out;
}

// A valve that sticks open while moving. The lever is let go, and later another lever is used. If the cylinder only
// creeps, the PLC reports a leak first and corrects itself once the load-holding valves have stopped the creep.
export function stuckOpen() {
  return AX.flatMap((i) => [1, -1].map((dir) => {
    const r = new Rig(files), m = r.machine; m.reset([0.6, 0.3, 0.25]); r.boot(); r.run(0.1); r.press('manual');
    r.op.joy[i] = dir * 0.6; r.run(0.6); inject(m.fault, 'stuck', i); r.op.joy[i] = 0;
    const s = m.s[i], alone = untilAlarm(r, 3), drift = Math.abs(m.s[i] - s) * mm; if (alone === null) r.op.joy[i === 1 ? 0 : 1] = 0.6;
    const later = alone === null ? untilAlarm(r, 5) : null, first = r.hmi.iAlarm; r.run(6); return { axis: AXIS[i], dir, want: 101 + i, first, got: r.hmi.iAlarm, alone, later, drift };
  }));
}

// ---- Long runs ------------------------------------------------------------------------------------------------
export function shift(seed, minutes = 30) {
  const r = inManual({ seed }), m = r.machine, op = new RandomOperator(r, seed), par = r.par; let creep = 0, stuck = 0, worn = 0, hot = 0, high = 0, km = 0;
  op.work(minutes * 60, () => {
    AX.forEach((i) => {
      const f = r.plc.inst.fbAxisMon[i]; stuck = Math.max(stuck, f.tonStuck.ET); km += Math.abs(m.v[i]) * 0.01; high = Math.max(high, m.pA[i], m.pB[i]);
      if (f.tonRest.Q) creep = Math.max(creep, Math.abs(f.lrPosSlow - f.lrRef) / (par.DRIFT_MAX + par.DRIFT_PER_BAR * Math.max(m.pA[i], m.pB[i]) / BAR));
    });
    worn = Math.max(worn, r.plc.inst.fbPumpMon.tonWorn.ET); hot = Math.max(hot, m.T); return r.hmi.iAlarm === 0;
  });
  return { seed, minutes: r.t / 60, alarm: r.hmi.iAlarm, creep_pct: creep * 100, stuck_ms: stuck, worn_ms: worn, oil: hot, bar: high / BAR, travel_m: km, jobs: op.jobs };
}
// The same pass with and without valve hysteresis, RMS error after the first 1.5 s in mm
export function weave(...a) {
  const keep = HYD.hysteresis, rms = (h) => { HYD.hysteresis = h; const e = []; gradePass(...a, (m, x) => e.push(x)); const late = e.slice(150); return Math.sqrt(late.reduce((s, x) => s + x * x, 0) / late.length); };
  try { return { real: rms(keep), ideal: rms(0) }; } finally { HYD.hysteresis = keep; }
}
export const gradeTrace = (...a) => { const p = []; gradePass(...a, (m, e) => p.push([m.tip.x, e])); return p.filter((_, k) => k % 5 === 0); };
