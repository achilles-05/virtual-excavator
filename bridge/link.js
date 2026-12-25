// OPC UA client side: runs the machine model in real time and swaps signals with the PLC every 10 ms.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OPCUAClient, OPCUACertificateManager, AttributeIds, DataType, StatusCodes } from 'node-opcua';
import { Machine } from '../sim/machine.js';
import { newOperator, writeInputs, writeCommands, readOutputs } from '../sim/rig.js';
import { snapshot } from '../sim/view.js';
import { symbols, until, nodeId } from './symbols.js';

export const PKI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pki');

// Starts the simulated PLC in a second process and waits until it answers.
export async function startPlc(port) {
  const p = spawn(process.execPath, [path.join(path.dirname(PKI), 'simulated-plc.js'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, bad) => { p.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }); p.once('exit', () => bad(new Error(`the simulated PLC did not start, is port ${port} in use?`))); });
  process.once('exit', () => p.kill()); return p;
}

export class Link {
  constructor(files, endpoint) {
    this.endpoint = endpoint; const all = symbols(files);
    this.out = all.filter((s) => s.toPlc).map((s) => ({ ...s, node: { nodeId: nodeId(s), attributeId: AttributeIds.Value, value: { value: { dataType: DataType[s.type], value: 0 } } } }));
    this.in = all.filter((s) => !s.toPlc); this.reads = this.in.map((s) => ({ nodeId: nodeId(s), attributeId: AttributeIds.Value }));
  }
  async connect() {
    const pki = new OPCUACertificateManager({ rootFolder: path.join(PKI, 'client'), automaticallyAcceptUnknownCertificate: true }); await pki.initialize();
    // Not signed or encrypted: both ends run on this computer.
    this.client = OPCUAClient.create({ applicationName: 'VirtualExcavator', clientCertificateManager: pki, endpointMustExist: false, keepSessionAlive: true, connectionStrategy: { initialDelay: 300, maxDelay: 2000, maxRetry: 3 } });
    await this.client.connect(this.endpoint);
    this.session = await this.client.createSession();
    const r = await this.session.read(this.reads), bad = this.in.filter((_, i) => r[i].statusCode.isNot(StatusCodes.Good));
    if (bad.length) throw new Error(`${bad.length} of ${this.in.length} PLC variables not found, first one ${nodeId(bad[0])}`);
  }
  async swap(io, hmi) {
    const from = { GVL_IO: io, GVL_HMI: hmi };
    for (const s of this.out) s.node.value.value.value = from[s.gvl][s.name];
    const w = await this.session.write(this.out.map((s) => s.node)), bad = w.findIndex((c) => c.isNot(StatusCodes.Good));
    if (bad >= 0) throw new Error(`the PLC refused ${this.out[bad].gvl}.${this.out[bad].name}: ${w[bad].name}`);
    const r = await this.session.read(this.reads); this.in.forEach((s, i) => { from[s.gvl][s.name] = r[i].value.value; });
  }
  async close() { try { await this.session?.close(); } finally { await this.client?.disconnect(); } }
}

export class Bench {
  constructor(link, opts) {
    this.link = link; this.machine = new Machine(opts); this.op = newOperator(); this.io = {}; this.hmi = {};
    this.u = { y: [0, 0, 0], pumpBar: 14, pilot: false }; this.life = 0; this.swapMs = []; this.periodMs = []; this.view = null;
  }
  async run(each) {
    let next = performance.now(), last = next - 10;
    for (;;) {
      const t = performance.now(), period = t - last; last = t;
      writeInputs(this.io, this.machine.sensors(), this.op, ++this.life); writeCommands(this.hmi, this.op);
      await this.link.swap(this.io, this.hmi);
      const took = performance.now() - t; if (this.swapMs.push(took) > 6000) this.swapMs.shift(); if (this.periodMs.push(period) > 6000) this.periodMs.shift();
      readOutputs(this.io, this.u);
      this.machine.step(this.u, Math.min(period, 20) / 1000);     // after a network hiccup the machine waits, so the PLC never sees a jump
      if (each && each(this) === false) return;
      next = Math.max(next + 10, performance.now() - 20); await until(next);
    }
  }
  snapshot() { const s = snapshot(this.machine, this.io, this.hmi); return { ...s, soil: Array.from(s.soil, (h) => Math.round(h * 1000) / 1000) }; }
}
