// The PLC program against the machine model, compared with the targets of the project.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, parts } from './pool.js';

const run = {                          // all start at once, the slowest first
  shifts: [21, 22].map((seed) => check('shift', seed, 30)), leaks: parts('leaks', 4), grade: parts('gradeSweep', 6), rest: parts('atRest', 2),
  faults: check('faults'), grading: check('faultsWhileGrading'), open: check('stuckOpen'), estop: check('estop'), modes: check('modes'),
  manual: check('manualDriving'), hand: check('handCalculations'), solver: check('solver'), kin: check('kinematics'),
};
const under = (value, limit, what) => assert.ok(value < limit, `${what}: ${value.toFixed(2)}, limit ${limit}`);

test('model: speeds, pressures and flows are within 5 % of hand calculations', async () => {
  for (const r of await run.hand) under(r.diff, 5, `${r.name}, ${r.sim.toFixed(1)} against ${r.hand.toFixed(1)} ${r.unit}, difference in %`);
});
test('model: half the time step changes nothing, and energy is conserved', async () => {
  const s = await run.solver; under(s.step_mm, 0.5, 'cylinder position, mm'); under(s.energy_pct, 0.5, 'energy balance, %');
});
test('model and PLC agree on the arm geometry', async () => {
  const k = await run.kin; under(k.tip_mm, 0.01, 'bucket tip, mm'); under(k.stroke_mm, 0.01, 'strokes, mm');
});
test('modes and interlocks', async () => {
  for (const [name, v] of Object.entries(await run.modes)) { if (typeof v === 'boolean') assert.ok(v, name); else under(v, 0.5, name); }
});
test('levers ramp up, end stops are soft and the pump shares its oil fairly', async () => {
  const m = await run.manual; assert.ok(m.endGap_mm > 5, `gap to the metal end stop ${m.endGap_mm.toFixed(1)} mm`); under(m.rampOfLimit, 1.001, 'ramp');
  for (const k of m.kept) under(Math.abs(k - m.factor), 0.03, 'share of a cylinder against the common factor');
});
test('emergency stop closes all valves within one PLC cycle', async () => {
  const e = await run.estop; assert.equal(e.sameCycle, e.cases); under(e.travel_mm, 10, 'travel after the stop, mm');
});
test('position error at rest is under 5 mm', async () => {
  const r = await run.rest; assert.ok(r.every((x) => x.alarm === 0)); under(Math.max(...r.flatMap((x) => x.errors)), 5, 'largest error, mm');
});
test('Auto Grade keeps the bucket tip within 30 mm of the line', async () => {
  const g = await run.grade; assert.equal(g.length, 98);
  for (const p of g) { const at = `${p.depth} m deep, ${p.slope} deg, lever ${p.lever}`; assert.equal(p.state, 6, `${at} did not finish, alarm ${p.alarm}`); under(p.worst, 30, at); }
});
test('every fault is found, named correctly and ends in the safe state', async () => {
  for (const f of await run.faults) { assert.equal(f.got, f.want, `${f.name} ${f.axis}`); assert.ok(f.safe, `${f.name} ${f.axis} safe state`); if ('recovers' in f) assert.ok(f.recovers, `${f.name}: reset after repair`); }
});
test('faults are also found in the middle of an Auto Grade pass', async () => {
  for (const f of await run.grading) assert.equal(f.got, f.want, `${f.id} ${f.axis}`);
});
test('a leaking cylinder is found wherever it carries load, above 10 bar', async () => {
  for (const l of await run.leaks) { if (l.bar > 10) assert.ok(l.right, `axis ${l.axis} at ${l.bar.toFixed(0)} bar gave ${l.got}`); else assert.ok(l.right || l.got === 0, `wrong alarm ${l.got}`); }
});
test('a valve that sticks open is found at the latest when the pump builds pressure', async () => {
  for (const f of await run.open) assert.equal(f.got, f.want, `${f.axis} ${f.dir}`);
});
test('30 minutes of normal work without a false alarm', async () => {
  for (const s of await Promise.all(run.shifts)) assert.equal(s.alarm, 0, `seed ${s.seed}, alarm ${s.alarm} after ${s.minutes.toFixed(1)} min`);
});
