// Song usage, worked out from published song lists (never stored counters,
// so republishing or deleting a list corrects everything). A list counts
// from its service date, once that date has come (today included); later
// published lists are "planned". A song used twice in one service counts
// once here - the CCLI report counts every use.
import SongList from '../models/SongList.js';

const TIME_ZONE = process.env.APP_TIMEZONE || 'America/New_York';

// Today as YYYY-MM-DD in the church's time zone (the server runs on UTC).
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// YYYY-MM-DD, `months` before `date` (clamped to the month's end: three
// months before May 31 is Feb 28, not "Feb 31" = Mar 3).
export function monthsBefore(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 - months + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay)));
  return t.toISOString().slice(0, 10);
}

// Every published service in [from, to] (inclusive): [{ _id, date, name, items }]
// using the published copy.
export async function publishedServices({ from = '0000-00-00', to = today() } = {}) {
  const lists = await SongList.find({ 'published.at': { $exists: true }, 'published.date': { $gte: from, $lte: to } })
    .select('published.date published.name published.items')
    .lean();
  return lists.map((l) => ({ _id: l._id, date: l.published.date, name: l.published.name, items: l.published.items }));
}

// songId -> { last, n3, n6, n12, total } for every song used up to today.
export async function usageSummary() {
  const now = today();
  const bounds = { n3: monthsBefore(now, 3), n6: monthsBefore(now, 6), n12: monthsBefore(now, 12) };
  const out = new Map();
  for (const service of await publishedServices({ to: now })) {
    const songs = new Set(service.items.filter((i) => i.kind === 'song' && i.song).map((i) => String(i.song)));
    for (const id of songs) {
      const u = out.get(id) || { last: null, n3: 0, n6: 0, n12: 0, total: 0 };
      u.total++;
      if (!u.last || service.date > u.last) u.last = service.date;
      for (const [k, from] of Object.entries(bounds)) if (service.date > from) u[k]++;
      out.set(id, u);
    }
  }
  return out;
}
