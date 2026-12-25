// Runs the whole loop over OPC UA against the simulated PLC in a second process and measures it.
// Writes the numbers to docs/link-test.json, where the test report picks them up. Takes one to two minutes.
import { writeFile } from 'node:fs/promises';
import { loadPlcFromDisk } from '../sim/load.js';
import { Link, Bench, startPlc } from './link.js';

const PORT = 48410, plc = await startPlc(PORT);
const link = new Link((await loadPlcFromDisk()).files, `opc.tcp://localhost:${PORT}`); await link.connect();
const b = new Bench(link, { seed: 11 }), { op, machine: m } = b, r = {};
const wait = async (f, limit = 30) => { const end = m.t + limit; let ok = false; await b.run(() => { ok = Boolean(f()); return !ok && m.t < end; }); return ok; };
const press = async (n) => { op[n] = true; await wait(() => false, 0.1); op[n] = false; await wait(() => false, 0.1); };
const say = (t) => console.log(t);

await wait(() => false, 0.5); r.startAlarm = b.hmi.iAlarm;                  // the PLC ran without a machine until now, so it starts in Fault
await press('reset'); await wait(() => b.hmi.iMode === 1, 3); await press('manual'); say(`mode after pressing Manual: ${b.hmi.iMode}`);
r.passes = [];
for (const [depth, slope] of [[0.3, 0], [0.5, -6]]) {
  op.depth = depth; op.slope = slope; await press('auto'); op.joy[1] = 1; let worst = 0, sum = 0, n = 0;
  const done = await wait(() => { if (b.hmi.iGrade === 5) { const a = slope * Math.PI / 180, e = (m.tip.z + depth - (m.tip.x - 4) * Math.tan(a)) * Math.cos(a) * 1000; worst = Math.max(worst, Math.abs(e)); sum += e * e; n++; } return b.hmi.iGrade === 6 || b.hmi.iAlarm; });
  op.joy[1] = 0; await wait(() => false, 0.8); r.passes.push({ depth, slope, done: done && !b.hmi.iAlarm, worst_mm: +worst.toFixed(1), rms_mm: +Math.sqrt(sum / n).toFixed(1) }); say(JSON.stringify(r.passes.at(-1))); await press('manual');
}
op.joy = [0.8, 0, 0]; await wait(() => false, 0.6); op.estop = true; let t0 = performance.now(); await wait(() => b.io.rValveBoom === 0 && !b.io.xPilotValve, 3); r.estop_ms = +(performance.now() - t0).toFixed(1); op.joy = [0, 0, 0]; op.estop = false; await wait(() => false, 0.3); await press('reset'); await press('manual');
m.fault.sensor[1] = 1; t0 = performance.now(); await wait(() => b.hmi.iAlarm === 302, 3); r.wire_ms = +(performance.now() - t0).toFixed(1); m.repair(); await press('reset'); await press('manual'); r.modeAfterRepair = b.hmi.iMode;
const q = (a, p) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2);
r.swap_ms = { median: q(b.swapMs, 0.5), p99: q(b.swapMs, 0.99), max: q(b.swapMs, 1) }; r.period_ms = { median: q(b.periodMs, 0.5), p99: q(b.periodMs, 0.99), max: q(b.periodMs, 1) }; r.exchanges = b.life; r.signals = link.out.length + link.in.length;

// Pull the plug: the PLC must notice within half a second that the life counter stands still.
await wait(() => false, 1); op.joy = [0.6, 0, 0]; await wait(() => false, 0.5); const silent = performance.now(); let alarm = 0; while (!alarm && performance.now() - silent < 3000) { await new Promise((ok) => setTimeout(ok, 5)); const [x] = await link.session.read([link.reads[link.in.findIndex((s) => s.name === 'iAlarm')]]); alarm = x.value.value; }
r.lost = { alarm, ms: Math.round(performance.now() - silent) };
await link.close(); plc.kill();
say(JSON.stringify(r, null, 1)); await writeFile(new URL('../docs/link-test.json', import.meta.url), `${JSON.stringify(r, null, 2)}\n`);
