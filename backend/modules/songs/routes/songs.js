import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import path from 'path';
import Song from '../models/Song.js';
import { requireAnyPermission, requirePermission, hasPermission } from '../../../core/middleware/auth.js';
import {
  VERIFIED_FIELDS, FIELD_LABELS, LEADER_FIELDS, ADMIN_FIELDS, KEYS, FIRST_NOTES, SOURCES, PUBLIC_DOMAIN, PITCH_OCTAVES,
} from '../fields.js';
import { analyzeSlides, SLIDE_FIELDS } from '../utils/buildSong.js';
import {
  saveSlides, saveScore, deleteSlideFiles, deleteScoreFile, deleteAllSongFiles, songFilePath, imageName,
} from '../utils/songFiles.js';
import { convertToPdf } from '../utils/converter.js';
import { getServiceItems, setServiceItems } from '../models/SongsConfig.js';

const router = express.Router();

const ANY_SONGS = ['songs.view', 'songs.slides', 'songs.leader', 'songs.admin'];
// Song viewers can look but not take: no slide files or full scores, lists
// or statistics pages - only those with a working songs role.
const SONG_WORKERS = ['songs.slides', 'songs.leader', 'songs.admin'];
const canDownload = (req) => SONG_WORKERS.some((p) => hasPermission(req, p));
const canLead = (req) => hasPermission(req, 'songs.leader');
const isSongAdmin = (req) => hasPermission(req, 'songs.admin');

const SLIDE_TYPES = new Set(['.ppt', '.pptx', '.pps', '.ppsx']);
const SCORE_TYPES = new Set(['.pdf', '.ppt', '.pptx']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const ok = file.fieldname === 'slides' ? SLIDE_TYPES.has(ext) : SCORE_TYPES.has(ext);
    cb(ok ? null : new Error(file.fieldname === 'slides'
      ? 'Slides must be a PowerPoint file (.ppt or .pptx).'
      : 'The full score must be a PDF or PowerPoint file.'), ok);
  },
}).fields([{ name: 'slides', maxCount: 1 }, { name: 'score', maxCount: 1 }]);

const handleUpload = (req, res, next) => upload(req, res, (err) => (err ? res.status(400).json({ error: err.message }) : next()));

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function verificationEntry(req) {
  return { by: req.user.id, byName: req.user.name, at: new Date() };
}

async function findSong(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ error: 'Song not found' });
    return null;
  }
  const song = await Song.findById(req.params.id);
  if (!song) res.status(404).json({ error: 'Song not found' });
  return song;
}

// Full scores: PDFs are stored as-is; PowerPoint scores become PDFs so any
// browser can show them.
async function prepareScore(file) {
  if (path.extname(file.originalname).toLowerCase() === '.pdf') {
    return { buffer: file.buffer, originalName: file.originalname, contentType: 'application/pdf' };
  }
  const pdf = await convertToPdf(file.buffer, file.originalname);
  return { buffer: pdf, originalName: file.originalname.replace(/\.[^.]+$/, '.pdf'), contentType: 'application/pdf' };
}

router.use(requireAnyPermission(ANY_SONGS));

// GET /api/songs/meta - field names, allowed keys/notes, collections, and
// what the signed-in user may do.
router.get('/meta', (req, res) => {
  res.json({
    verifiedFields: VERIFIED_FIELDS,
    fieldLabels: FIELD_LABELS,
    keys: KEYS,
    firstNotes: FIRST_NOTES,
    sources: SOURCES,
    publicDomain: PUBLIC_DOMAIN,
    editable: isSongAdmin(req) ? ADMIN_FIELDS : canLead(req) ? LEADER_FIELDS : [],
    canVerify: canLead(req),
    canAdmin: isSongAdmin(req),
    canDownload: canDownload(req),
    canUseLists: canDownload(req),
  });
});

// GET /api/songs/keywords - every keyword in use, for suggestions.
// ?counts=1 -> [{ keyword, count }] for the setup page.
router.get('/keywords', async (req, res) => {
  if (req.query.counts) {
    const rows = await Song.aggregate([{ $unwind: '$keywords' }, { $group: { _id: '$keywords', count: { $sum: 1 } } }]);
    return res.json(rows.map((r) => ({ keyword: r._id, count: r.count })).sort((a, b) => a.keyword.localeCompare(b.keyword)));
  }
  const keywords = await Song.distinct('keywords');
  res.json(keywords.filter(Boolean).sort((a, b) => a.localeCompare(b)));
});

