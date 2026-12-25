// Excavator machine model: pump, valves, cylinders, three moving links, oil temperature and sensors.
// step(u, dt) advances the physics. sensors() returns what the PLC would see at its input cards.

import { GEO, CYL, boomCyl, armCyl, bucketCyl, anglesFromStrokes, tipPosition } from './geometry.js';
import { Soil } from './soil.js';

export const BAR = 1e5, LPM = 1 / 60000, G = 9.81;

export const HYD = {
  beta: 1.2e9,                         // effective oil stiffness with hoses and some air, Pa
  deadA: [6e-4, 5e-4, 4e-4],           // hose and end volume, m3
  deadB: [5e-4, 4e-4, 3e-4],
  // Spool sizes: flow at full opening, l/min. A side feeds extend, B side feeds retract.
  qExt: [90, 54, 48],
  qRet: [46, 27.5, 24],
  dpComp: 10,                          // pressure drop held across the metering edge by the compensator, bar
  dropB: [25, 45, 30],                 // return edge pressure drop at rated flow while extending, bar
  dropA: [60, 30, 30],                 // and while retracting
  // The real valves differ from the data sheet values the PLC works with, as real valves do.
  gain: [0.95, 1.04, 0.97],            // flow compared with the rated flow
  overlap: [0.068, 0.054, 0.065],      // spool travel before it opens (the PLC assumes 0.06)
  hysteresis: 0.015,                   // the spool lags its command by this much when it changes direction
  valveWn: 45, valveZeta: 0.9,         // spool response, rad/s
  holdTau: 0.025,                      // load-holding valve response, s
  portRelief: 250,                     // bar, the rated pressure of the cylinders
  spoolLeak: 2.5e-14,                  // m3/s per Pa, port to tank with the spool centred
  friction: [1500, 1000, 600],         // seal and pin friction at the cylinder, N
  viscous: [15000, 10000, 5000],       // N per m/s
  pump: {
    disp: 45e-6, rpm: 2000,            // A10VO45
    volLeak: 0.05 * 45e-6 * 2000 / 60 / (250 * BAR), // 5 % loss at 250 bar
    lineVol: 2.0e-3, lineBeta: 1.0e9,
    tStroke: 0.05, eSat: 10 * BAR, td: 0.018, solTau: 0.03,
    standby: 14, max: 250, relief: 265,
  },
  tank: { heatCap: 99e3, walls: 40, cooler: 600, fanFrom: 50, fanFull: 58, ambient: 25, idle: 1500 }, // J/K, W/K, W/K, degC, degC, degC, W
};

export const SENS = {                  // 4 to 20 mA transmitters
  pMax: 400, tMin: -20, tMax: 120,
  noisePos: 0.15e-3, noiseP: 0.5, noiseT: 0.15,
};

const DPLAM = 0.5 * BAR;
const TRIP_SPEEDUP = 20;               // the cooler fault runs in time-lapse so nobody waits ten minutes

// Turbulent orifice with a straight line near zero. Returns flow, stores the slope for the solver.
let slope = 0;
function orifice(dp, qr, dpr) {
  if (dp <= 0) { slope = 0; return 0; }
  if (dp < DPLAM) { slope = qr / Math.sqrt(dpr * DPLAM); return slope * dp; }
  const q = qr * Math.sqrt(dp / dpr); slope = 0.5 * q / dp; return q;
}

function rng(seed) {                   // small seeded generator so every test run is repeatable
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}

export const START_POSE = [0.70, 0.30, 0.48];

export class Machine {
  constructor({ seed = 1, h = 0.0005, soil = true, noise = true } = {}) {
    this.h = h; this.seed = seed; this.useSoil = soil; this.useNoise = noise;
    this.soil = new Soil();
    this.soilStrength = 20e3;          // cutting resistance of loose soil, N per m2 of cut
    this.reset();
  }

