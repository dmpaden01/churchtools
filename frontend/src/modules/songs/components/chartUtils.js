// Clean axis ticks: 0, step, 2·step… with step 1, 2, 5, 10…
export function ticks(max, target = 4) {
  const raw = Math.max(1, max) / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  const out = [];
  for (let t = 0; t <= max; t += step) out.push(t);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-03" -> "Mar" (or "Mar 2026" when long)
export function monthLabel(key, long = false) {
  const [y, m] = key.split('-');
  return long ? `${MONTHS[Number(m) - 1]} ${y}` : MONTHS[Number(m) - 1];
}

// The last n month keys up to and including `todayKey` ("YYYY-MM").
export function lastMonths(todayKey, n) {
  let [y, m] = todayKey.split('-').map(Number);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m--;
    if (m < 1) { m = 12; y--; }
  }
  return out;
}

// Axis label for column i of a month axis: the month, with the year on
// January and on the first column ("Jan '26"); blank between labelled
// columns when the axis is crowded.
export function axisLabel(keys, i) {
  const every = keys.length > 18 ? 3 : keys.length > 9 ? 2 : 1;
  const key = keys[i];
  const jan = key.endsWith('-01');
  if (i % every !== 0 && i !== keys.length - 1 && !jan) return '';
  // A January next to a labelled column would crowd it.
  if (jan && i % every !== 0 && (i % every === 1 || i % every === every - 1) && every > 1) return '';
  return i === 0 || jan ? `${monthLabel(key)} '${key.slice(2, 4)}` : monthLabel(key);
}
