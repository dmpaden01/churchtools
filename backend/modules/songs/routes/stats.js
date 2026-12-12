import express from 'express';
import mongoose from 'mongoose';
import Song from '../models/Song.js';
import SongList from '../models/SongList.js';
import { requireAnyPermission, requirePermission } from '../../../core/middleware/auth.js';
import { PUBLIC_DOMAIN } from '../fields.js';
import { today, monthsBefore, publishedServices, usageSummary } from '../utils/usage.js';

const router = express.Router();
// Song viewers get a song's own usage (song page, search hints); the
// statistics page and the CCLI report are for the working roles.
router.use(requireAnyPermission(['songs.view', 'songs.slides', 'songs.leader', 'songs.admin']));
const forWorkers = requireAnyPermission(['songs.slides', 'songs.leader', 'songs.admin']);

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// GET /api/song-stats/summary - { songId: { last, n3, n6, n12, total } }
// for hints in song searches ("Used 3× in 3 months · last 11/29").
router.get('/summary', async (req, res) => {
  res.json(Object.fromEntries(await usageSummary()));
});

// GET /api/song-stats/song/:id - one song's usage: counts and every
// service it was in (past), plus planned ones.
router.get('/song/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Song not found' });
  const now = today();
  const lists = await SongList.find({ 'published.at': { $exists: true }, 'published.items.song': req.params.id })
    .select('published.date published.name').sort({ 'published.date': -1 }).lean();
  const services = lists.map((l) => ({ _id: l._id, date: l.published.date, name: l.published.name }));
  const past = services.filter((s) => s.date <= now);
  const since = (m) => past.filter((s) => s.date > monthsBefore(now, m)).length;
  res.json({
    today: now,
    counts: { n3: since(3), n6: since(6), n12: since(12), total: past.length },
    last: past[0]?.date || null,
    services: past,
    planned: services.filter((s) => s.date > now).reverse(),
  });
});