// POST /api/songs/keywords/rename { from, to } (song admins) - renames a
// keyword on every song; renaming onto an existing keyword merges them.
router.post('/keywords/rename', requirePermission('songs.admin'), async (req, res) => {
  const from = String(req.body.from || '').trim();
  const to = String(req.body.to || '').trim();
  if (!from || !to) return res.status(400).json({ error: 'Give the keyword and its new name.' });
  if (from === to) return res.json({ changed: 0 });
  const songs = await Song.find({ keywords: from }).select('_id');
  const ids = songs.map((s) => s._id);
  await Song.updateMany({ _id: { $in: ids } }, { $addToSet: { keywords: to } });
  await Song.updateMany({ _id: { $in: ids } }, { $pull: { keywords: from } });
  res.json({ changed: ids.length });
});

// DELETE /api/songs/keywords/:keyword (song admins) - removes it everywhere.
router.delete('/keywords/:keyword', requirePermission('songs.admin'), async (req, res) => {
  const result = await Song.updateMany({ keywords: req.params.keyword }, { $pull: { keywords: req.params.keyword } });
  res.json({ changed: result.modifiedCount });
});

// GET /api/songs/service-items - the non-song entries lists can include.
router.get('/service-items', async (req, res) => {
  res.json(await getServiceItems());
});

// PUT /api/songs/service-items { items } (song admins)
router.put('/service-items', requirePermission('songs.admin'), async (req, res) => {
  if (!Array.isArray(req.body.items)) return res.status(400).json({ error: 'items must be a list.' });
  const items = [...new Set(req.body.items.map((i) => String(i).trim()).filter(Boolean))];
  await setServiceItems(items);
  res.json(items);
});

