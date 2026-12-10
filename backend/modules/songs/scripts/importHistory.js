// Imports past song usage as published song lists, one per date, so
// statistics have history to work from.
//
//   node modules/songs/scripts/importHistory.js <file> [options]
//     --dry-run        match and report only; nothing is saved
//     --dates a,b      only these dates (YYYY-MM-DD) - for a pilot run
//     --name "..."     list name (default "Imported (2025 song sheet)")
//     --replace        re-import dates already imported (by this name)
//     --fix "Sheet title N=484;..."  hand corrections: a sheet line's title
//                      (and number, as written) = the right song number
//                      (or exact title),
//                      or =skip to leave it out, or several songs for a
//                      medley with a note on the first: =477+478+479:#476 Peace Medley
//     --move a=b,c=d   put a date's songs on another date (e.g. a Saturday
//                      typed for the Sunday after)
//
// <file> is text with one song use per line: "Title [song number] date",
// e.g. "Holy Holy Holy 47 2025-01-26" (the date last, YYYY-MM-DD; the
// song number optional). Songs go into each list in file order. Lists are
// saved straight to the database as published by "Admin" - no emails are
// sent. Each line is matched to a song by number and title; lines that
// can't be matched confidently are reported and left out.
import 'dotenv/config';
import { promises as fs } from 'fs';
import mongoose from 'mongoose';
import Song from '../models/Song.js';
import SongList from '../models/SongList.js';
import { titleKey } from '../utils/titles.js';

const VALUE_OPTIONS = new Set(['dates', 'name', 'move', 'fix']);
const options = {};
let file;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg.startsWith('--')) {
    const name = arg.slice(2);
    options[name] = VALUE_OPTIONS.has(name) ? argv[++i] : true;
  } else file = arg;
}
if (!file) {
  console.error('Usage: node modules/songs/scripts/importHistory.js <file> [--dry-run] [--dates a,b] [--name "..."] [--replace]');
  process.exit(1);
}
const DRY = Boolean(options['dry-run']);
const ONLY = options.dates ? new Set(options.dates.split(',').map((d) => d.trim())) : null;
const NAME = options.name || 'Imported (2025 song sheet)';
const BY = 'Admin';
const fixes = () => new Map((options.fix || '').split(';').filter((f) => f.includes('=')).map((f) => {
  const i = f.lastIndexOf('=');
  return [loose(f.slice(0, i)), f.slice(i + 1).trim()];
}));
const MOVE = new Map((options.move || '').split(',').filter(Boolean).map((pair) => pair.split('=').map((d) => d.trim())));

// Loose key: titleKey plus common spelling variants in hand-typed sheets.
const loose = (t) => titleKey(t.replace(/\bOh\b/gi, 'O').replace(/[‘’]/g, "'"));

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}
const similar = (a, b) => 1 - editDistance(a, b) / Math.max(a.length, b.length);
// Plain version over arrangements: "Holy, Holy, Holy" over "... (W/Opt Descant)".
const plainFirst = (a, b) => (a.title.includes('(') - b.title.includes('(')) || a.title.length - b.title.length;

function parseLine(line) {
  const m = line.trim().match(/^(.*?)\s+(\d{4}-\d{2}-\d{2})$/);
  if (!m) return null;
  let title = m[1].trim();
  let number = null;
  const n = title.match(/^(.*\S)\s+(\d{1,4})$/);
  if (n) { title = n[1]; number = Number(n[2]); }
  return { title, number, date: m[2] };
}

await mongoose.connect(process.env.MONGO_URI);
const songs = await Song.find().select('title alternateTitles songNumber').lean();
const keys = songs.map((s) => ({ song: s, keys: [s.title, ...(s.alternateTitles || [])].map(loose) }));