// GET /api/song-stats?months=3|6|12 or ?from=&to=[&source=][&keyword=]
// Most used songs in the period, and songs used before but not in it.
router.get('/', forWorkers, async (req, res) => {
  const now = today();
  const to = isDate(req.query.to) ? req.query.to : now;
  const months = [3, 6, 12].includes(Number(req.query.months)) ? Number(req.query.months) : 3;
  const after = isDate(req.query.from) ? null : monthsBefore(to, months);
  const from = isDate(req.query.from) ? req.query.from : null;
  const inPeriod = (date) => date <= to && (from ? date >= from : date > after);

  const filter = {};
  if (req.query.source) filter.source = req.query.source;
  if (req.query.keyword) filter.keywords = req.query.keyword;
  const songs = await Song.find(filter).select('title songNumber source keywords').lean();

  const counts = new Map();
  const services = (await publishedServices({ to: now })).filter((s) => inPeriod(s.date));
  for (const s of services) {
    for (const id of new Set(s.items.filter((i) => i.kind === 'song' && i.song).map((i) => String(i.song)))) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  const usage = await usageSummary();
  const row = (s) => ({ _id: s._id, title: s.title, songNumber: s.songNumber, source: s.source, last: usage.get(String(s._id))?.last || null });
  // For the 6- and 12-month views (which end today), how much of each
  // song's count was recent: uses in the last 3 months, 3-6 months ago and
  // 6-12 months ago - drawn as shaded parts of its bar.
  const bands = (id) => {
    if (from || to !== now || months === 3) return undefined;
    const u = usage.get(id) || { n3: 0, n6: 0, n12: 0 };
    return months === 6 ? [u.n3, u.n6 - u.n3] : [u.n3, u.n6 - u.n3, u.n12 - u.n6];
  };
  const used = songs.filter((s) => counts.get(String(s._id)))
    .map((s) => ({ ...row(s), count: counts.get(String(s._id)), bands: bands(String(s._id)) }))
    .sort((a, b) => b.count - a.count || (b.last || '').localeCompare(a.last || '') || a.title.localeCompare(b.title));
  // Songs sung before but not in this period - "time to bring it back?".
  // Never-used songs are left out (most of the library).
  const notLately = songs.filter((s) => !counts.get(String(s._id)) && usage.get(String(s._id))?.last)
    .map(row)
    .sort((a, b) => a.last.localeCompare(b.last) || a.title.localeCompare(b.title));
  res.json({
    period: { from: from || after, to, inclusiveFrom: Boolean(from) },
    services: services.length,
    used,
    notLately,
    ...(await monthly({ services, songs, used })),
  });
});

// Month-by-month figures for the charts, over the period's services and
// the songs the filters allow:
//   months: [{ month: 'YYYY-MM', services, distinct, firstTime, bySource }]
//     distinct  - different songs sung that month
//     firstTime - of those, songs never sung before (in any earlier list)
//     bySource  - song uses by collection (each song once per service)
//   grid: the top 20 songs' uses per month (same order as months)
async function monthly({ services, songs, used }) {
  const allowed = new Map(songs.map((s) => [String(s._id), s]));
  const firstUse = new Map();
  for (const s of (await publishedServices({ to: today() })).sort((a, b) => a.date.localeCompare(b.date))) {
    for (const i of s.items) if (i.kind === 'song' && i.song && !firstUse.has(String(i.song))) firstUse.set(String(i.song), s.date);
  }
  const byMonth = new Map();
  for (const s of services) {
    const key = s.date.slice(0, 7);
    const m = byMonth.get(key) || { month: key, services: 0, songs: new Set(), firstTime: new Set(), bySource: {}, perSong: new Map() };
    m.services++;
    for (const id of new Set(s.items.filter((i) => i.kind === 'song' && i.song).map((i) => String(i.song)))) {
      const song = allowed.get(id);
      if (!song) continue;
      m.songs.add(id);
      if (firstUse.get(id) === s.date) m.firstTime.add(id);
      m.bySource[song.source] = (m.bySource[song.source] || 0) + 1;
      m.perSong.set(id, (m.perSong.get(id) || 0) + 1);
    }
    byMonth.set(key, m);
  }
  const keys = [...byMonth.keys()].sort();
  // Fill months with no services so the time axis has no holes.
  const months = [];
  if (keys.length) {
    let [y, mo] = keys[0].split('-').map(Number);
    const last = keys[keys.length - 1];
    for (;;) {
      const key = `${y}-${String(mo).padStart(2, '0')}`;
      const m = byMonth.get(key);
      months.push({ month: key, services: m?.services || 0, distinct: m?.songs.size || 0, firstTime: m?.firstTime.size || 0, bySource: m?.bySource || {}, perSong: m?.perSong });
      if (key === last) break;
      mo++;
      if (mo > 12) { mo = 1; y++; }
    }
  }
  const grid = used.slice(0, 20).map((s) => ({
    _id: s._id, title: s.title, songNumber: s.songNumber, count: s.count,
    months: months.map((m) => m.perSong?.get(String(s._id)) || 0),
  }));
  return { months: months.map(({ perSong, ...m }) => m), grid };
}

const csvCell = (v) => {
  const text = String(v ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// GET /api/song-stats/ccli?from=&to=[&format=csv] (song admins) - every use
// of a song in published services in the range, for CCLI reporting. Left
// out: only songs marked public domain AND verified as such. Songs with no
// CCLI number (or an unverified public-domain suggestion) come first.
router.get('/ccli', requirePermission('songs.admin'), async (req, res) => {
  if (!isDate(req.query.from) || !isDate(req.query.to)) return res.status(400).json({ error: 'Choose a start and end date.' });
  const { from, to } = req.query;
  const services = (await publishedServices({ from, to: to < today() ? to : today() })).sort((a, b) => a.date.localeCompare(b.date));
  const uses = new Map(); // songId -> [dates], each use counted (twice in one service = 2)
  for (const s of services) {
    for (const item of s.items) {
      if (item.kind !== 'song' || !item.song) continue;
      const id = String(item.song);
      uses.set(id, [...(uses.get(id) || []), s.date]);
    }
  }
  const songs = await Song.find({ _id: { $in: [...uses.keys()] } })
    .select('title songNumber authors copyright ccliNumber verified').lean();
  const rows = [];
  let excluded = 0;
  for (const s of songs) {
    const pd = s.ccliNumber === PUBLIC_DOMAIN;
    const pdVerified = pd && Boolean(s.verified?.ccliNumber);
    if (pdVerified) { excluded++; continue; }
    let attention = null;
    if (pd) attention = 'Public domain - not verified yet';
    else if (!s.ccliNumber) attention = 'No CCLI number yet';
    else if (!s.verified?.ccliNumber) attention = 'CCLI number not verified yet';
    const dates = uses.get(String(s._id));
    rows.push({
      _id: s._id,
      ccliNumber: pd ? '' : s.ccliNumber,
      title: s.title,
      songNumber: s.songNumber,
      authors: s.authors,
      copyright: s.copyright,
      uses: dates.length,
      dates: [...new Set(dates)],
      attention,
    });
  }
  const priority = (r) => (r.attention === 'No CCLI number yet' ? 0 : r.attention ? 1 : 2);
  rows.sort((a, b) => priority(a) - priority(b) || a.title.localeCompare(b.title));

  if (req.query.format === 'csv') {
    const header = ['CCLI Song #', 'Title', 'Song number', 'Authors', 'Copyright', 'Times used', 'Dates', 'Needs attention'];
    const lines = [header, ...rows.map((r) => [r.ccliNumber, r.title, r.songNumber ?? '', r.authors, r.copyright, r.uses, r.dates.join(' '), r.attention || ''])]
      .map((cols) => cols.map(csvCell).join(','));
    res.attachment(`CCLI report ${from} to ${to}.csv`);
    res.type('text/csv; charset=utf-8');
    return res.send(`﻿${lines.join('\r\n')}\r\n`); // BOM so Excel reads UTF-8
  }
  res.json({ from, to, services: services.length, excludedPublicDomain: excluded, rows });
});

export default router;
