// A simulated PLC: runs the Structured Text program every 10 ms and offers its variables over OPC UA.
// It is a separate process, so the link carries real network traffic. Reachable from this computer only.
import path from 'node:path';
import { OPCUAServer, OPCUACertificateManager, MessageSecurityMode, SecurityPolicy, Variant, DataType, StatusCodes } from 'node-opcua';
import { Plc } from '../sim/st.js';
import { loadPlcFromDisk } from '../sim/load.js';
import { symbols, until, nodeId } from './symbols.js';
import { PKI } from './link.js';

const port = Number(process.argv[2] || 4840), { files } = await loadPlcFromDisk(), plc = new Plc(files, { cycle: 10 });
const pki = new OPCUACertificateManager({ rootFolder: path.join(PKI, 'server'), automaticallyAcceptUnknownCertificate: true }); await pki.initialize();
const server = new OPCUAServer({ host: '127.0.0.1', hostname: 'localhost', port, allowAnonymous: true, securityModes: [MessageSecurityMode.None], securityPolicies: [SecurityPolicy.None], serverCertificateManager: pki, buildInfo: { productName: 'Virtual Excavator simulated PLC' } });
await server.initialize();
const space = server.engine.addressSpace, ns = space.registerNamespace('urn:virtual-excavator:plc'), root = ns.addFolder(space.rootFolder.objects, { browseName: 'plc' });
for (const s of symbols(files)) {
  const g = plc.G[s.gvl], dataType = DataType[s.type];
  ns.addVariable({ organizedBy: root, browseName: `${s.gvl}.${s.name}`, nodeId: nodeId(s), dataType: s.type, minimumSamplingInterval: 10,
    value: { get: () => new Variant({ dataType, value: g[s.name] }), set: (v) => { g[s.name] = v.value; return StatusCodes.Good; } } });
}
await server.start();
console.log(`Simulated PLC ready at opc.tcp://localhost:${port}`);
let stop = false; const end = async () => { if (stop) return; stop = true; await server.shutdown(100); process.exit(0); };
process.on('SIGINT', end); process.on('SIGTERM', end); process.on('disconnect', end);
for (let next = performance.now(); !stop;) { plc.cycle(); next = Math.max(next + 10, performance.now() - 20); await until(next); }
