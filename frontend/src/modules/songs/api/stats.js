async function get(url, fallback) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || fallback);
  }
  return res.json();
}

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();

export const getUsageSummary = () => get('/api/song-stats/summary', 'Failed to load song usage');
export const getSongUsage = (id) => get(`/api/song-stats/song/${id}`, 'Failed to load song usage');
export const getStats = (params) => get(`/api/song-stats?${qs(params)}`, 'Failed to load statistics');
export const getCcliReport = (from, to) => get(`/api/song-stats/ccli?${qs({ from, to })}`, 'Failed to load the CCLI report');
export const ccliCsvUrl = (from, to) => `/api/song-stats/ccli?${qs({ from, to, format: 'csv' })}`;

// "2026-11-29" -> "11/29/26"
export function shortDate(date) {
  if (!date) return '';
  const [y, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}/${y.slice(2)}`;
}

// Short hint for song searches. Nothing for songs never used (at first
// that's every song - no need to say it 1,500 times).
export function usageHint(u) {
  if (!u) return null;
  if (u.n3) return `Used ${u.n3}× in 3 months · last ${shortDate(u.last)}`;
  return `Last used ${shortDate(u.last)}`;
}
