// One snapshot of everything the operator screen shows. The demo page builds it in the browser,
// the OPC UA bridge sends the same object to the page when a real PLC is connected.
import { BAR, LPM } from './machine.js';

const bar = (p) => p / BAR, lpm = (q) => q / LPM;
export function snapshot(m, io, hmi) {
  return {
    t: m.t, phi: [...m.phi], s: [...m.s], v: [...m.v], x: [...m.xs], hold: m.hold,
    pA: m.pA.map(bar), pB: m.pB.map(bar), qIn: m.qIn.map(lpm),
    P: bar(m.P), q: lpm(m.qPump), swash: m.swash, T: m.T,
    tip: { ...m.tip }, load: m.soil.load, soil: m.soil.h, fault: m.fault, cooling: m.cooling,
    io: { ...io }, hmi: { ...hmi },
  };
}