  reset(strokes = START_POSE) {
    this.t = 0;
    this.gauss = rng(this.seed);
    this.phi = anglesFromStrokes(strokes);
    this.om = [0, 0, 0];
    this.s = strokes.slice(); this.v = [0, 0, 0]; this.r = [0, 0, 0];
    this.x = [0, 0, 0]; this.dx = [0, 0, 0]; this.xs = [0, 0, 0]; this.hold = 0;
    this.pA = [0, 0, 0]; this.pB = [0, 0, 0];
    this.qIn = [0, 0, 0]; this.F = [0, 0, 0];
    this.P = HYD.pump.standby * BAR; this.swash = 0; this.pSet = HYD.pump.standby * BAR; this.qPump = 0;
    this.T = 45;
    this.fault = { stuck: [false, false, false], seal: [false, false, false], sensor: [0, 0, 0], pump: false, cooler: false };
    this.cooling = false;
    this.settleT = 0;
    this.tip = tipPosition(this.phi); this.tipV = { x: 0, z: 0 }; this.digForce = 0;
    this.soil.reset(); this.soil.lastX = this.tip.x;
    this._kin(); this._balance();
  }

  // Start with cylinder pressures that already carry the arm, so nothing drops at time zero.
  _balance() {
    const q = this._gravity(), r = this.r;
    const f3 = q[2] / r[2], f2 = (q[1] + f3 * r[2]) / r[1], f1 = (q[0] + f2 * r[1]) / r[0];
    [f1, f2, f3].forEach((f, i) => {
      const c = CYL[i], pre = 5 * BAR;
      if (f + pre * c.areaB > pre * c.areaA) { this.pB[i] = pre; this.pA[i] = (f + pre * c.areaB) / c.areaA; }
      else { this.pA[i] = pre; this.pB[i] = (pre * c.areaA - f) / c.areaB; }
    });
  }

  // Lever arms of each mass about each joint, as (radius, angle) pairs.
  _bodies() {
    const g = GEO, p = this.phi, load = this.soil.load * 1600;
    const pol = (c, a) => [Math.hypot(c.x, c.y), a + Math.atan2(c.y, c.x)];
    const m3 = g.bucket.mass + load, w = load / m3;
    const c3 = { x: g.bucket.com.x * (1 - w) + g.bucket.loadCom.x * w, y: g.bucket.com.y * (1 - w) + g.bucket.loadCom.y * w };
    return [
      { m: g.boom.mass, a: [pol(g.boom.com, p[0])] },
      { m: g.arm.mass, a: [[g.boom.len, p[0]], pol(g.arm.com, p[1])] },
      { m: m3, a: [[g.boom.len, p[0]], [g.arm.len, p[1]], pol(c3, p[2])] },
    ];
  }
  _gravity() {
    const q = [0, 0, 0];
    for (const b of this._bodies()) b.a.forEach(([r, a], j) => { q[j] += b.m * G * r * Math.cos(a); });
    return q;
  }

  _kin() {
    const p = this.phi, w = this.om, o = this._o || (this._o = [0, 0]);
    boomCyl(p[0], o); this.s[0] = o[0] - CYL[0].closed; this.r[0] = o[1]; this.v[0] = o[1] * w[0];
    armCyl(p[1] - p[0], o); this.s[1] = o[0] - CYL[1].closed; this.r[1] = o[1]; this.v[1] = o[1] * (w[1] - w[0]);
    bucketCyl(p[2] - p[1], o); this.s[2] = o[0] - CYL[2].closed; this.r[2] = o[1]; this.v[2] = o[1] * (w[2] - w[1]);
  }

  step(u, dt) {
    const n = Math.round(dt / this.h);
    for (let k = 0; k < n; k++) this._sub(u, this.h);
    if (this.useSoil) {
      this.soil.spill(this.phi[2], this.tip.x, this.tip.z, dt, GEO.bucket);
      this.settleT += dt;
      if (this.settleT > 0.03) { this.settleT = 0; this.soil.settle(); }
    }
    this.t += dt;
  }

