// Bulk-imports songs from the church's song folders (see the README).
//
//   node modules/songs/scripts/importSongs.js <songs folder> [options]
//     --sample N      N songs spread across the four slide folders (seeded,
//                     so the same N picks the same songs) - for a pilot run
//     --pick "a|b"    only files whose name contains one of these
//     --limit N       stop after N songs
//     --concurrency N conversions at once (default 4)
//     --force         re-import songs already imported from the same file
//     --fill-scores   only attach full scores to imported songs missing one
//
// <songs folder> holds "Songs on PowerPoint" and "Sheet Music". Each slide
// file becomes a song; its full score is found by title in Sheet Music (PDF)
// or Full Songs Powerpoint (converted to PDF). Only songs from the Songs of
// Faith & Praise folder get a song number - checked against SFP index.xls.
// Everything imported starts unverified. A report is printed and saved to
// SONGS_DIR/import-reports/.
import 'dotenv/config';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Song from '../models/Song.js';
import { analyzeSlides } from '../utils/buildSong.js';
import { convertToPdf, convertToCsv } from '../utils/converter.js';
import { saveSlides, saveScore, deleteAllSongFiles } from '../utils/songFiles.js';
import { titleFromFilename, titleKey } from '../utils/titles.js';
import { buildScoreList, findScore } from '../utils/scoreMatch.js';

const VALUE_OPTIONS = new Set(['sample', 'pick', 'limit', 'concurrency']);
const options = {};
let root;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg.startsWith('--')) {
    const name = arg.slice(2);
    options[name] = VALUE_OPTIONS.has(name) ? argv[++i] : true;
  } else root = arg;
}
if (!root) {
  console.error('Usage: node modules/songs/scripts/importSongs.js <songs folder> [--sample N] [--pick "a|b"] [--limit N] [--concurrency N] [--force]');
  process.exit(1);
}
const SAMPLE = Number(options.sample) || 0;
const PICK = options.pick?.toLowerCase().split('|').filter(Boolean);
const LIMIT = Number(options.limit) || Infinity;
const CONCURRENCY = Number(options.concurrency) || 4;
const FORCE = Boolean(options.force);

const SLIDES = path.join(root, 'Songs on PowerPoint');
const SHEETS = path.join(root, 'Sheet Music');
const SLIDE_EXT = /\.(pptx?|ppsx?)$/i;

async function listFiles(dir, { recursive = false, match = SLIDE_EXT } = {}) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && recursive) out.push(...await listFiles(full, { recursive, match }));
    else if (entry.isFile() && match.test(entry.name)) out.push(full);
  }
  return out.sort();
}

// Slide files, by collection.
async function slideFiles() {
  return {
    sfp: await listFiles(path.join(SLIDES, 'Songs of Faith & Praise'), { recursive: true }),
    traditional: await listFiles(path.join(SLIDES, 'Traditional Hymns')),
    contemporary: await listFiles(path.join(SLIDES, 'Contemporary Hymns & Alternate Versions')),
    other: await listFiles(path.join(SLIDES, 'Other Contemporary Hymns', 'Slides')),
  };
}

