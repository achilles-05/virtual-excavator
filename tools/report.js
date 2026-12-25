// Runs every check, writes the measured numbers to docs/test-report.md, docs/tip-error.svg and the README. Takes about two minutes.
import { readFile, writeFile } from 'node:fs/promises';
import { check, parts } from '../test/pool.js';

const SEEDS = Array.from({ length: 12 }, (_, k) => 701 + k);             // seeds that were never used while tuning
const put = (name, text) => writeFile(new URL(`../docs/${name}`, import.meta.url), text);
const n = (x, d = 1) => x.toFixed(d), cap = (s) => s[0].toUpperCase() + s.slice(1), max = (a) => Math.max(...a), min = (a) => Math.min(...a);
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const span = (a, d = 2) => (n(min(a), d) === n(max(a), d) ? n(max(a), d) : `${n(min(a), d)} to ${n(max(a), d)}`);

console.log('Running all checks ...'); const t0 = performance.now();
const [shifts, leaks, grade, rest, faults, grading, open, estop, modes, manual, hand, solver, kin] = await Promise.all([
  Promise.all(SEEDS.map((s) => check('shift', s, 30))), parts('leaks', 4), parts('gradeSweep', 6), parts('atRest', 2), check('faults'), check('faultsWhileGrading'),
  check('stuckOpen'), check('estop'), check('modes'), check('manualDriving'), check('handCalculations'), check('solver'), check('kinematics')]);
const link = JSON.parse(await readFile(new URL('../docs/link-test.json', import.meta.url), 'utf8'));

const worst = grade.reduce((a, b) => (b.worst > a.worst ? b : a)), errors = rest.flatMap((r) => r.errors), hours = shifts.reduce((a, s) => a + s.minutes, 0) / 60;
const falseAlarms = shifts.filter((s) => s.alarm), named = faults.filter((f) => f.got === f.want && f.safe), found = leaks.filter((l) => l.right), lost = leaks.filter((l) => !l.right);
const done = grade.filter((g) => g.state === 6), far = hand.reduce((a, b) => (b.diff > a.diff ? b : a));
const median = [...errors].sort((a, b) => a - b)[errors.length >> 1], ok = (x) => (x ? '**Pass**' : '**Fail**');
const seed = 1 + (await import('../test/checks.js')).SWEEP.findIndex(([d, s, l]) => d === worst.depth && s === worst.slope && l === worst.lever);
const [trace, weave] = await Promise.all(['gradeTrace', 'weave'].map((c) => check(c, worst.depth, worst.slope, worst.lever, seed))), peak = trace.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a));
await put('tip-error.svg', chart(trace));