  _sub(u, h) {
    const H = HYD, pu = H.pump, f = this.fault;

    // Load-holding valves need pilot oil to open.
    this.hold += ((u.pilot ? 1 : 0) - this.hold) * h / H.holdTau;

    // Valves and cylinders
    let qSum = 0, gSum = 0, work = 0;
    for (let i = 0; i < 3; i++) {
      const c = CYL[i];
      if (!f.stuck[i]) {
        const cmd = u.pilot ? Math.max(-1, Math.min(1, u.y[i])) : 0;
        const a = H.valveWn * H.valveWn * (cmd - this.x[i]) - 2 * H.valveZeta * H.valveWn * this.dx[i];
        this.dx[i] += a * h; this.x[i] += this.dx[i] * h;
      } else this.dx[i] = 0;
      const hy = H.hysteresis / 2, x = this.xs[i] = Math.max(this.x[i] - hy, Math.min(this.x[i] + hy, this.xs[i]));
      const open = Math.min(1, Math.max(0, (Math.abs(x) - H.overlap[i]) / (1 - H.overlap[i]))) * this.hold * H.gain[i];

      let pA = this.pA[i], pB = this.pB[i], qA = 0, qB = 0, gA = 0, gB = 0, qIn = 0;
      if (open > 0) {
        if (x > 0) {
          const dp = this.P - pA;
          qIn = orifice(Math.min(dp, H.dpComp * BAR), H.qExt[i] * LPM * open, H.dpComp * BAR);
          if (dp < H.dpComp * BAR) { gA += slope; gSum += slope; }
          qA += qIn;
          const q = orifice(pB, H.qRet[i] * LPM * open, H.dropB[i] * BAR); qB -= q; gB += slope;
        } else {
          const dp = this.P - pB;
          qIn = orifice(Math.min(dp, H.dpComp * BAR), H.qRet[i] * LPM * open, H.dpComp * BAR);
          if (dp < H.dpComp * BAR) { gB += slope; gSum += slope; }
          qB += qIn;
          const q = orifice(pA, H.qExt[i] * LPM * open, H.dropA[i] * BAR); qA -= q; gA += slope;
        }
      }
      this.qIn[i] = qIn; qSum += qIn;

      // Leakage: past the piston, past the rod seal (fault only) and through the closed spool.
      const kp = f.seal[i] ? 5e-12 : 1e-15, kr = f.seal[i] ? 5e-12 : 0, ks = H.spoolLeak * this.hold;
      const ql = kp * (pA - pB);
      qA -= ql + ks * pA; gA += kp + ks;
      qB += ql - (ks + kr) * pB; gB += kp + ks + kr;

      // Port relief valves
      const pr = H.portRelief * BAR, kq = 1e-9;
      if (pA > pr) { qA -= kq * (pA - pr); gA += kq; }
      if (pB > pr) { qB -= kq * (pB - pr); gB += kq; }

      // dp/dt = stiffness / volume * (flow in - flow used by movement - leakage), solved semi-implicitly
      const s = Math.min(c.stroke, Math.max(0, this.s[i])), v = this.v[i];
      const cA = H.beta / (H.deadA[i] + c.areaA * s), cB = H.beta / (H.deadB[i] + c.areaB * (c.stroke - s));
      pA += h * cA * (qA - c.areaA * v) / (1 + h * cA * gA);
      pB += h * cB * (qB + c.areaB * v) / (1 + h * cB * gB);
      this.pA[i] = pA > 0 ? pA : 0;    // anti-cavitation valves refill the chamber at tank pressure
      this.pB[i] = pB > 0 ? pB : 0;

      // Force on the rod: pressure, friction, end stops
      let F = this.pA[i] * c.areaA - this.pB[i] * c.areaB;
      work += F * v;
      F -= H.friction[i] * Math.tanh(v / 0.005) + H.viscous[i] * v;
      if (this.s[i] < 0) F += -this.s[i] * 5e7 - Math.min(0, v) * 2e5;
      if (this.s[i] > c.stroke) F += (c.stroke - this.s[i]) * 5e7 - Math.max(0, v) * 2e5;
      this.F[i] = F;
    }

    // Pump: swivels to hold the pressure set by its solenoid
    this.pSet += (Math.max(pu.standby, Math.min(pu.max, u.pumpBar)) * BAR - this.pSet) * h / pu.solTau;
    const full = pu.disp * pu.rpm / 60 * (f.pump ? 0.62 : 1), leak = pu.volLeak * (f.pump ? 5 : 1);
    this.qPump = Math.max(0, full * this.swash - leak * this.P);
    const cP = pu.lineBeta / pu.lineVol, rel = pu.relief * BAR;
    const qRel = this.P > rel ? (this.P - rel) * 1e-9 : 0, gRel = this.P > rel ? 1e-9 : 0;
    const bleed = 1.2 * LPM * this.P / (100 * BAR), gBleed = 1.2 * LPM / (100 * BAR); // pilot supply and block leakage
    const dP = cP * (full * this.swash - leak * this.P - qSum - qRel - bleed) / (1 + h * cP * (gSum + gRel + leak + gBleed));
    const e = (this.pSet - this.P - pu.td * dP) / pu.eSat;
    this.swash = Math.max(0, Math.min(1, this.swash + h / pu.tStroke * Math.max(-1, Math.min(1, e))));
    this.P = Math.max(0, this.P + h * dP);

    this._mechanics(h);

    // Oil temperature: every watt from the pump that does not reach a cylinder rod heats the oil.
    const tk = H.tank, heat = Math.max(0, this.P * full * this.swash - work) + tk.idle;
    if (f.cooler) this.T += 6000 / tk.heatCap * TRIP_SPEEDUP * h;
    else {
      const fan = Math.max(0, Math.min(1, (this.T - tk.fanFrom) / (tk.fanFull - tk.fanFrom)));
      const k = this.cooling ? TRIP_SPEEDUP : 1;
      this.T += k * (heat - (tk.walls + tk.cooler * fan) * (this.T - tk.ambient)) / tk.heatCap * h;
      if (this.T < 55) this.cooling = false;
    }
    this.heat = heat;
  }

