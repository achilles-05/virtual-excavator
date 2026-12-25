// Where the screen gets its data from: the simulation in this page, or a PLC behind the OPC UA bridge.
import { Rig, newOperator } from '../sim/rig.js';
import { loadPlc } from '../sim/load.js';
import { snapshot } from '../sim/view.js';
import { inject } from './alarms.js';

export async function openSource() {
  if (new URLSearchParams(location.search).has('live')) return new RemoteSource();
  const { files } = await loadPlc(async (n) => {
    const r = await fetch(new URL(`../plc/${n}`, import.meta.url)); if (!r.ok) throw new Error(`cannot load plc/${n}`); return r.text();
  });
  return new LocalSource(files);
}

class LocalSource {
  constructor(files) {
    this.live = false; this.files = files; this.rig = new Rig(files, { seed: 1 + Math.floor(Math.random() * 1e6) });
    this.op = this.rig.op; this.plc = this.rig.plc; this.acc = 0; this.onCycle = null; this.pulses = [];
    this.view = snapshot(this.rig.machine, this.rig.io, this.rig.hmi);
  }
  // Run as many 10 ms PLC cycles as real time has passed. After a pause it carries on, it does not catch up.
  advance(dt) {
    this.acc = Math.min(this.acc + dt, 0.1); let ran = false;
    while (this.acc >= 0.01) {
      this.acc -= 0.01; ran = true;
      this.pulses = this.pulses.filter((p) => { this.op[p.name] = p.n > 0; return p.n-- > 0; });
      this.rig.cycle(); if (this.onCycle) this.onCycle(this.rig);
    }
    if (ran) this.view = snapshot(this.rig.machine, this.rig.io, this.rig.hmi);
  }
  press(name) { this.pulses.push({ name, n: 3 }); }
  inject(id, axis) { inject(this.rig.machine.fault, id, axis); }
  repair() { this.rig.machine.repair(); }
  refill() { this.rig.machine.soil.reset(); }
}

class RemoteSource {
  constructor() {
    this.live = true; this.op = newOperator(); this.view = null; this.sent = ''; this.wait = 0;
    const es = new EventSource('/live');
    es.onmessage = (e) => { this.view = JSON.parse(e.data); };
  }
  advance(dt) {
    this.wait -= dt; const now = JSON.stringify(this.op);
    if (this.wait > 0 || (now === this.sent && this.wait > -1)) return;
    this.sent = now; this.wait = 0.02; this.post('/op', this.op);
  }
  post(url, body) { fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {}); }
  press(name) { this.op[name] = true; setTimeout(() => { this.op[name] = false; }, 120); }
  inject(id, axis) { this.post('/fault', { id, axis }); }
  repair() { this.post('/fault', { id: 'repair' }); }
  refill() { this.post('/fault', { id: 'refill' }); }
}
