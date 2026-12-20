import express from 'express';
import mongoose from 'mongoose';
import SongList from '../models/SongList.js';
import Song from '../models/Song.js';
import User from '../../../core/models/User.js';
import { requireAnyPermission, requirePermission, hasPermission } from '../../../core/middleware/auth.js';
import { sendEmail, siteName, escapeHtml, button } from '../../../core/utils/mailer.js';
import { kidsSheetConfig, isKidsSheetList, makeKidsSheet } from '../utils/kidsSheet.js';
import { googleConfigured } from '../utils/google.js';
import { EMAIL_RE } from '../../../core/utils/email.js';
import { promises as fs } from 'fs';
import path from 'path';
import { writeZip } from '../utils/zip.js';
import { songFilePath } from '../utils/songFiles.js';

const router = express.Router();
router.use(requireAnyPermission(['songs.slides', 'songs.leader', 'songs.admin']));

const canLead = (req) => hasPermission(req, 'songs.leader');
const isSongAdmin = (req) => hasPermission(req, 'songs.admin');

// Song details a list shows next to each song.
const SONG_FIELDS = 'title songNumber key keyOctave firstNote firstNoteOctave files.slides files.score files.imagePrefix files.slideCount source';

// "2026-12-13" -> "12/13/26"
export function shortDate(date) {
  const [y, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}/${y.slice(2)}`;
}
const listTitle = (date, name) => `${shortDate(date)} – ${name || 'Untitled'}`;

// Comparable form of a list's contents, to tell whether a published list
// has changes since it was published.
const signature = (date, name, items) => JSON.stringify([date, name, items.map((i) => [
  i.kind, String(i.song?._id ?? i.song ?? ''), i.label || '', i.note || '',
])]);

function status(list) {
  if (!list.published?.at) return 'draft';
  return signature(list.date, list.name, list.items) === signature(list.published.date, list.published.name, list.published.items)
    ? 'published' : 'changed';
}

// Someone else's draft is "not found" to a song leader, so its existence
// isn't revealed either.
async function findList(req, res) {
  const list = mongoose.isValidObjectId(req.params.id) ? await SongList.findById(req.params.id) : null;
  if (!list || !canSee(req, list)) {
    res.status(404).json({ error: 'List not found' });
    return null;
  }
  return list;
}

const isMine = (req, list) => String(list.createdBy) === req.user.id;

// Drafts are private: song leaders see their own drafts plus everyone's
// published lists; song admins see everything (to tidy up); slides builders
// only published lists (and only the published version).
function visibleTo(req) {
  if (isSongAdmin(req)) return {};
  if (canLead(req)) return { $or: [{ createdBy: req.user.id }, { 'published.at': { $exists: true } }] };
  return { 'published.at': { $exists: true } };
}

const canSee = (req, list) => isSongAdmin(req) || Boolean(list.published?.at) || (canLead(req) && isMine(req, list));

const canDelete = (req, list) => (list.published?.at
  ? isSongAdmin(req)
  : isSongAdmin(req) || (canLead(req) && isMine(req, list)));

// Full list for the page: leaders get the working copy; slides builders
// only ever see what was published.
async function present(req, list) {
  const leader = canLead(req);
  const working = leader ? list.items : (list.published?.items || []);
  const published = list.published?.at ? list.published.items : null;
  const ids = [...working, ...(published || [])].filter((i) => i.kind === 'song' && i.song).map((i) => i.song);
  const songs = new Map((await Song.find({ _id: { $in: ids } }).select(SONG_FIELDS).lean()).map((s) => [String(s._id), s]));
  const shape = (items) => items.map((i) => ({
    _id: i._id,
    kind: i.kind,
    label: i.label,
    note: i.note || '',
    song: i.kind === 'song'
      ? songs.get(String(i.song)) || { _id: i.song, title: i.title || '(song deleted)', songNumber: i.songNumber, missing: true }
      : null,
  }));
  return {
    _id: list._id,
    date: leader ? list.date : list.published?.date,
    name: leader ? list.name : list.published?.name,
    status: status(list),
    items: shape(working),
    // The published version (for the view mode), with its own date/name.
    published: published ? {
      at: list.published.at,
      byName: list.published.byName,
      date: list.published.date,
      name: list.published.name,
      items: shape(published),
    } : null,
    createdByName: list.createdByName,
    kidsSheet: (({ fileId, url, name, updatedAt, error } = {}) => (fileId || error ? { url, name, updatedAt, error } : null))(list.toObject().kidsSheet),
    // Published for the kids' sheet's service - so a sheet can be made for it.
    kidsSheetEligible: Boolean(list.published?.at && isKidsSheetList(list.published.name, await kidsSheetConfig())),
    mine: isMine(req, list),
    updatedByName: list.updatedByName,
    updatedAt: list.updatedAt,
    canEdit: leader,
    canDelete: canDelete(req, list),
  };
}

// GET /api/song-lists - newest first. Slides builders see published lists only.
router.get('/', async (req, res) => {
  const leader = canLead(req);
  const lists = await SongList.find(visibleTo(req)).sort({ date: -1, createdAt: -1 }).lean();
  res.json(lists.map((l) => {
    const items = leader ? l.items : l.published.items;
    return {
      _id: l._id,
      date: leader ? l.date : l.published.date,
      name: leader ? l.name : l.published.name,
      status: status(l),
      songCount: items.filter((i) => i.kind === 'song').length,
      createdByName: l.createdByName,
      mine: isMine(req, l),
      updatedByName: l.updatedByName,
      updatedAt: l.updatedAt,
      publishedAt: l.published?.at,
    };
  }));
});

// GET /api/song-lists/names - names used before, for suggestions.
router.get('/names', async (req, res) => {
  const names = await SongList.distinct('name');
  res.json(names.filter(Boolean).sort((a, b) => a.localeCompare(b)));
});

router.get('/:id', async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  res.json(await present(req, list));
});

const safeName = (text) => text.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();

// GET /api/song-lists/:id/slides.zip[?version=published] - every song's
// original slide file, numbered in service order ("01 - 47 Holy, Holy,
// Holy.ppt"). Slides builders always get the published version; leaders
// the list as it is now unless they ask for the published one.
router.get('/:id/slides.zip', async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  // ?version=published: the published copy (the view mode), else what the
  // person sees - the working copy for leaders.
  const usePublished = !canLead(req) || (req.query.version === 'published' && list.published?.at);
  const leader = !usePublished;
  const items = leader ? list.items : (list.published?.items || []);
  const songIds = items.filter((i) => i.kind === 'song' && i.song).map((i) => i.song);
  const songs = new Map((await Song.find({ _id: { $in: songIds } }).select('title songNumber files.slides').lean()).map((s) => [String(s._id), s]));
  const entries = [];
  let n = 0;
  for (const item of items) {
    if (item.kind !== 'song') continue;
    n++;
    const song = songs.get(String(item.song));
    if (!song?.files?.slides?.filename) continue;
    const ext = path.extname(song.files.slides.filename);
    const label = `${String(n).padStart(2, '0')} - ${song.songNumber ? `${song.songNumber} ` : ''}${safeName(song.title)}${ext}`;
    entries.push({ name: label, read: () => fs.readFile(songFilePath(song._id, song.files.slides.filename)) });
  }
  if (!entries.length) return res.status(404).json({ error: 'No slides in this list yet.' });
  const date = leader ? list.date : list.published.date;
  const name = leader ? list.name : list.published.name;
  res.attachment(`${date} ${safeName(name || 'Song list')} - slides.zip`);
  res.type('application/zip');
  try {
    await writeZip(res, entries);
  } catch (err) {
    console.error('slides zip failed:', err.message);
    res.destroy(err);
  }
});

function cleanDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error('Choose a date for the list.');
  }
  return value;
}

// POST /api/song-lists { date, name } (song leaders) - a new, empty draft.
router.post('/', requirePermission('songs.leader'), async (req, res) => {
  try {
    const list = await SongList.create({
      date: cleanDate(req.body.date),
      name: String(req.body.name || '').trim() || 'Sunday AM',
      createdBy: req.user.id,
      createdByName: req.user.name,
      updatedByName: req.user.name,
    });
    res.status(201).json(await present(req, list));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/song-lists/:id { date, name, items, updatedAt } (song leaders).
// updatedAt must match the list's, so two people editing at once can't
// silently overwrite each other.
router.put('/:id', requirePermission('songs.leader'), async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  if (req.body.updatedAt && new Date(req.body.updatedAt).getTime() !== list.updatedAt.getTime()) {
    return res.status(409).json({ error: `${list.updatedByName || 'Someone'} changed this list while you were editing. Reload to see their changes.` });
  }
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const songIds = items.filter((i) => i.kind === 'song').map((i) => i.song);
    if (songIds.some((id) => !mongoose.isValidObjectId(id))) throw new Error('Unknown song in the list.');
    const found = await Song.countDocuments({ _id: { $in: [...new Set(songIds)] } });
    if (found !== new Set(songIds).size) throw new Error('A song in the list no longer exists.');
    list.date = cleanDate(req.body.date);
    list.name = String(req.body.name || '').trim() || 'Sunday AM';
    list.items = items.map((i) => (i.kind === 'song'
      ? { kind: 'song', song: i.song, note: String(i.note || '').trim() }
      : { kind: 'item', label: String(i.label || '').trim() || 'Item', note: String(i.note || '').trim() }));
    list.updatedByName = req.user.name;
    await list.save();
    res.json(await present(req, list));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

function describeChanges(before, after) {
  if (!before) return [];
  const changes = [];
  if (before.date !== after.date || before.name !== after.name) {
    changes.push(`Now ${listTitle(after.date, after.name)} (was ${listTitle(before.date, before.name)})`);
  }
  const songs = (items) => items.filter((i) => i.kind === 'song').map((i) => String(i.song));
  const title = (i) => `${i.songNumber ? `#${i.songNumber} ` : ''}${i.title}`;
  const was = songs(before.items);
  const now = songs(after.items);
  for (const i of after.items) if (i.kind === 'song' && !was.includes(String(i.song))) changes.push(`Added: ${title(i)}`);
  for (const i of before.items) if (i.kind === 'song' && !now.includes(String(i.song))) changes.push(`Removed: ${title(i)}`);
  const strip = (items) => JSON.stringify(items.map((i) => [i.kind, String(i.song || ''), i.label || '', i.note || '']));
  if (!changes.some((c) => c.startsWith('Added') || c.startsWith('Removed')) && strip(before.items) !== strip(after.items)) {
    changes.push('Order or notes changed');
  } else if (changes.length && strip(before.items) !== strip(after.items)) {
    const keep = (items) => items.filter((i) => i.kind !== 'song' || (was.includes(String(i.song)) && now.includes(String(i.song))));
    if (strip(keep(before.items)) !== strip(keep(after.items))) changes.push('Order or notes also changed');
  }
  return changes;
}

export async function listEmail(list, changes) {
  const church = await siteName();
  const url = `${process.env.FRONTEND_PUBLIC_URL}/songs/lists/${list._id}`;
  const rows = list.published.items.map((i, n) => {
    const main = i.kind === 'song'
      ? `<strong>${i.songNumber ? `${i.songNumber} &nbsp;` : ''}${escapeHtml(i.title)}</strong>`
      : `<em>${escapeHtml(i.label)}</em>`;
    const note = i.note ? `<div style="color:#555;font-size:0.9em;">${escapeHtml(i.note)}</div>` : '';
    return `<tr><td style="padding:4px 10px 4px 0;color:#888;vertical-align:top;">${n + 1}.</td><td style="padding:4px 0;">${main}${note}</td></tr>`;
  }).join('');
  const changeList = changes.length
    ? `<p style="font-family:sans-serif;"><strong>What changed:</strong></p><ul style="font-family:sans-serif;">${changes.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
    : '';
  return {
    subject: `${changes.length ? 'Updated song list' : 'Song list'}: ${listTitle(list.published.date, list.published.name)} - ${church}`,
    html: `
      <p style="font-family:sans-serif;">${changes.length ? 'This song list has been updated' : 'A song list has been published'} by ${escapeHtml(list.published.byName)}.</p>
      <h2 style="font-family:sans-serif;margin:12px 0 6px;">${escapeHtml(listTitle(list.published.date, list.published.name))}</h2>
      ${changeList}
      <table style="font-family:sans-serif;border-collapse:collapse;">${rows}</table>
      ${button(url, 'Open the list')}
    `,
  };
}

// POST /api/song-lists/:id/publish (song leaders) - freeze the current
// list as published and email the slides builders.
// Make or update the kids' sheet for a published Sunday AM list and email
// whoever prints it. Never fails the publish: problems are saved on the
// list and reported. -> { kidsSheet, note, error } or null (not applicable)
async function updateKidsSheet(req, list, { changed, fresh = false }) {
  const config = await kidsSheetConfig();
  if (!isKidsSheetList(list.published.name, config)) return null;
  const missing = !googleConfigured() ? "Google isn't set up on this server"
    : !config.refreshToken ? "Google isn't connected yet"
      : !config.templateId || !config.folderId ? "the template or folder isn't chosen yet" : null;
  if (missing) return { skipped: `No kids' sheet was made: ${missing} (a song admin can fix this under Songs > Setup).` };
  try {
    list.kidsSheet = await makeKidsSheet(list, config, { fresh });
  } catch (err) {
    list.kidsSheet = { ...(list.toObject().kidsSheet || {}), error: err.message };
    await list.save();
    return { error: `The kids' sheet couldn't be made: ${err.message}` };
  }
  await list.save();
  let note = `Kids' sheet ${changed ? 'updated' : 'made'}: ${list.kidsSheet.name}.`;
  try {
    const when = new Date(`${list.published.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    const sent = await sendEmail({
      to: config.recipients || [],
      subject: `Kids' sheet for ${when} is ${changed ? 'updated' : 'ready'}`,
      html: `<p style="font-family:sans-serif;">The kids' sheet for ${escapeHtml(when)} is ${changed ? 'updated - the song list changed' : 'ready to print'}.</p>${button(list.kidsSheet.url, 'Open the kids\' sheet')}`,
      testRecipient: EMAIL_RE.test(req.user.username) ? req.user.username : null,
    });
    if (sent.length) note += ` Emailed to ${sent.join(', ')}.`;
  } catch (err) {
    note += ` (The email about it couldn't be sent: ${err.message})`;
  }
  return { note };
}

