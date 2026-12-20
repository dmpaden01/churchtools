// The kids' sheet ("Sermon Notes for Kids"): when a Sunday AM list is
// published, copy the Google Slides template into the weekly folder as
// snfk_<date> and fill in the date and songs. Republishing updates the same
// file. The template marks the spots with {{SONGS}} and {{DATE}} (also
// {{MONTH}}, {{DAY}}, {{YEAR}}), each alone in its own box.
import SongsConfig from '../models/SongsConfig.js';
import Song from '../models/Song.js';
import { google } from './google.js';

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SLIDES = 'https://slides.googleapis.com/v1/presentations';
const MARKERS = ['SONGS', 'DATE', 'MONTH', 'DAY', 'YEAR'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export async function kidsSheetConfig() {
  const config = await SongsConfig.findById('singleton').lean();
  return config?.kidsSheet || {};
}

export function isKidsSheetList(name, config) {
  const wanted = (config.listName || 'Sunday AM').trim().toLowerCase();
  return String(name || '').trim().toLowerCase() === wanted;
}

// Songs only, in order: "71<TAB>As the Deer"; no number -> "<TAB>Title"
// so every title starts at the same tab stop.
export async function sheetValues(published) {
  const items = published.items.filter((i) => i.kind === 'song');
  const songs = new Map((await Song.find({ _id: { $in: items.map((i) => i.song).filter(Boolean) } }).select('title songNumber').lean())
    .map((s) => [String(s._id), s]));
  const lines = items.map((i) => {
    const s = songs.get(String(i.song)) || { title: i.title, songNumber: i.songNumber };
    return `${s.songNumber ?? ''}\t${s.title}`;
  });
  const [y, m, d] = published.date.split('-').map(Number);
  return {
    SONGS: lines.join('\n'),
    DATE: `${MONTHS[m - 1]} ${d}, ${y}`,
    MONTH: MONTHS[m - 1],
    DAY: String(d),
    YEAR: String(y),
  };
}

// Every shape on every slide (inside groups too), with its plain text.
function shapes(presentation) {
  const out = [];
  const walk = (elements = []) => {
    for (const el of elements) {
      if (el.elementGroup) walk(el.elementGroup.children);
      if (el.shape?.text) {
        const runs = el.shape.text.textElements.filter((t) => t.textRun);
        out.push({ id: el.objectId, text: runs.map((t) => t.textRun.content || '').join(''), fontSize: runs.find((t) => t.textRun.style?.fontSize)?.textRun.style.fontSize.magnitude });
      }
    }
  };
  for (const slide of presentation.slides || []) walk(slide.pageElements);
  return out;
}

const getPresentation = (id) => google(`${SLIDES}/${id}?fields=slides(pageElements(objectId,elementGroup,shape(text(textElements(textRun(content,style(fontSize)))))))`);

// Songs box layout: left-aligned with a hanging indent at the tab, so
// numbers sit at the left and every title - and a title's wrapped second
// line - starts at the same place. The indent fits a 4-digit number at
// the box's font size.
function songsLayout(boxId, fontSize = 14) {
  const indent = Math.ceil(fontSize * 2.8);
  return {
    updateParagraphStyle: {
      objectId: boxId,
      textRange: { type: 'ALL' },
      style: { alignment: 'START', indentStart: { magnitude: indent, unit: 'PT' }, indentFirstLine: { magnitude: 0, unit: 'PT' } },
      fields: 'alignment,indentStart,indentFirstLine',
    },
  };
}

// Which markers the template has, and in which boxes.
export async function templateMarkers(templateId) {
  const found = {};
  for (const s of shapes(await getPresentation(templateId))) {
    for (const m of MARKERS) if (s.text.includes(`{{${m}}}`)) found[m] = s.id;
  }
  return found;
}

// Create or update the sheet for a published list. Returns the list's new
// kidsSheet record ({ fileId, url, name, boxes, updatedAt }). fresh: make a
// new copy of the template (e.g. after changing it) and trash the old file.
export async function makeKidsSheet(list, config, { fresh = false } = {}) {
  if (!config.templateId || !config.folderId) throw new Error('The kids\' sheet template or folder is not set (Songs > Setup).');
  const values = await sheetValues(list.published);
  const name = `snfk_${list.published.date}`;
  const prev = (list.toObject ? list.toObject().kidsSheet : list.kidsSheet) || {};
  const existing = prev.fileId ? await google(`${DRIVE}/${prev.fileId}?fields=id,name,trashed,webViewLink&supportsAllDrives=true`).catch(() => null) : null;

  if (existing && !existing.trashed && !fresh) {
    // Update in place: replace each filled box's whole text, keeping its
    // first character until the new text is in so its formatting carries
    // over. Edits elsewhere on the sheet are left alone.
    const current = new Map(shapes(await getPresentation(existing.id)).map((s) => [s.id, s]));
    const requests = [];
    for (const [marker, boxId] of Object.entries(prev.boxes || {})) {
      const text = current.get(boxId)?.text;
      if (text === undefined) continue; // box deleted by hand
      const body = text.replace(/\n$/, '');
      if (!body.length) { requests.push({ insertText: { objectId: boxId, insertionIndex: 0, text: values[marker] } }); continue; }
      if (body.length > 1) requests.push({ deleteText: { objectId: boxId, textRange: { type: 'FROM_START_INDEX', startIndex: 1 } } });
      requests.push({ insertText: { objectId: boxId, insertionIndex: 1, text: values[marker] } });
      requests.push({ deleteText: { objectId: boxId, textRange: { type: 'FIXED_RANGE', startIndex: 0, endIndex: 1 } } });
      if (marker === 'SONGS') requests.push(songsLayout(boxId, current.get(boxId).fontSize));
    }
    if (requests.length) await google(`${SLIDES}/${existing.id}:batchUpdate`, { method: 'POST', body: { requests } });
    if (existing.name !== name) await google(`${DRIVE}/${existing.id}?supportsAllDrives=true`, { method: 'PATCH', body: { name } });
    return { ...prev, name, url: existing.webViewLink, updatedAt: new Date(), error: null };
  }

  const copy = await google(`${DRIVE}/${config.templateId}/copy?supportsAllDrives=true&fields=id,webViewLink`, {
    method: 'POST', body: { name, parents: [config.folderId] },
  });
  const boxes = {};
  let songsFont;
  for (const s of shapes(await getPresentation(copy.id))) {
    for (const m of MARKERS) {
      if (!s.text.includes(`{{${m}}}`)) continue;
      boxes[m] = s.id;
      if (m === 'SONGS') songsFont = s.fontSize;
    }
  }
  if (!boxes.SONGS) {
    await google(`${DRIVE}/${copy.id}?supportsAllDrives=true`, { method: 'DELETE' }).catch(() => {});
    throw new Error('The template has no {{SONGS}} box.');
  }
  await google(`${SLIDES}/${copy.id}:batchUpdate`, {
    method: 'POST',
    body: {
      requests: [
        ...Object.keys(boxes).map((m) => ({
          replaceAllText: { containsText: { text: `{{${m}}}`, matchCase: true }, replaceText: values[m] },
        })),
        songsLayout(boxes.SONGS, songsFont),
      ],
    },
  });
  // Only once the new one is ready, so a failure leaves the old sheet.
  if (existing && !existing.trashed) {
    await google(`${DRIVE}/${existing.id}?supportsAllDrives=true`, { method: 'PATCH', body: { trashed: true } }).catch(() => {});
  }
  return { fileId: copy.id, url: copy.webViewLink, name, boxes, updatedAt: new Date(), error: null };
}
