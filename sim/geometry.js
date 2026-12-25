// Machine geometry and data for a 6 t class excavator. SI units, angles in radians.
// x points away from the machine, z points up, ground level is z = 0.
// Each link has a local frame: x runs from its own pivot to the next pivot, y is the upper or outer side.

const D = Math.PI / 180;

export const GEO = {
  boomPivot: { x: 0.25, z: 1.05 },
  boom: {
    len: 3.10, mass: 340, com: { x: 1.50, y: 0.22 }, inertia: 290,
    cylBase: { x: 0.30, y: -0.55 },      // on the chassis, relative to the boom pivot
    cylRod: { x: 1.70, y: 0.30 },        // on the boom
  },
  arm: {
    len: 1.60, mass: 170, com: { x: 0.55, y: 0.06 }, inertia: 58,
    cylBase: { x: 1.50, y: 0.50 },       // on the boom
    cylRod: { x: -0.407, y: 0.167 },     // tail of the arm
  },
  bucket: {
    len: 1.00, mass: 130, com: { x: 0.42, y: 0.16 }, inertia: 16,
    width: 0.60, capacity: 0.17,         // m, m3
    loadCom: { x: 0.50, y: 0.14 },
    cylBase: { x: 0.28, y: 0.33 },       // on the arm
    rocker: { x: 1.39, y: 0.0 },         // rocker pivot on the arm
    rockerLen: 0.40, linkLen: 0.36,      // the two bars of the bucket linkage
    pinLen: 0.215, pinAngle: 104 * D,    // link pin on the bucket
  },
};

// Cylinders: bore and rod from the Rexroth CDH1 table, RE 17332 (2021-07). Areas in m2.
const cyl = (bore, rod, closed, stroke) => ({
  bore, rod, closed, stroke,
  areaA: Math.PI / 4 * bore ** 2,
  areaB: Math.PI / 4 * (bore ** 2 - rod ** 2),
});
export const CYL = [
  cyl(0.100, 0.070, 1.220, 0.915),  // boom
  cyl(0.080, 0.056, 1.340, 0.729),  // arm
  cyl(0.063, 0.045, 0.855, 0.580),  // bucket
];

export const AXES = ['boom', 'arm', 'bucket'];

const g = GEO, hyp = Math.hypot, at2 = Math.atan2;
const B = {
  a: hyp(g.boom.cylBase.x, g.boom.cylBase.y), b: hyp(g.boom.cylRod.x, g.boom.cylRod.y),
  off: at2(g.boom.cylRod.y, g.boom.cylRod.x) - at2(g.boom.cylBase.y, g.boom.cylBase.x),
};
const A = {
  a: hyp(g.arm.cylBase.x - g.boom.len, g.arm.cylBase.y), b: hyp(g.arm.cylRod.x, g.arm.cylRod.y),
  off: at2(g.arm.cylBase.y, g.arm.cylBase.x - g.boom.len) - at2(g.arm.cylRod.y, g.arm.cylRod.x),
};
// Bucket linkage in a frame centred on the bucket pivot, axes along the arm.
const K = {
  gx: g.bucket.cylBase.x - g.arm.len, gy: g.bucket.cylBase.y,
  nx: g.bucket.rocker.x - g.arm.len, ny: g.bucket.rocker.y,
};
export const LINK = { boom: B, arm: A, bucket: K };

// Each function returns the pin to pin length and its derivative (the moment arm) in out[0], out[1].
export function boomCyl(phi1, out) {
  const y = phi1 + B.off, L = Math.sqrt(B.a * B.a + B.b * B.b - 2 * B.a * B.b * Math.cos(y));
  out[0] = L; out[1] = B.a * B.b * Math.sin(y) / L;
}
export function armCyl(theta2, out) {
  const y = A.off - theta2, L = Math.sqrt(A.a * A.a + A.b * A.b - 2 * A.a * A.b * Math.cos(y));
  out[0] = L; out[1] = -A.a * A.b * Math.sin(y) / L;
}
export function bucketCyl(theta3, out, pts) {
  const b = g.bucket, psi = theta3 + b.pinAngle;
  const kx = b.pinLen * Math.cos(psi), ky = b.pinLen * Math.sin(psi);
  const dx = kx - K.nx, dy = ky - K.ny, L = hyp(dx, dy);
  const p = (b.rockerLen ** 2 - b.linkLen ** 2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(b.rockerLen ** 2 - p * p, 1e-9));
  const hx = K.nx + (p * dx - h * dy) / L, hy = K.ny + (p * dy + h * dx) / L;
  const s = hyp(hx - K.gx, hy - K.gy);
  // The link length is constant, which ties the rocker speed to the bucket speed.
  const lx = hx - kx, ly = hy - ky, px = -(hy - K.ny), py = hx - K.nx;
  const w = (lx * -ky + ly * kx) / (lx * px + ly * py);
  out[0] = s; out[1] = w * ((hx - K.gx) * px + (hy - K.gy) * py) / s;
  if (pts) { pts.hx = hx; pts.hy = hy; pts.kx = kx; pts.ky = ky; }
}

// Solve for the link angles that give three cylinder strokes (used to set a start pose).
export function anglesFromStrokes(s) {
  const o = [0, 0];
  const solve = (f, target, lo, hi) => {
    f(lo, o); const up = o[0] < target;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2; f(m, o);
      if ((o[0] < target) === up) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  };
  const p1 = solve(boomCyl, CYL[0].closed + s[0], -60 * D, 75 * D);
  const t2 = solve(armCyl, CYL[1].closed + s[1], -15 * D, -165 * D);
  const t3 = solve(bucketCyl, CYL[2].closed + s[2], 35 * D, -150 * D);
  return [p1, p1 + t2, p1 + t2 + t3];
}

export function tipPosition(phi) {
  const p = g.boomPivot;
  return {
    x: p.x + g.boom.len * Math.cos(phi[0]) + g.arm.len * Math.cos(phi[1]) + g.bucket.len * Math.cos(phi[2]),
    z: p.z + g.boom.len * Math.sin(phi[0]) + g.arm.len * Math.sin(phi[1]) + g.bucket.len * Math.sin(phi[2]),
  };
}
