// What each alarm code means, in words a technician can use. The service guide is generated from the same texts.
export const AXIS = ['Boom', 'Arm', 'Bucket'];
const SAFE = 'All valves closed, load-holding valves closed, pump at 14 bar standby.';

const TEXT = {
  1: {
    title: '{Axis} valve does not follow its command',
    seen: 'For half a second the {axis} cylinder did not move the way its valve was told to.',
    cause: 'The spool is stuck (dirt or a broken spring), or the valve gets no pilot oil or no signal.',
    check: 'Work the {axis} spool with its hand lever. If the cylinder moves, the spool is free: check pilot oil, plug and CAN line. If it does not, lower the arm, release the pressure, then clean or replace the spool.',
  },
  2: {
    title: '{Axis} cylinder creeps with its valve closed',
    seen: 'All valves were closed, yet the {axis} cylinder crept further than a healthy valve would let it.',
    cause: 'Worn piston or rod seal. If the creep stops once the load-holding valves shut, the oil went through the valve and the PLC changes this alarm to a valve fault.',
    check: 'Lower the bucket to the ground first, because closed valves cannot hold a leaking cylinder. Then look for oil on the rod. If the rod is dry, run the cylinder to its end stop, open the return hose and see whether oil keeps coming.',
    safe: 'All valves closed and pump at standby, but the cylinder still sinks slowly. Keep clear and lower it to the ground.',
  },
  3: {
    title: '{Axis} position sensor cannot be trusted',
    seen: 'The signal left the 4 to 20 mA range, or jumped faster than any cylinder can move.',
    cause: 'Broken wire, loose plug or a failed sensor.',
    check: 'Open the Signals page and move the plug at the {axis} cylinder. If the mA value flickers, the plug or cable is bad. If it stays at 0 mA, check for 24 V at the plug, then replace the sensor.',
  },
};
const ONE = {
  304: {
    title: 'A pressure or temperature sensor failed',
    seen: 'One of the pressure or temperature signals left the 4 to 20 mA range.',
    cause: 'Broken wire, loose plug or a failed sensor.',
    check: 'Open the Signals page, find the signal below 3.6 mA, and check its plug and 24 V supply.',
  },
  401: {
    title: 'Pump cannot hold its pressure',
    seen: 'The flow asked for was within the pump rating, but the pressure stayed more than 8 bar below its target for 0.8 s.',
    cause: 'Worn pump with too much internal leakage. Low engine speed or a blocked suction line looks the same.',
    check: 'Check engine speed and oil level first. Then measure the flow in the pump case drain line and compare it with the value from commissioning.',
  },
  402: {
    title: 'Cylinder pressure above 270 bar',
    seen: 'A cylinder pressure stayed above 270 bar for 0.1 s, although the port relief valves open at 250 bar.',
    cause: 'A port relief valve is stuck shut or set too high.',
    check: 'Connect a test gauge to that section and check the setting of its relief valve.',
  },
  500: {
    title: 'Oil is hot, speed reduced to 60 %',
    seen: 'Oil temperature is above 70 °C.',
    cause: 'Cooler blocked, cooler fan stopped, or long heavy work on a hot day.',
    check: 'Let the machine run without load and look at the cooler.',
    safe: 'Work can continue at 60 % speed. At 80 °C the PLC stops the machine.',
  },
  501: {
    title: 'Oil temperature above 80 °C',
    seen: 'The temperature passed the 70 °C warning and kept climbing to the 80 °C limit of the valve block.',
    cause: 'Cooler blocked or its fan stopped. A relief valve that never closes also heats the oil.',
    check: 'Clean the cooler fins and see whether the fan turns. Do not restart before the oil is below 70 °C.',
  },
  601: {
    title: 'Signals from the machine stopped',
    seen: 'The life counter from the machine side did not change for half a second.',
    cause: 'The network link between the PLC and the machine is down.',
    check: 'Check the network cable and the OPC UA connection. The life counter on the Signals page must keep counting.',
  },
};

export function alarmText(code) {
  if (!code) return null;
  if (ONE[code]) return { code, safe: SAFE, ...ONE[code] };
  const t = TEXT[Math.floor(code / 100)], name = AXIS[code % 100 - 1];
  if (!t || !name) return { code, title: `Alarm ${code}`, seen: '', cause: '', check: '', safe: SAFE };
  const fill = (s) => s.replaceAll('{Axis}', name).replaceAll('{axis}', name.toLowerCase());
  return { code, safe: SAFE, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, fill(v)])) };
}
export const ALL_CODES = [101, 102, 103, 201, 202, 203, 301, 302, 303, 304, 401, 402, 500, 501, 601];

export const MODES = ['Off', 'Ready', 'Manual', 'Auto Grade', 'Fault', 'E-stop'];
export const GRADE = ['Idle', 'Planning', 'Lifting', 'Reaching', 'Lowering', 'Grading', 'Done', 'Out of reach'];

// Faults a visitor can cause. "then" says what to do next to see the effect.
export const FAULTS = [
  { id: 'stuck', name: 'Stick the valve', axis: true, then: (a) => `The ${a} valve is now stuck. Move the ${a} lever.` },
  { id: 'seal', name: 'Wear out the cylinder seal', axis: true, then: (a) => `The ${a} cylinder now leaks. Let go of the levers and watch it creep.` },
  { id: 'wire', name: 'Cut the sensor wire', axis: true, then: (a) => `The ${a} position sensor wire is cut.` },
  { id: 'jump', name: 'Make the sensor jump', axis: true, then: (a) => `The ${a} position signal just jumped by 60 mm.` },
  { id: 'pump', name: 'Wear out the pump', axis: false, then: () => 'The pump now loses a third of its flow. Raise the boom at full lever.' },
  { id: 'cooler', name: 'Block the oil cooler', axis: false, then: () => 'The oil now heats up, 20 times faster than in real life so you do not have to wait.' },
];
export function inject(fault, id, axis) {
  if (id === 'stuck' || id === 'seal') fault[id][axis] = true;
  else if (id === 'wire' || id === 'jump') fault.sensor[axis] = id === 'wire' ? 1 : 2;
  else fault[id] = true;
}