// Full scores by collection: { sfp: buildScoreList(...), ... }
async function scoreIndex() {
  const pdf = /\.pdf$/i;
  const book = path.join(SHEETS, 'SFP and eSFP - Song Book Format');
  const full = path.join(SLIDES, 'Full Songs Powerpoint');
  return {
    sfp: buildScoreList([
      ...await listFiles(path.join(book, 'SFP'), { recursive: true, match: pdf }),
      ...await listFiles(path.join(full, 'Full Song SFP'), { recursive: true }),
    ]),
    traditional: buildScoreList([
      ...await listFiles(path.join(book, 'SFP Ext Traditional'), { recursive: true, match: pdf }),
      ...await listFiles(path.join(full, 'SFP Ext Trad new-Full'), { recursive: true }),
    ]),
    contemporary: buildScoreList([
      ...await listFiles(path.join(book, 'SFP Ext Contemporary'), { recursive: true, match: pdf }),
      ...await listFiles(path.join(full, 'SFP Extended Cont Full'), { recursive: true }),
    ]),
    other: buildScoreList([
      ...await listFiles(path.join(SHEETS, 'Other'), { recursive: true, match: pdf }),
      ...await listFiles(path.join(SLIDES, 'Other Contemporary Hymns', 'Sheet Music Format'), { match: pdf }),
    ]),
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// SFP index.xls -> [{ title, number }]
async function songbookIndex() {
  const file = path.join(SLIDES, 'Songs of Faith & Praise', 'SFP index.xls');
  try {
    const csv = await convertToCsv(await fs.readFile(file), 'SFP index.xls');
    return parseCsv(csv).slice(1)
      .map(([title, number]) => ({ title: (title || '').trim(), number: Math.round(Number(number)) }))
      .filter((e) => e.title && e.number > 0);
  } catch (err) {
    console.warn(`Couldn't read the SFP index (${err.message}) - song numbers will come from the slides only.`);
    return [];
  }
}

// Windows shortcuts in the SFP folder name alternate titles: the shortcut's
// own name is the alternate title, its target is the song's slide file.
async function alternateTitles() {
  const map = new Map(); // slide file name (lowercase) -> [alternate titles]
  for (const file of await listFiles(path.join(SLIDES, 'Songs of Faith & Praise'), { recursive: true, match: /\.lnk$/i })) {
    const bytes = await fs.readFile(file);
    const text = `${bytes.toString('latin1')}\n${bytes.toString('utf16le')}`;
    const targets = text.match(/[^\\/\0:*?"<>|\r\n]+\.pptx?/gi) || [];
    const target = targets.map((t) => t.trim()).find((t) => t.length > 5);
    if (!target) continue;
    const alt = titleFromFilename(path.basename(file));
    const key = target.toLowerCase();
    map.set(key, [...(map.get(key) || []), alt]);
  }
  return map;
}

async function readScore(scoreFile) {
  const buffer = await fs.readFile(scoreFile);
  const isPdf = /\.pdf$/i.test(scoreFile);
  return {
    buffer: isPdf ? buffer : await convertToPdf(buffer, path.basename(scoreFile)),
    originalName: path.basename(scoreFile).replace(/\.pptx?$/i, '.pdf'),
    contentType: 'application/pdf',
  };
}

// --fill-scores: attach a full score to imported songs that have none,
// leaving everything else (fields, verification) as it is.
async function fillScores(scores) {
  const songs = await Song.find({ 'files.score': { $exists: false }, 'importInfo.sourcePath': { $exists: true } });
  console.log(`${songs.length} imported song(s) without a full score.\n`);
  const attached = [];
  const unsure = [];
  const none = [];
  for (const song of songs) {
    const fileTitle = titleFromFilename(path.basename(song.importInfo.sourcePath));
    const list = song.source === 'contemporary' ? [...scores.contemporary, ...scores.other] : scores[song.source] || [];
    const { file, candidates } = findScore(fileTitle, list, [song.title]);
    if (!file) {
      (candidates ? unsure : none).push(`  ${song.title} (${song.importInfo.sourcePath})${candidates ? `\n    could be: ${candidates.map((c) => path.basename(c)).join(' | ')}` : ''}`);
      continue;
    }
    try {
      song.files.score = await saveScore(song._id, await readScore(file));
      song.importInfo.scorePath = path.relative(root, file);
      song.importInfo.warnings = (song.importInfo.warnings || []).filter((w) => !/full score/.test(w));
      if (!song.importInfo.warnings.length) song.importInfo.warnings = undefined;
      await song.save();
      attached.push(`  ${song.title}  <-  ${path.basename(file)}`);
      console.log(`attached: ${song.title}  <-  ${path.basename(file)}`);
    } catch (err) {
      unsure.push(`  ${song.title}: failed to attach ${path.basename(file)} (${err.message})`);
    }
  }
  return [
    `Full score pass ${new Date().toISOString()} - ${attached.length} attached, ${unsure.length} unsure, ${none.length} with nothing similar`,
    '', 'Attached:', ...attached,
    '', 'Several possible scores (attach by hand from the song\'s edit page):', ...unsure,
    '', 'No similar score found:', ...none,
  ].join('\n');
}

function matchSongbook(fileTitle, slideNumber, index) {
  const key = titleKey(fileTitle);
  const exact = index.filter((e) => titleKey(e.title) === key);
  const loose = exact.length ? exact : index.filter((e) => {
    const k = titleKey(e.title);
    return k.length > 4 && key.length > 4 && (k.startsWith(key) || key.startsWith(k));
  });
  if (slideNumber) {
    const same = loose.find((e) => e.number === slideNumber);
    if (same) return { entry: same };
  }
  if (loose.length === 1) return { entry: loose[0], mismatch: slideNumber && slideNumber !== loose[0].number };
  if (!loose.length && slideNumber) {
    const byNumber = index.filter((e) => e.number === slideNumber);
    if (byNumber.length === 1) return { entry: byNumber[0], titleDiffers: true };
  }
  return { entry: null, ambiguous: loose.length > 1 };
}

// Seeded shuffle so a given --sample N always picks the same songs.
function seededShuffle(list, seed) {
  return [...list]
    .map((item) => ({ item, sort: crypto.createHash('sha1').update(`${seed}:${item}`).digest('hex') }))
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map(({ item }) => item);
}

function choose(bySource) {
  let all = Object.entries(bySource).flatMap(([source, files]) => files.map((file) => ({ source, file })));
  if (PICK) all = all.filter(({ file }) => PICK.some((p) => path.basename(file).toLowerCase().includes(p)));
  if (SAMPLE) {
    const queues = Object.keys(bySource).map((source) => seededShuffle(all.filter((x) => x.source === source).map((x) => x.file), source));
    const picked = [];
    for (let round = 0; picked.length < SAMPLE && queues.some((q) => q.length); round++) {
      queues.forEach((queue, i) => {
        if (picked.length < SAMPLE && queue.length) picked.push({ source: Object.keys(bySource)[i], file: queue.shift() });
      });
    }
    all = picked;
  }
  return all.slice(0, LIMIT);
}

async function importOne({ source, file }, ctx) {
  const rel = path.relative(root, file);
  const warnings = [];
  const flags = [];
  const buffer = await fs.readFile(file);
  const analyzed = await analyzeSlides(buffer, path.basename(file));
  // "Other Contemporary Hymns" (mostly Acappella arrangements) are filed as
  // Contemporary; their full scores still live in their own folders.
  const song = new Song({ ...analyzed.fields, source: source === 'other' ? 'contemporary' : source });
  song.createdByName = 'Import';

  if (source === 'sfp') {
    const { entry, mismatch, titleDiffers, ambiguous } = matchSongbook(analyzed.fields.title, analyzed.numberOnSlides, ctx.index);
    if (entry) {
      song.songNumber = entry.number;
      if (!titleDiffers) song.title = entry.title.replace(/\s+/g, ' ');
      if (mismatch) {
        const note = `Song number on the slides (${analyzed.numberOnSlides}) doesn't match the SFP index (${entry.number}); using ${entry.number}.`;
        warnings.push(note);
        flags.push({ field: 'songNumber', note, byName: 'Import' });
      }
      if (titleDiffers) warnings.push(`Title doesn't match the SFP index entry for #${entry.number} ("${entry.title}").`);
    } else {
      song.songNumber = analyzed.numberOnSlides;
      warnings.push(ambiguous
        ? 'Several SFP index entries look like this title - song number taken from the slides.'
        : `Not found in the SFP index - song number ${analyzed.numberOnSlides ? `${analyzed.numberOnSlides} taken from the slides` : 'not found'}.`);
    }
  } else {
    // Numbers on these slides may not match the church's book.
    song.verified.set('songNumber', { by: null, byName: 'Not in song book', at: new Date() });
  }

  song.alternateTitles = ctx.alternates.get(path.basename(file).toLowerCase()) || [];
  if (!analyzed.fields.lyrics) warnings.push('No lyrics were read from the slides.');

  const { file: scoreFile, candidates } = findScore(titleFromFilename(path.basename(file)), ctx.scores[source] || [], [song.title]);
  try {
    song.files = await saveSlides(song._id, {
      buffer, originalName: path.basename(file), contentType: 'application/vnd.ms-powerpoint',
    }, analyzed.images);
    if (scoreFile) {
      song.files.score = await saveScore(song._id, await readScore(scoreFile));
    } else {
      warnings.push(candidates
        ? `No full score attached - several could be it: ${candidates.map((c) => path.basename(c)).join(' | ')}`
        : 'No full score found.');
    }
    song.flags = flags;
    song.importInfo = {
      sourcePath: rel,
      scorePath: scoreFile ? path.relative(root, scoreFile) : undefined,
      importedAt: new Date(),
      warnings: warnings.length ? warnings : undefined,
    };
    await song.save();
  } catch (err) {
    await deleteAllSongFiles(song._id).catch(() => {});
    throw err;
  }
  return { song, warnings, rel };
}

async function saveReport(report, kind) {
  const dir = path.join(process.env.SONGS_DIR || 'data/songs', 'import-reports');
  await fs.mkdir(dir, { recursive: true });
  const reportFile = path.join(dir, `${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
  await fs.writeFile(reportFile, report);
  console.log(`\nReport saved to ${reportFile}`);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const started = Date.now();
  if (options['fill-scores']) {
    const report = await fillScores(await scoreIndex());
    console.log(`\n${report}`);
    await saveReport(report, 'scores');
    await mongoose.disconnect();
    return;
  }
  const [bySource, scores, index, alternates] = await Promise.all([slideFiles(), scoreIndex(), songbookIndex(), alternateTitles()]);
  const counts = Object.fromEntries(Object.entries(bySource).map(([k, v]) => [k, v.length]));
  console.log(`Found slide files: ${JSON.stringify(counts)}; ${Object.values(scores).reduce((n, l) => n + l.length, 0)} full scores; ${index.length} SFP index entries; ${alternates.size} shortcut(s).`);

  let chosen = choose(bySource);
  if (!FORCE) {
    const done = new Set((await Song.find({ 'importInfo.sourcePath': { $in: chosen.map((c) => path.relative(root, c.file)) } })
      .select('importInfo.sourcePath').lean()).map((s) => s.importInfo.sourcePath));
    const skipped = chosen.filter((c) => done.has(path.relative(root, c.file))).length;
    if (skipped) console.log(`Skipping ${skipped} already imported (use --force to redo).`);
    chosen = chosen.filter((c) => !done.has(path.relative(root, c.file)));
  } else {
    for (const c of chosen) {
      const old = await Song.findOne({ 'importInfo.sourcePath': path.relative(root, c.file) });
      if (old) { await deleteAllSongFiles(old._id); await old.deleteOne(); }
    }
  }
  console.log(`Importing ${chosen.length} song(s), ${CONCURRENCY} at a time...\n`);

  const ctx = { scores, index, alternates };
  const results = [];
  const failures = [];
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < chosen.length) {
      const item = chosen[next++];
      try {
        const result = await importOne(item, ctx);
        results.push(result);
        const n = result.song.songNumber ? ` #${result.song.songNumber}` : '';
        console.log(`[${results.length + failures.length}/${chosen.length}] ${result.song.title}${n} - ${result.song.files.slideCount} slides${result.warnings.length ? ` (${result.warnings.length} warning${result.warnings.length > 1 ? 's' : ''})` : ''}`);
      } catch (err) {
        failures.push({ rel: path.relative(root, item.file), error: err.message });
        console.log(`[${results.length + failures.length}/${chosen.length}] FAILED ${path.relative(root, item.file)}: ${err.message}`);
      }
    }
  }));

  // Book songs that only exist outside the SFP folder (so got no number).
  const sfpKeys = new Map(index.map((e) => [titleKey(e.title), e]));
  const outsideBook = results.filter((r) => r.song.source !== 'sfp' && sfpKeys.has(titleKey(r.song.title)));

  const lines = [
    `Song import ${new Date().toISOString()} - ${results.length} imported, ${failures.length} failed, ${Math.round((Date.now() - started) / 1000)}s`,
    '',
    ...(failures.length ? ['FAILED:', ...failures.map((f) => `  ${f.rel}: ${f.error}`), ''] : []),
    ...(outsideBook.length ? ['Titles in the SFP index but imported from another folder (no song number given):',
      ...outsideBook.map((r) => `  ${r.song.title} - ${r.rel} (index #${sfpKeys.get(titleKey(r.song.title)).number})`), ''] : []),
    'Warnings:',
    ...results.filter((r) => r.warnings.length).flatMap((r) => [`  ${r.song.title} (${r.rel})`, ...r.warnings.map((w) => `    - ${w}`)]),
  ];
  const report = lines.join('\n');
  console.log(`\n${report}`);
  await saveReport(report, 'import');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