// GET /api/songs?q=&filter=all|book|notbook|unverified|flagged&keyword=
// Whole list (it's ~1,600 songs) with just what the list view shows. A
// lyrics match comes back with the matching line as `snippet`.
router.get('/', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const query = {};
    // Words in order, ignoring punctuation between them, so "holy holy"
    // finds "Holy, Holy, Holy" and "o worship" finds "O, Worship...".
    const words = q.toLowerCase().match(/[a-z0-9']+/g) || [];
    const wordPattern = words.length ? new RegExp(`\\b${words.map(escapeRegex).join("[^a-z0-9']+")}`, 'i') : null;
    if (q) {
      const word = wordPattern || new RegExp(escapeRegex(q), 'i');
      const or = [{ title: word }, { alternateTitles: word }, { lyrics: word }];
      if (/^\d{1,4}$/.test(q)) or.push({ songNumber: Number(q) });
      query.$or = or;
    }
    const filter = req.query.filter;
    if (filter === 'book') query.songNumber = { $ne: null };
    if (filter === 'notbook') query.songNumber = null;
    if (filter === 'unverified') query.unverifiedCount = { $gt: 0 };
    if (filter === 'flagged') query['flags.0'] = { $exists: true };
    if (req.query.keyword) query.keywords = req.query.keyword;

    const songs = await Song.find(query)
      .select(`title alternateTitles songNumber firstLine source keywords unverifiedCount flags${q ? ' lyrics' : ''}`)
      .lean();
    const word = q && (wordPattern || new RegExp(escapeRegex(q), 'i'));
    const items = songs.map((song) => {
      let snippet = null;
      if (word && !word.test(song.title) && !(song.alternateTitles || []).some((t) => word.test(t))) {
        const lines = (song.lyrics || '').split('\n').filter((line) => line.trim() && !line.startsWith('['));
        snippet = lines.find((line) => word.test(line)) || null;
        // A phrase split across two lines: show both, joined with " / ".
        if (!snippet) {
          for (let i = 0; i < lines.length - 1 && !snippet; i++) {
            const pair = `${lines[i]} / ${lines[i + 1]}`;
            if (word.test(pair.replace(' / ', ' '))) snippet = pair;
          }
        }
        if (!snippet && word.test(song.lyrics || '')) snippet = '(in the lyrics)';
      }
      return {
        _id: song._id,
        title: song.title,
        songNumber: song.songNumber,
        firstLine: song.firstLine,
        source: song.source,
        keywords: song.keywords,
        unverifiedCount: song.unverifiedCount,
        flagCount: song.flags?.length || 0,
        snippet,
      };
    });
    const [total, verified] = await Promise.all([
      Song.estimatedDocumentCount(),
      Song.countDocuments({ unverifiedCount: 0 }),
    ]);
    res.json({ songs: items, totals: { total, verified } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/songs/:id
router.get('/:id', async (req, res) => {
  const song = await findSong(req, res);
  if (song) res.json(song);
});

// GET /api/songs/:id/files/:filename[?download=1] - slide pictures, the
// original slide file and the full score. Names are random and never
// reused, so they can be cached for good.
router.get('/:id/files/:filename', async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const { filename } = req.params;
  const files = song.files || {};
  const images = Array.from({ length: files.slideCount || 0 }, (_, i) => imageName(files.imagePrefix, i));
  let download = null;
  if (filename === files.slides?.filename) download = files.slides;
  else if (filename === files.score?.filename) download = files.score;
  else if (!images.includes(filename)) return res.status(404).json({ error: 'File not found' });
  // Slide pictures are for everyone who can see songs; the files themselves
  // aren't for song viewers.
  if (download && !canDownload(req)) return res.status(403).json({ error: 'You can view this song, but not download its files.' });

  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  if (download && req.query.download) {
    const ext = path.extname(download.filename);
    const label = download === files.score ? ' (full score)' : '';
    res.attachment(`${song.title.replace(/[\\/:*?"<>|]/g, '')}${label}${ext}`);
  }
  res.sendFile(songFilePath(song._id, filename), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// POST /api/songs (song admins) - multipart: slides (required), score
// (optional), source (collection, default contemporary). Only a Songs of
// Faith & Praise song takes its song number from the slides. Creates the
// song from what's on the slides, every field unverified.
router.post('/', requirePermission('songs.admin'), handleUpload, async (req, res) => {
  const slidesFile = req.files?.slides?.[0];
  if (!slidesFile) return res.status(400).json({ error: 'Choose the PowerPoint slides for the song.' });
  const scoreFile = req.files?.score?.[0];
  const source = SOURCES[req.body.source] ? req.body.source : 'contemporary';
  const inBook = source === 'sfp';
  const song = new Song({ title: 'Untitled' });
  try {
    const analyzed = await analyzeSlides(slidesFile.buffer, slidesFile.originalname);
    Object.assign(song, analyzed.fields);
    song.source = source;
    if (inBook) song.songNumber = analyzed.numberOnSlides;
    else song.verified.set('songNumber', { by: null, byName: 'Not in song book', at: new Date() });
    song.createdByName = req.user.name;
    song.files = {
      ...(await saveSlides(song._id, {
        buffer: slidesFile.buffer, originalName: slidesFile.originalname, contentType: slidesFile.mimetype,
      }, analyzed.images)),
      ...(scoreFile ? { score: await saveScore(song._id, await prepareScore(scoreFile)) } : {}),
    };
    await song.save();
    res.status(201).json(song);
  } catch (err) {
    await deleteAllSongFiles(song._id).catch(() => {});
    res.status(400).json({ error: err.message });
  }
});

// POST /api/songs/:id/files (song admins) - replace the slides and/or full
// score. New slides re-read the slide fields; any that change go back to
// unverified. The title, song number and hand-entered fields are kept.
router.post('/:id/files', requirePermission('songs.admin'), handleUpload, async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const slidesFile = req.files?.slides?.[0];
  const scoreFile = req.files?.score?.[0];
  if (!slidesFile && !scoreFile) return res.status(400).json({ error: 'Choose a file to upload.' });
  const old = song.files ? song.files.toObject() : {};
  try {
    if (slidesFile) {
      const analyzed = await analyzeSlides(slidesFile.buffer, slidesFile.originalname);
      for (const field of SLIDE_FIELDS) {
        const next = analyzed.fields[field];
        if (JSON.stringify(next) !== JSON.stringify(song[field]?.toObject?.() ?? song[field])) {
          song[field] = next;
          if (VERIFIED_FIELDS.includes(field)) song.verified.delete(field);
        }
      }
      Object.assign(song.files, await saveSlides(song._id, {
        buffer: slidesFile.buffer, originalName: slidesFile.originalname, contentType: slidesFile.mimetype,
      }, analyzed.images));
    }
    if (scoreFile) song.files.score = await saveScore(song._id, await prepareScore(scoreFile));
    song.updatedByName = req.user.name;
    await song.save();
    if (slidesFile) await deleteSlideFiles(song._id, old);
    if (scoreFile) await deleteScoreFile(song._id, old.score);
    res.json(song);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/songs/:id/score (song admins) - remove the full score.
router.delete('/:id/score', requirePermission('songs.admin'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const old = song.files?.score;
  song.files.score = undefined;
  await song.save();
  await deleteScoreFile(song._id, old);
  res.json(song);
});

function cleanValue(field, value) {
  if (field === 'songNumber') {
    if (value === null || value === '') return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) throw new Error('Song number must be a whole number.');
    return n;
  }
  if (field === 'key') {
    if (value && !KEYS.includes(value)) throw new Error('Choose a key from the list.');
    return value || '';
  }
  if (field === 'firstNote') {
    if (value && !FIRST_NOTES.includes(value)) throw new Error('Choose a first note from the list.');
    return value || '';
  }
  if (field === 'ccliNumber') {
    const text = String(value ?? '').trim();
    if (!text || text.toLowerCase() === PUBLIC_DOMAIN.toLowerCase()) return text ? PUBLIC_DOMAIN : '';
    if (!/^\d{1,9}$/.test(text)) throw new Error('A CCLI number is digits only (or choose Public domain).');
    return text;
  }
  if (field === 'keyOctave' || field === 'firstNoteOctave') {
    if (!PITCH_OCTAVES.includes(value)) throw new Error('Octave must be middle or high.');
    return value;
  }
  if (field === 'source') {
    if (!SOURCES[value]) throw new Error('Unknown collection.');
    return value;
  }
  if (field === 'keywords' || field === 'alternateTitles') {
    if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);
    return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))];
  }
  if (field === 'title') {
    const title = String(value || '').trim();
    if (!title) throw new Error('A title is required.');
    return title;
  }
  return String(value ?? '').trim();
}

const firstLyricLine = (lyrics) => lyrics.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('[')) || '';

// PUT /api/songs/:id - edit fields. Leaders can edit lyrics, key, first note
// and keywords; admins everything. A changed verified field counts as
// verified by whoever saved it.
router.put('/:id', requirePermission('songs.leader'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const allowed = isSongAdmin(req) ? ADMIN_FIELDS : LEADER_FIELDS;
  try {
    for (const field of Object.keys(req.body)) {
      if (!allowed.includes(field)) continue;
      const value = cleanValue(field, req.body[field]);
      const current = song[field]?.toObject?.() ?? song[field];
      if (JSON.stringify(value) === JSON.stringify(current)) continue;
      song[field] = value;
      if (VERIFIED_FIELDS.includes(field)) song.verified.set(field, verificationEntry(req));
      if (field === 'lyrics') {
        song.firstLine = firstLyricLine(value);
        song.lowConfidenceWords = [];
      }
      if (field === 'ccliNumber') song.ccliNote = '';
    }
    song.updatedByName = req.user.name;
    await song.save();
    res.json(song);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/songs/:id/verify { fields: [...] } - "Looks right".
router.post('/:id/verify', requirePermission('songs.leader'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const fields = Array.isArray(req.body.fields) ? req.body.fields.filter((f) => VERIFIED_FIELDS.includes(f)) : [];
  if (!fields.length) return res.status(400).json({ error: 'Nothing to verify.' });
  for (const field of fields) song.verified.set(field, verificationEntry(req));
  if (fields.includes('lyrics')) song.lowConfidenceWords = [];
  if (fields.includes('ccliNumber')) song.ccliNote = '';
  await song.save();
  res.json(song);
});

// POST /api/songs/:id/unverify { fields } (song admins) - put a field back
// to amber, e.g. if it was verified by mistake.
router.post('/:id/unverify', requirePermission('songs.admin'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  for (const field of req.body.fields || []) song.verified.delete(field);
  await song.save();
  res.json(song);
});

// POST /api/songs/:id/flags { field, note } - report something wrong.
router.post('/:id/flags', requirePermission('songs.leader'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  const note = String(req.body.note || '').trim();
  const field = VERIFIED_FIELDS.includes(req.body.field) ? req.body.field : null;
  if (!note) return res.status(400).json({ error: 'Say what looks wrong.' });
  song.flags.push({ field, note, by: req.user.id, byName: req.user.name });
  await song.save();
  res.json(song);
});

// DELETE /api/songs/:id/flags/:flagId (song admins) - resolve a flag.
router.delete('/:id/flags/:flagId', requirePermission('songs.admin'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  song.flags.pull({ _id: req.params.flagId });
  await song.save();
  res.json(song);
});

// DELETE /api/songs/:id (song admins)
router.delete('/:id', requirePermission('songs.admin'), async (req, res) => {
  const song = await findSong(req, res);
  if (!song) return;
  await song.deleteOne();
  await deleteAllSongFiles(song._id);
  res.status(204).end();
});

export default router;
