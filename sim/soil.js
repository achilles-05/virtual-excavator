// Ground surface as a row of columns. The bucket tip cuts it, fills the bucket and can dump it again.

export class Soil {
  constructor(x0 = 0, x1 = 8, dx = 0.02) {
    this.x0 = x0; this.dx = dx; this.n = Math.round((x1 - x0) / dx) + 1;
    this.h = new Float64Array(this.n);
    this.load = 0;            // soil in the bucket, m3
    this.lastX = null;
  }
  reset() { this.h.fill(0); this.load = 0; this.lastX = null; }

  height(x) {
    const f = (x - this.x0) / this.dx, i = Math.floor(f);
    if (i < 0 || i >= this.n - 1) return 0;
    return this.h[i] + (this.h[i + 1] - this.h[i]) * (f - i);
  }

  // Remove everything above the tip path between the last position and this one.
  cut(x, z, bucket) {
    const from = this.lastX === null ? x : this.lastX;
    this.lastX = x;
    const a = Math.max(0, Math.ceil((Math.min(from, x) - this.x0) / this.dx - 0.5));
    const b = Math.min(this.n - 1, Math.floor((Math.max(from, x) - this.x0) / this.dx + 0.5));
    for (let i = a; i <= b; i++) {
      if (this.h[i] > z) {
        const v = (this.h[i] - z) * this.dx * bucket.width;
        this.h[i] = z;
        this.load = Math.min(bucket.capacity, this.load + v);   // spill beyond a full bucket is not tracked
      }
    }
  }

  // phi is the bucket angle. The bucket holds less and less as it opens.
  spill(phi, x, z, dt, bucket) {
    const hold = Math.min(1, Math.max(0, (-phi - 1.15) / 0.75)) * bucket.capacity;
    if (this.load <= hold) return;
    const out = Math.min(this.load - hold, 0.35 * dt);
    this.load -= out;
    if (z < this.height(x) - 0.05) return;
    const c = Math.round((x - this.x0) / this.dx), w = 16;
    const add = out / (bucket.width * this.dx * w);
    for (let i = c - w; i <= c + w; i++) {
      if (i >= 0 && i < this.n) this.h[i] += add * (1 - Math.abs(i - c) / w);
    }
  }

  // Loose heaps settle to a natural slope. Cut faces below ground are left standing.
  settle() {
    const m = 0.8 * this.dx;
    for (let i = 1; i < this.n - 1; i++) {
      if (this.h[i] <= 0) continue;
      for (const j of [i - 1, i + 1]) {
        const d = this.h[i] - this.h[j] - m;
        if (d > 0) { this.h[i] -= d * 0.25; this.h[j] += d * 0.25; }
      }
    }
  }
}