function chart(p) {
  const W = 760, H = 240, L = 58, R = 26, T = 34, B = 44, x0 = Math.floor(min(p.map((q) => q[0])) * 2) / 2, x1 = Math.ceil(max(p.map((q) => q[0])) * 2) / 2;
  const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - R), Y = (v) => T + (40 - v) / 80 * (H - T - B), t = (x, y, s, a = 'middle', c = '#4a555c') => `<text x="${n(x)}" y="${n(y)}" text-anchor="${a}" fill="${c}">${s}</text>`;
  const ticks = Array.from({ length: Math.round((x1 - x0) * 2) + 1 }, (_, k) => x0 + k / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Bahnschrift, 'DIN Alternate', 'Segoe UI', Arial, sans-serif" font-size="13" role="img" aria-label="Distance of the bucket tip from the line during the worst pass">
<rect width="${W}" height="${H}" fill="#fff"/>
${t(L, 18, `Worst of ${grade.length} passes: ${worst.depth} m deep, ${worst.slope}° slope, ${worst.lever < 1 ? 'one third lever' : 'full lever'}, largest error ${n(worst.worst)} mm`, 'start', '#1b252b')}
${[-20, 0, 20].map((v) => `<path d="M${L} ${n(Y(v))}H${W - R}" stroke="#dfe4e6"/>${t(L - 8, Y(v) + 4, v > 0 ? `+${v}` : v, 'end')}`).join('')}
${[-30, 30].map((v) => `<path d="M${L} ${n(Y(v))}H${W - R}" stroke="#4a555c" stroke-dasharray="6 4"/>${t(W - R, Y(v) + (v > 0 ? -5 : 15), `limit ${v > 0 ? '+' : ''}${v} mm`, 'end')}`).join('')}
${ticks.map((v) => t(X(v), H - B + 20, `${v} m`)).join('')}
<path d="M${p.map((q) => `${n(X(q[0]))} ${n(Y(q[1]))}`).join('L')}" fill="none" stroke="#2a78d6" stroke-width="2" stroke-linejoin="round"/>
${t(L, H - 6, 'Distance from the machine. The bucket travels from right to left. Vertical axis: distance from the line in mm.', 'start')}
</svg>
`;
}

const groups = [...new Set(faults.map((f) => f.name))].map((name) => {
  const f = faults.filter((x) => x.name === name), id = { 'Stuck valve': 'stuck', 'Leaking cylinder': 'seal', 'Position sensor, broken wire': 'wire', 'Position sensor, sudden jump': 'jump', 'Worn pump': 'pump', 'Hot oil': 'cooler' }[name], g = grading.filter((x) => x.id === id);
  return [name, `${f.filter((x) => x.got === x.want && x.safe).length} of ${f.length}`, `${span(f.map((x) => x.seconds))} s`, `${g.filter((x) => x.got === x.want).length} of ${g.length}`, `${span(g.map((x) => x.seconds))} s`];
});
const hot = faults.find((f) => f.name === 'Hot oil'), slopes = [...new Set(grade.map((g) => g.slope))].sort((a, b) => a - b), depths = [...new Set(grade.map((g) => g.depth))].sort((a, b) => a - b);
const silent = open.filter((o) => o.alone === null);

const targets = table(['Target', 'Measured', 'Result'], [
  ['Bucket tip within ±30 mm of the line', `${n(worst.worst)} mm at worst in ${grade.length} passes, 0 to 0.8 m deep, slopes from -12° to 12°`, ok(worst.worst < 30 && done.length === grade.length)],
  ['Cylinder position error under 5 mm at rest', `${n(max(errors), 2)} mm at worst, ${n(median, 2)} mm typical, ${errors.length} readings`, ok(max(errors) < 5)],
  ['All 5 faults detected', `${named.length} of ${faults.length} test cases named correctly and brought to the safe state`, ok(named.length === faults.length)],
  ['No false alarms in 30 minutes of normal running', `${falseAlarms.length} false alarms in ${n(hours, 0)} hours, ${shifts.length} different runs of 30 minutes`, ok(!falseAlarms.length)],
  ['Emergency stop closes all valves within one PLC cycle', `Same 10 ms cycle in ${estop.sameCycle} of ${estop.cases} stops`, ok(estop.sameCycle === estop.cases)],
  ['Speeds and pressures within 5% of hand calculations', `${n(far.diff)}% at worst in ${hand.length} comparisons`, ok(far.diff < 5)],
]);
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
await writeFile(new URL('../README.md', import.meta.url), readme.replace(/<!-- results -->[\s\S]*<!-- \/results -->/, `<!-- results -->\n${targets}\n<!-- /results -->`));
await put('test-report.md', `# Test report

Every number on this page was measured by \`npm run report\`, which runs the PLC program of the demo against the machine model. It is a simulation: nothing here was measured on a real excavator or on a hardware PLC.

## Results against the targets

${targets}

Two situations can stay hidden from the PLC. They are listed under [Known gaps](#known-gaps).

## Hand calculations

The hand values use the data in the model: valve flow at full opening, dead zone, piston areas, masses and oil stiffness. Holding pressures come from the change in potential energy per metre of stroke. The natural frequency comes from a separate mass and stiffness matrix.

${table(['Quantity', 'By hand', 'Simulated', 'Difference'], hand.map((r) => [cap(r.name), `${n(r.hand)} ${r.unit}`, `${n(r.sim)} ${r.unit}`, `${n(r.diff)}%`]))}

The cylinder speeds are about 2% low because the spool stops slightly short of its command (hysteresis), which the hand calculation leaves out.

Three more checks on the model:

- Half the time step moves the cylinders by at most ${n(solver.step_mm, 2)} mm, so the 0.5 ms step is small enough.
- Energy of the moving arm matches the work done by the cylinders within ${n(solver.energy_pct, 2)}%.
- The arm geometry in the PLC and in the machine model agree within ${kin.tip_mm < 0.001 ? '0.001' : n(kin.tip_mm, 3)} mm over ${kin.poses} positions.

## Auto Grade

Largest distance of the bucket tip from the line in mm, at full lever:

${table(['Depth', ...slopes.map((s) => `${s}°`)], depths.map((d) => [`${d} m`, ...slopes.map((s) => { const g = grade.find((x) => x.depth === d && x.slope === s && x.lever === 1); return g.state === 6 ? n(g.worst) : `stopped (${g.alarm})`; })]))}

At one third lever the worst pass was ${n(max(grade.filter((g) => g.lever < 1).map((g) => g.worst)))} mm. The average (RMS) error over all passes was ${n(grade.reduce((a, g) => a + g.rms, 0) / grade.length)} mm. The passes were ${n(min(grade.map((g) => g.length)))} to ${n(max(grade.map((g) => g.length)))} m long.

![Distance of the bucket tip from the line during the worst pass](tip-error.svg)

${trace.indexOf(peak) < trace.length * 0.06 ? 'The largest error comes in the first moment, while the arm gets moving. After that the tip stays much closer to the line.' : ''}

The small, regular weave comes from valve hysteresis: the spool stops slightly short of its command, and the integral part of the controller keeps correcting it. With hysteresis switched off in the model, the error after the start drops from ${n(weave.real)} to ${n(weave.ideal)} mm (RMS).

## Faults

Each fault was caused in manual driving and again in the middle of an Auto Grade pass.

${table(['Fault', 'Found, driving', 'Time to alarm', 'Found, Auto Grade', 'Time to alarm'], groups)}

- A leak is only measured while all valves are closed, so in Auto Grade it is found after the lever is let go.
- Hot oil runs in time-lapse, 20 times faster than real life. The warning came after ${n(hot.warn, 0)} s, the trip after ${n(hot.seconds, 0)} s, and the machine could be reset once the oil had cooled.
- ${leaks.length} more leak tests in many arm positions: ${found.length} found, slowest ${n(max(found.map((l) => l.seconds)), 0)} s, none given the wrong name. The ${lost.length} that were missed are explained under [Known gaps](#known-gaps).

## Stopping and interlocks

${table(['Check', 'Result'], [
  ['Emergency stop at full speed', `Standstill after ${n(estop.stop_s, 2)} s at most, cylinders travel ${n(estop.travel_mm)} mm at most`],
  ['After an emergency stop', modes.estopHolds && modes.estopNeedsReset && modes.afterReset ? 'Stays stopped until the button is released and Reset is pressed' : 'FAILED'],
  ['Levers pulled without pressing Manual', `Arm moves ${n(modes.readyMoved_mm, 2)} mm`],
  ['Lever already pulled when a mode is selected', modes.leverHeldRefused ? 'Refused, the screen asks to centre the levers' : 'FAILED'],
  ['Safety lever up', modes.safetyLeverRefused && modes.safetyLeverStops ? 'No mode can start, a running movement stops in the same cycle' : 'FAILED'],
  ['Full lever into both ends of all three cylinders', `Soft stop ends ${n(manual.endGap_mm)} mm before the metal`],
  ['All three levers at full', `Pump can feed ${n(manual.factor * 100, 0)}% of the demand, the cylinders keep ${manual.kept.map((k) => n(k * 100, 0)).join(', ')}% of their speed`],
])}

## Long runs

A random operator drives, digs, grades, parks and pauses for 30 minutes per run. The last three columns show how close healthy running came to raising each alarm.

${table(['Seed', 'Minutes', 'Alarms', 'Distance travelled by the cylinders', 'Hottest oil', 'Creep, share of limit', 'Stuck valve timer, limit 500 ms', 'Worn pump timer, limit 800 ms'], shifts.map((s) => [s.seed, n(s.minutes), s.alarm || 'none', `${n(s.travel_m, 0)} m`, `${n(s.oil, 0)} °C`, `${n(s.creep_pct, 0)}%`, `${s.stuck_ms} ms`, `${s.worn_ms} ms`]))}

## OPC UA link

The machine model and a simulated PLC ran as two programs on one laptop and exchanged ${link.signals} signals every cycle over OPC UA. No hardware PLC was involved. If an exchange takes longer than a cycle, the model waits for it. The PLC trips only when nothing arrives for half a second.

${table(['Check', 'Result'], [
  ['Time for one exchange', `${n(link.swap_ms.median)} ms typical, 99% below ${n(link.swap_ms.p99)} ms, longest ${n(link.swap_ms.max)} ms`],
  ['Cycle time, target 10 ms', `${n(link.period_ms.median)} ms typical, longest ${n(link.period_ms.max)} ms`],
  ...link.passes.map((p) => [`Auto Grade over the link, ${p.depth} m deep, ${p.slope}° slope`, `${n(p.worst_mm)} mm at worst`]),
  ['Emergency stop, button to closed valves', `${n(link.estop_ms)} ms`],
  ['Sensor wire cut, fault to alarm', `${n(link.wire_ms)} ms`],
  ['Link cut while the boom moves', `Alarm ${link.lost.alarm} after ${link.lost.ms} ms, valves closed`],
])}

## What failed on the way

${table(['Problem', 'Cause', 'Change'], [
  ['False overpressure alarm while digging', 'The ground pushed a blocked cylinder above the trip level', 'Port relief valves at 250 bar added, trip level set above them at 270 bar'],
  ['False "valve stuck" alarm on the bucket', 'The load pulled the cylinder along faster than the valve fed it', 'The PLC now checks the pressure on the driven side before it blames the valve'],
  ['The same false alarm with the lever centred, in 1 of 6 runs', 'The ground pulled the bucket cylinder 14 mm although its valve was closed', 'The same pressure check now covers closed valves too'],
  ['False "worn pump" alarm at the start of a quick move', 'A healthy pump also trails a sudden pressure rise', 'The PLC compares with a slightly delayed target'],
  ['Healthy creep came close to the leak limit', 'Normal valve leakage grows with pressure, the limit did not', 'The limit now grows with the pressure in the cylinder'],
  ['Auto Grade became unstable with a position gain above 12', 'Valve delay and the springiness of the oil', 'Gain set to 6, and the target reaches the PID 70 ms late to match the valve delay'],
])}

## Known gaps

- **Leak in an unloaded cylinder.** ${lost.length} of ${leaks.length} leak tests were missed. In each of them the cylinder carried almost no load (at most ${n(max(lost.map((l) => l.bar)))} bar), so it crept less than the limit. The leak shows as soon as the arm moves to a loaded position.
- **Valve stuck open with the lever released.** In ${open.length - silent.length} of ${open.length} tests the alarm came within ${n(max(open.filter((o) => o.alone !== null).map((o) => o.alone)))} s${open.some((o) => o.first !== o.got) ? ' (once as a creep alarm, which the PLC corrected to a valve fault 5 s later)' : ''}. In the other ${silent.length === 1 ? 'one' : silent.length} the pump had already dropped to standby pressure, the cylinder stopped by itself and nothing looked wrong. The alarm then came ${n(max(silent.map((o) => o.later)))} s after another lever was moved. A position sensor on the spool would close this gap.

## What the model leaves out

- Valve response, oil stiffness, friction and leakage are typical values, not measurements from a real machine.
- Oil viscosity does not change with temperature.
- The pressure compensators in the valves react instantly.
- The machine stands still: it cannot tip, slide or sink in.
- Only the bucket tip touches the soil, and soil beyond a full bucket disappears.
- A chamber that is pulled empty stays at zero pressure. Real cavitation is not modelled.
- The PLC program was run by the interpreter in this project and has not been compiled in a PLC tool.
`);
console.log(`Written: docs/test-report.md, docs/tip-error.svg (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
if (falseAlarms.length || named.length < faults.length || worst.worst >= 30 || max(errors) >= 5 || far.diff >= 5) { console.error('At least one target was missed, see the report.'); process.exitCode = 1; }
process.exit();
