// Runs the checks in parallel worker threads. check('estop') gives a promise with the numbers.
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

if (!isMainThread && workerData?.name) {
  const all = await import('./checks.js');
  parentPort.postMessage(all[workerData.name](...workerData.args));
}

const slots = Math.max(2, Math.floor(os.availableParallelism() / 2)), queue = [];
let busy = 0;
function next() {
  if (busy >= slots || !queue.length) return;
  const { name, args, ok, bad } = queue.shift(); busy++;
  const w = new Worker(new URL(import.meta.url), { workerData: { name, args } });
  w.once('message', ok); w.once('error', bad); w.once('exit', () => { busy--; next(); });
}
export function check(name, ...args) {
  const p = new Promise((ok, bad) => { queue.push({ name, args, ok, bad }); next(); });
  p.catch(() => {});                   // reported where it is awaited
  return p;
}
export const parts = (name, n, ...args) => Promise.all(Array.from({ length: n }, (_, k) => check(name, ...args, k, n))).then((r) => r.flat());
