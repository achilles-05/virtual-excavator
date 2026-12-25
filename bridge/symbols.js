// The signals that cross the link. They are read from the PLC source, so both sides always agree on names and types.
import { Plc } from '../sim/st.js';
import { Machine } from '../sim/machine.js';
import { newOperator, writeInputs, writeCommands } from '../sim/rig.js';

const UA = { BOOL: 'Boolean', INT: 'Int16', UINT: 'UInt16', REAL: 'Float' };
export const nodeId = (s) => `ns=2;s=${s.gvl}.${s.name}`;       // the one place to change for a PLC that names its nodes differently

export function symbols(files) {
  const plc = new Plc(files, { cycle: 10 }), sent = { GVL_IO: {}, GVL_HMI: {} };
  writeInputs(sent.GVL_IO, new Machine().sensors(), newOperator(), 0); writeCommands(sent.GVL_HMI, newOperator());
  return Object.keys(sent).flatMap((gvl) => plc.gvls[gvl.toLowerCase()].vars.map((v) => ({ gvl, name: v.name, type: UA[v.T], toPlc: v.name in sent[gvl] })));
}
// Yields to other work until the given time. Timers on Windows only have a 15 ms grid, too coarse for a 10 ms cycle.
export async function until(ms) { while (performance.now() < ms) await new Promise(setImmediate); }