// -> { song, how, sure }
const FIX = fixes();
function match({ title, number }) {
  const fix = FIX.get(loose(`${title}${number ? ` ${number}` : ''}`));
  if (fix?.toLowerCase() === 'skip') return { song: null, how: 'left out by --fix', sure: true };
  if (fix) {
    const [nums, note = ''] = fix.split(/:(.*)/s);
    // Each part a song number, or a song's exact title.
    const parts = nums.split('+').map((n) => (/^\d+$/.test(n.trim())
      ? songs.filter((s) => s.songNumber === Number(n)).sort(plainFirst)[0]
      : keys.find((k) => k.keys.includes(loose(n)))?.song));
    if (parts.every(Boolean)) return { song: parts[0], also: parts.slice(1), note: note.trim(), how: `corrected to ${nums}`, sure: true };
  }
  const key = loose(title);
  const exact = keys.filter((k) => k.keys.includes(key)).map((k) => k.song).sort(plainFirst);
  const numbered = number ? songs.filter((s) => s.songNumber === number).sort(plainFirst) : [];
  if (number) {
    const both = exact.filter((s) => s.songNumber === number);
    if (both.length) return { song: both[0], how: 'number + title', sure: true };
    // Number right, title worded a little differently ("It is Well" for
    // "It Is Well With My Soul", "Surender").
    const close = numbered.find((s) => keys.find((k) => k.song === s).keys.some((k) => k.startsWith(key) || key.startsWith(k) || similar(k, key) >= 0.8));
    if (close) return { song: close, how: 'number + similar title', sure: true };
  }
  if (exact.length) {
    return { song: exact[0], how: number ? `title (number ${number} is ${numbered[0]?.title || 'no song'})` : 'title', sure: !number };
  }
  // Same words in another order: "Precious Lord, Take My Hand".
  const words = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const w = words(title);
  const reordered = songs.filter((s) => [s.title, ...(s.alternateTitles || [])].some((t) => words(t) === w)).sort(plainFirst);
  if (reordered.length) return { song: reordered[0], how: 'same words, other order', sure: !number };
  const prefix = keys.filter((k) => k.keys.some((x) => x.startsWith(key))).map((k) => k.song).sort(plainFirst);
  if (prefix.length && !number) return { song: prefix[0], how: `start of title${prefix.length > 1 ? ` (also ${prefix.slice(1, 3).map((s) => s.title).join(', ')})` : ''}`, sure: prefix.length === 1 };
  let best = null;
  for (const k of keys) for (const x of k.keys) {
    const sc = similar(x, key);
    if (!best || sc > best.sc) best = { song: k.song, sc };
  }
  if (best && best.sc >= 0.85) {
    return { song: best.song, how: `similar title (${Math.round(best.sc * 100)}%)${number ? `; number ${number} is ${numbered[0]?.title || 'no song'}` : ''}`, sure: best.sc >= 0.9 && !number };
  }
  // A song title that the sheet's title starts with: "Hide Me Away O Lord".
  const shorter = keys.filter((k) => k.keys.some((x) => x.length >= 8 && key.startsWith(x))).map((k) => k.song).sort((a, b) => b.title.length - a.title.length);
  if (shorter.length && !number) return { song: shorter[0], how: 'sheet title starts with this title', sure: false };
  if (numbered.length) return { song: numbered[0], how: `number only - title doesn't match`, sure: false };
  return { song: null, how: best ? `no match (closest: ${best.song.title})` : 'no match', sure: false };
}

const text = await fs.readFile(file, 'utf8');
const rows = [];
const unparsed = [];
for (const line of text.split(/\r?\n/)) {
  if (!line.trim()) continue;
  const row = parseLine(line);
  if (row && MOVE.has(row.date)) row.date = MOVE.get(row.date);
  if (row) rows.push(row); else unparsed.push(line.trim());
}

const byDate = new Map();
const report = { sure: [], check: [], missing: [], duplicates: [] };
for (const row of rows) {
  if (ONLY && !ONLY.has(row.date)) continue;
  const m = match(row);
  const label = `${row.title}${row.number ? ` ${row.number}` : ''}`;
  if (!m.song) { report.missing.push(`${row.date}  ${label}  -> ${m.how}`); continue; }
  const items = byDate.get(row.date) || [];
  const all = [m.song, ...(m.also || [])];
  const fresh = all.filter((song) => !items.some((i) => String(i.song._id) === String(song._id)));
  if (!fresh.length) {
    report.duplicates.push(`${row.date}  ${label} (listed twice that day; kept once)`);
    continue;
  }
  fresh.forEach((song, i) => items.push({ song, note: i === 0 && m.note ? m.note : '' }));
  byDate.set(row.date, items);
  const name = (song) => `${song.songNumber ? `${song.songNumber} ` : ''}${song.title}`;
  const desc = `${row.date}  ${label}  -> ${all.map(name).join(' + ')}${m.note ? ` (note: ${m.note})` : ''}  [${m.how}]`;
  (m.sure ? report.sure : report.check).push(desc);
}

const dates = [...byDate.keys()].sort();
console.log(`${rows.length} lines read, ${dates.length} dates${ONLY ? ' (filtered)' : ''}${DRY ? ' - DRY RUN, nothing saved' : ''}`);
for (const [a, b] of MOVE) console.log(`Moved ${a} to ${b}`);
if (unparsed.length) console.log(`\nLines not understood (${unparsed.length}):\n  ${unparsed.join('\n  ')}`);
console.log(`\nMatched confidently: ${report.sure.length}`);
if (options.verbose) console.log(`  ${report.sure.join('\n  ')}`);
console.log(`\nMatched - please check (${report.check.length}):\n  ${report.check.join('\n  ') || '-'}`);
console.log(`\nNot matched, left out (${report.missing.length}):\n  ${report.missing.join('\n  ') || '-'}`);
console.log(`\nDuplicates (${report.duplicates.length}):\n  ${report.duplicates.join('\n  ') || '-'}`);

if (!DRY) {
  let created = 0;
  let skipped = 0;
  for (const date of dates) {
    const existing = await SongList.findOne({ date, name: NAME });
    if (existing && !options.replace) { skipped++; continue; }
    if (existing) await existing.deleteOne();
    const items = byDate.get(date).map(({ song, note }) => ({ kind: 'song', song: song._id, note }));
    await SongList.create({
      date,
      name: NAME,
      items,
      createdByName: BY,
      updatedByName: BY,
      published: {
        at: new Date(),
        byName: BY,
        date,
        name: NAME,
        items: byDate.get(date).map(({ song, note }) => ({ kind: 'song', song: song._id, title: song.title, songNumber: song.songNumber ?? undefined, note })),
      },
    });
    created++;
  }
  console.log(`\nSaved ${created} published lists${skipped ? `; ${skipped} dates already imported, left alone (--replace to redo)` : ''}.`);
}
await mongoose.disconnect();
