// Runs the machine model against a PLC over OPC UA and shows it on the operator screen.
//   node bridge/bridge.js                                          starts the simulated PLC as well, nothing else needed
//   node bridge/bridge.js --endpoint opc.tcp://localhost:4841      uses an OPC UA server that is already running
import { parseArgs } from 'node:util';
import { serve } from '../tools/serve.js';
import { loadPlcFromDisk } from '../sim/load.js';
import { inject } from '../hmi/alarms.js';
import { newOperator } from '../sim/rig.js';

const { values: a } = parseArgs({ options: { endpoint: { type: 'string' }, port: { type: 'string', default: '8081' } } });
console.log('Loading the OPC UA library. The first start can take up to a minute ...');
const { Link, Bench, startPlc } = await import('./link.js');
const { files } = await loadPlcFromDisk(), link = new Link(files, a.endpoint || 'opc.tcp://localhost:4840');
const bench = new Bench(link, {}), pages = new Set(); let heard = 0;

const body = async (req) => { let s = ''; for await (const c of req) { s += c; if (s.length > 5000) throw new Error('too long'); } return JSON.parse(s); };
await serve(Number(a.port), async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/live') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); pages.add(res); res.on('close', () => pages.delete(res)); return true; }
  if (req.method !== 'POST') return false;
  if (req.headers['content-type'] !== 'application/json') { res.writeHead(415).end(); return true; }      // other web sites cannot send this type here
  const b = await body(req), m = bench.machine;
  if (url === '/op') { heard = performance.now(); for (const [k, v] of Object.entries(newOperator())) { const x = b[k], num = (n, d) => (Number.isFinite(n) ? n : d); if (Array.isArray(v)) bench.op[k] = v.map((d, i) => num(x?.[i], d)); else if (typeof x === typeof v) bench.op[k] = x; } }
  if (url === '/fault') { if (b.id === 'repair') m.repair(); else if (b.id === 'refill') m.soil.reset(); else if ([0, 1, 2].includes(b.axis) && ['stuck', 'seal', 'wire', 'jump', 'pump', 'cooler'].includes(b.id)) inject(m.fault, b.id, b.axis); }
  res.writeHead(204).end(); return true;
});
console.log(a.endpoint ? `Connecting to ${link.endpoint} ...` : 'Starting the simulated PLC ...');
try { if (!a.endpoint) await startPlc(4840); await link.connect(); } catch (e) { console.error(`No connection: ${e.message}`); process.exit(1); }
console.log(`Connected. Open http://localhost:${a.port}/?live`);
let n = 0; setInterval(() => { const s = [...bench.swapMs].sort((x, y) => x - y); if (s.length) console.log(`exchange ${s[s.length >> 1].toFixed(1)} ms, 99 % below ${s[Math.floor(s.length * 0.99)].toFixed(1)} ms, mode ${bench.hmi.iMode}, alarm ${bench.hmi.iAlarm}`); }, 10000);
try {
  await bench.run(() => {
    if (performance.now() - heard > 1500) { bench.op.joy = [0, 0, 0]; bench.op.poseRun = false; }           // page closed: levers go back to centre
    if (pages.size && n++ % 3 === 0) { const s = `data: ${JSON.stringify(bench.snapshot())}\n\n`; for (const p of pages) p.write(s); }
  });
} catch (e) { console.error(`Link lost: ${e.message}. The PLC now raises alarm 601 and closes the valves.`); process.exit(1); }
