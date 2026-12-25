// A tireless operator for the long tests: digs, swings, dumps, grades, parks and pauses at random.
export class RandomOperator {
  constructor(rig, seed = 1) { this.r = rig; this.s = seed; this.jobs = {}; }
  rnd(a = 0, b = 1) { this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0; return a + (b - a) * (this.s / 4294967296); }
  wait(t) { return this.r.run(t, this.each); }
  lever(j, t) { this.r.op.joy = j; const ok = this.wait(t); return ok; }
  neutral(t = 0.6) { return this.lever([0, 0, 0], t); }
  tap(b) { this.r.op[b] = true; this.wait(0.03); this.r.op[b] = false; return this.wait(0.03); }

  // Runs until the given time. each(rig) may return false to stop.
  work(seconds, each) {
    this.each = each; const r = this.r, end = r.t + seconds; if (!this.wait(0.1)) return false;
    while (r.t < end) {
      const k = this.rnd(); let job;
      if (k < 0.35) job = 'levers'; else if (k < 0.55) job = 'dig'; else if (k < 0.72) job = 'grade'; else if (k < 0.87) job = 'pose'; else job = 'pause';
      this.jobs[job] = (this.jobs[job] || 0) + 1;
      if (!this[job]()) return false;
    }
    return true;
  }
  manual() { return r_mode(this.r) === 2 || (this.neutral(0.8) && this.tap('manual')); }
  levers() {
    if (!this.manual()) return false;
    for (let i = 0, n = this.rnd(2, 7); i < n; i++) {
      const j = [0, 0, 0].map(() => (this.rnd() < 0.55 ? this.rnd(-1, 1) : 0));
      if (this.r.machine.tip.z < -1.2 && j[0] < 0) j[0] = -j[0];   // do not keep driving into the ground
      if (!this.lever(j, this.rnd(0.2, 2.5))) return false;
    }
    return this.neutral(this.rnd(0.1, 2));
  }
  dig() {
    if (!this.manual()) return false;
    const go = (p) => { this.r.op.pose = p; this.r.op.poseRun = true; const ok = this.wait(6); this.r.op.poseRun = false; return ok; };
    return go([this.rnd(0.50, 0.56), this.rnd(0.08, 0.2), 0.32]) && this.lever([-this.rnd(0, 0.3), 1, this.rnd(0, 0.3)], this.rnd(2, 4))
      && this.lever([this.rnd(0.2, 0.6), 0.4, 1], 2) && this.lever([1, 0, 0.3], 2) && this.neutral(0.5)
      && this.lever([0, -1, 0], 2) && this.lever([0, 0, -1], 2.5) && this.neutral(1);
  }
  grade() {
    const r = this.r; if (!this.neutral(0.8)) return false;
    r.op.depth = this.rnd(0, 0.6); r.op.slope = this.rnd(-10, 10);
    if (!this.tap('auto')) return false; const lever = [0, this.rnd(0.4, 1), 0], t0 = r.t;
    while (r.t - t0 < 60 && r.hmi.iGrade !== 6 && r.hmi.iGrade !== 7) {
      if (!this.lever(lever, 1)) return false;
      if (this.rnd() < 0.05 && !this.neutral(this.rnd(0.3, 4))) return false;   // lets go halfway and carries on
    }
    return this.neutral(0.8) && this.tap('manual');
  }
  pose() {
    if (!this.manual()) return false; this.r.op.pose = [this.rnd(0.45, 0.85), this.rnd(0.05, 0.65), this.rnd(0.05, 0.5)];
    this.r.op.poseRun = true; const ok = this.wait(this.rnd(2, 8)); this.r.op.poseRun = false; return ok && this.wait(0.3);
  }
  pause() { return this.neutral(this.rnd(5, 40)); }
}
const r_mode = (r) => r.hmi.iMode;
