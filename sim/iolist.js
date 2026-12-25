// Reads the signal list out of GVL_IO.st. The comments there are the only place where signals are described.
export function parseIo(text) {
  const list = []; let dir = 'Input';
  for (const l of text.split('\n')) {
    if (l.includes('(* Outputs *)')) dir = 'Output';
    const m = /^\s*(\w+)\s*:\s*(\w+)\s*;\s*\(\*\s*(\w+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\*\)/.exec(l);
    if (m) list.push({ dir, name: m[1], type: m[2], card: m[3], what: m[4], range: m[5] });
  }
  return list;
}
export const CARDS = { DI: 'Digital input', DO: 'Digital output', AI: 'Analogue input', PWM: 'Current output', CAN: 'CAN bus', LINK: 'Life counter' };