// POST /api/song-lists/:id/kids-sheet - make (or remake) the kids' sheet
// for a published list, e.g. after fixing the Google settings. { fresh: true }
// starts over from the template (after changing it), trashing the old sheet.
router.post('/:id/kids-sheet', requirePermission('songs.leader'), async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  if (!list.published?.at) return res.status(400).json({ error: 'Publish the list first.' });
  const result = await updateKidsSheet(req, list, { changed: Boolean(list.toObject().kidsSheet?.fileId), fresh: req.body?.fresh === true });
  if (!result) return res.status(400).json({ error: 'Kids\' sheets are only made for the service set in Songs > Setup (Sunday AM).' });
  if (result.skipped) return res.status(400).json({ error: result.skipped });
  if (result.error) return res.status(502).json({ error: result.error, list: await present(req, list) });
  res.json({ list: await present(req, list), note: result.note });
});

router.post('/:id/publish', requirePermission('songs.leader'), async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  if (!list.items.length) return res.status(400).json({ error: 'Add something to the list before publishing it.' });
  if (list.published?.at && status(list) === 'published') return res.status(400).json({ error: 'Nothing has changed since it was published.' });

  const songs = new Map((await Song.find({ _id: { $in: list.items.map((i) => i.song).filter(Boolean) } })
    .select('title songNumber').lean()).map((s) => [String(s._id), s]));
  const before = list.published?.at ? list.published.toObject() : null;
  list.published = {
    at: new Date(),
    byName: req.user.name,
    date: list.date,
    name: list.name,
    items: list.items.map((i) => (i.kind === 'song'
      ? { kind: 'song', song: i.song, title: songs.get(String(i.song))?.title, songNumber: songs.get(String(i.song))?.songNumber ?? undefined, note: i.note }
      : { kind: 'item', label: i.label, note: i.note })),
  };
  list.updatedByName = req.user.name;
  await list.save();

  const changes = describeChanges(before, list.published);
  let emailedTo = [];
  let emailError = null;
  let emailNote = null;
  try {
    const builders = await User.find({ permissions: 'songs.slides', status: { $in: ['active', null] } }).select('username').lean();
    const { subject, html } = await listEmail(list, before ? (changes.length ? changes : ['Details changed']) : []);
    emailedTo = await sendEmail({
      to: builders.map((u) => u.username).filter((u) => EMAIL_RE.test(u)),
      subject,
      html,
      testRecipient: EMAIL_RE.test(req.user.username) ? req.user.username : null,
    });
    if (process.env.EMAIL_TEST_MODE === 'true') {
      emailNote = emailedTo.length
        ? `Test site: emailed only to you (${emailedTo[0]}).`
        : "Test site: list emails only go to whoever publishes, and your username isn't an email address, so none was sent.";
    } else if (!emailedTo.length) {
      emailNote = 'Nobody has the Slides builder permission yet, so no email was sent.';
    }
  } catch (err) {
    emailError = `Published, but the email couldn't be sent: ${err.message}`;
  }
  const kids = await updateKidsSheet(req, list, { changed: Boolean(before && list.toObject().kidsSheet?.fileId) });
  res.json({ list: await present(req, list), emailedTo, emailError, emailNote, changes, kidsSheetNote: kids?.note || kids?.skipped, kidsSheetError: kids?.error });
});

// DELETE /api/song-lists/:id - drafts by whoever made them (or song
// admins); published lists only by song admins (they feed statistics).
router.delete('/:id', requirePermission('songs.leader'), async (req, res) => {
  const list = await findList(req, res);
  if (!list) return;
  if (!canDelete(req, list)) {
    return res.status(403).json({ error: list.published?.at ? 'Only song admins can delete a published list.' : 'Only the person who started this draft (or a song admin) can delete it.' });
  }
  await list.deleteOne();
  res.status(204).end();
});

export default router;