  _mechanics(h) {
    // Three-link arm in absolute angles: M(phi) * acc + centrifugal + gravity = cylinder moments + digging force
    const g = GEO, p = this.phi, w = this.om, L1 = g.boom.len, L2 = g.arm.len, L3 = g.bucket.len;
    const s1 = Math.sin(p[0]), c1 = Math.cos(p[0]), s2 = Math.sin(p[1]), c2 = Math.cos(p[1]), s3 = Math.sin(p[2]), c3 = Math.cos(p[2]);
    const load = this.soil.load * 1600, m1 = g.boom.mass, m2 = g.arm.mass, m3 = g.bucket.mass + load;
    const k = load / m3, bx = g.bucket.com.x * (1 - k) + g.bucket.loadCom.x * k, by = g.bucket.com.y * (1 - k) + g.bucket.loadCom.y * k;
    // Centre of mass vectors in world axes
    const r1x = g.boom.com.x * c1 - g.boom.com.y * s1, r1z = g.boom.com.x * s1 + g.boom.com.y * c1;
    const r2x = g.arm.com.x * c2 - g.arm.com.y * s2, r2z = g.arm.com.x * s2 + g.arm.com.y * c2;
    const r3x = bx * c3 - by * s3, r3z = bx * s3 + by * c3;
    const l1x = L1 * c1, l1z = L1 * s1, l2x = L2 * c2, l2z = L2 * s2, l3x = L3 * c3, l3z = L3 * s3;

    // First moments: a1, a2 are the summed mass vectors carried by the boom and arm
    const a1x = m2 * r2x + m3 * l2x, a1z = m2 * r2z + m3 * l2z;
    let M11 = g.boom.inertia + m1 * (r1x * r1x + r1z * r1z) + (m2 + m3) * L1 * L1;
    let M22 = g.arm.inertia + m2 * (r2x * r2x + r2z * r2z) + m3 * L2 * L2;
    let M33 = g.bucket.inertia * (1 + load / 200) + m3 * (r3x * r3x + r3z * r3z);
    let M12 = l1x * a1x + l1z * a1z, M13 = m3 * (l1x * r3x + l1z * r3z), M23 = m3 * (l2x * r3x + l2z * r3z);
    // Centrifugal terms use the cross products of the same vectors
    const C12 = l1z * a1x - l1x * a1z, C13 = m3 * (l1z * r3x - l1x * r3z), C23 = m3 * (l2z * r3x - l2x * r3z);
    const w1 = w[0] * w[0], w2 = w[1] * w[1], w3 = w[2] * w[2];
    const T1 = this.F[0] * this.r[0], T2 = this.F[1] * this.r[1], T3 = this.F[2] * this.r[2];
    let q1 = T1 - T2 - G * (m1 * r1x + (m2 + m3) * l1x) - (C12 * w2 + C13 * w3);
    let q2 = T2 - T3 - G * a1x - (-C12 * w1 + C23 * w3);
    let q3 = T3 - G * m3 * r3x - (-C13 * w1 - C23 * w2);

    // Digging force acts against the tip motion. It is solved together with the motion so it cannot bounce.
    const vx = -(l1z * w[0] + l2z * w[1] + l3z * w[2]), vz = l1x * w[0] + l2x * w[1] + l3x * w[2];
    this.tipV.x = vx; this.tipV.z = vz; this.digForce = 0;
    if (this.useSoil) {
      const ahead = this.tip.x + Math.max(-0.03, Math.min(0.03, vx * 0.3)); // soil the tip is about to meet
      const depth = this.soil.height(ahead) - this.tip.z;
      if (depth > 0.002) {
        const sp = Math.hypot(vx, vz), Fm = this.soilStrength * g.bucket.width * depth + 300, d = Fm / (sp + 0.05);
        this.digForce = d * sp;
        q1 -= d * (-l1z * vx + l1x * vz); q2 -= d * (-l2z * vx + l2x * vz); q3 -= d * (-l3z * vx + l3x * vz);
        const hd = h * d;
        M11 += hd * L1 * L1; M22 += hd * L2 * L2; M33 += hd * L3 * L3;
        M12 += hd * (l1x * l2x + l1z * l2z); M13 += hd * (l1x * l3x + l1z * l3z); M23 += hd * (l2x * l3x + l2z * l3z);
      }
    }

    // Solve the symmetric 3 by 3 system
    const A = M22 * M33 - M23 * M23, B = M13 * M23 - M12 * M33, C = M12 * M23 - M13 * M22;
    const det = M11 * A + M12 * B + M13 * C;
    w[0] += h * (A * q1 + B * q2 + C * q3) / det;
    w[1] += h * (B * q1 + (M11 * M33 - M13 * M13) * q2 + (M12 * M13 - M11 * M23) * q3) / det;
    w[2] += h * (C * q1 + (M12 * M13 - M11 * M23) * q2 + (M11 * M22 - M12 * M12) * q3) / det;
    p[0] += h * w[0]; p[1] += h * w[1]; p[2] += h * w[2];
    this._kin();
    this.tip.x = g.boomPivot.x + L1 * Math.cos(p[0]) + L2 * Math.cos(p[1]) + L3 * Math.cos(p[2]);
    this.tip.z = g.boomPivot.z + L1 * Math.sin(p[0]) + L2 * Math.sin(p[1]) + L3 * Math.sin(p[2]);
    if (this.useSoil) {
      if (this.tip.z < this.soil.height(this.tip.x)) this.soil.cut(this.tip.x, this.tip.z, g.bucket);
      else this.soil.lastX = this.tip.x;
    }
  }

  // Transmitter signals in mA, as they arrive at the PLC analogue inputs
  sensors() {
    const n = this.useNoise ? this.gauss : () => 0, f = this.fault, bar = 16 / SENS.pMax;
    const pos = this.s.map((s, i) => {
      if (f.sensor[i] === 1) return 0;                                   // broken wire
      const off = f.sensor[i] === 2 ? 0.06 : 0;                          // sudden 60 mm jump
      return 4 + 16 * (s + off + SENS.noisePos * n()) / CYL[i].stroke;
    });
    return {
      pos,
      pA: this.pA.map((p) => 4 + bar * (p / BAR + SENS.noiseP * n())),
      pB: this.pB.map((p) => 4 + bar * (p / BAR + SENS.noiseP * n())),
      pump: 4 + bar * (this.P / BAR + SENS.noiseP * n()),
      temp: 4 + 16 * (this.T + SENS.noiseT * n() - SENS.tMin) / (SENS.tMax - SENS.tMin),
    };
  }

  repair() {
    if (this.fault.cooler) this.cooling = true;
    this.fault = { stuck: [false, false, false], seal: [false, false, false], sensor: [0, 0, 0], pump: false, cooler: false };
  }
}
