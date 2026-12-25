// Oil colour by pressure. Hydraulic drawings use red for pressure and blue for return,
// so low pressure is pale and high pressure is deep red. Return lines have their own blue.
const STOPS = [[0, [226, 222, 220]], [40, [240, 196, 184]], [110, [228, 118, 100]], [180, [200, 48, 44]], [250, [138, 14, 24]]];
export const RETURN = '#4f86b8', PILOT = '#d98a00';
const cache = [];
export function oilColour(bar) {
  const k = Math.max(0, Math.min(250, Math.round(bar / 2) * 2)); if (cache[k]) return cache[k];
  let i = 1; while (k > STOPS[i][0]) i++;
  const [p0, a] = STOPS[i - 1], [p1, b] = STOPS[i], f = (k - p0) / (p1 - p0);
  return (cache[k] = `rgb(${a.map((c, j) => Math.round(c + (b[j] - c) * f)).join(',')})`);
}
// Boom, arm and bucket keep these colours in every chart and label.
export const SERIES = ['#257de0', '#f47230', '#00b894'];
