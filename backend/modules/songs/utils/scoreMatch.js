// Finding a song's full score among the score files, whose names don't
// always match the slide file's: typos ("Lambe"), shortened titles ("Great
// is Thy Faithful"), and several versions of one song (descant, refrain,
// different arrangers).
import path from 'path';
import { titleFromFilename, titleKey } from './titles.js';

// Name parts that say nothing about which version a file is.
const NOISE = new Set(['full', 'ful', 'fill', 'fullsfpe', 'sfp', 'sfpe', 'esfp', 'esfpppt', 'sf', 'ph', 'pht', 'pht4', 'copy', 'opt', 'w', 'only', 'with', 'vr']);

const words = (text) => text.toLowerCase().match(/[a-z0-9]+/g) || [];
const stripBrackets = (title) => title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

// "ref" ~ "refrain", "end" ~ "ending", "ch" ~ "chorus", "Filmore" ~ "Fillmore"
function sameWord(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 2 && long.startsWith(short)) return true;
  return short.length >= 4 && distance(a, b) <= (short.length >= 7 ? 2 : 1);
}

export function buildScoreList(files) {
  return files.map((file) => {
    const title = titleFromFilename(path.basename(file));
    return { file, title, key: titleKey(title), plainKey: titleKey(stripBrackets(title)) };
  });
}

// -> { file } for a clear match, { candidates: [files] } if unsure, or {}.
// `scores` is one collection's buildScoreList(); PDFs are preferred over
// PowerPoint versions of the same score. `otherTitles` (e.g. the title from
// the songbook index) are also tried for the loose match.
export function findScore(fileTitle, scores, otherTitles = []) {
  const key = titleKey(fileTitle);
  const plainKey = titleKey(stripBrackets(fileTitle));
  const preferPdf = (list) => {
    const byName = new Map();
    for (const s of list) {
      const existing = byName.get(s.key);
      if (!existing || (/\.pdf$/i.test(s.file) && !/\.pdf$/i.test(existing.file))) byName.set(s.key, s);
    }
    return [...byName.values()];
  };

  const exact = preferPdf(scores.filter((s) => s.key === key));
  if (exact.length === 1) return { file: exact[0].file };
  // "You are Holy(Prince of Peace)" -> score "You are Holy". (Not the other
  // way round: a plain song shouldn't take a "(Refrain)" score this way.)
  const plain = preferPdf(scores.filter((s) => s.key === plainKey));
  if (plain.length === 1 && !exact.length) return { file: plain[0].file };

  // Loose: one title starts with the other, or they're a letter or two apart.
  const keys = [...new Set([key, plainKey, ...otherTitles.flatMap((t) => [titleKey(t), titleKey(stripBrackets(t))])])]
    .filter((k) => k.length >= 6);
  const loose = preferPdf(scores.filter((s) => [s.key, s.plainKey].some((c) => c.length >= 6 && keys.some((k) => (
    ((c.startsWith(k) || k.startsWith(c)) && Math.min(c.length, k.length) >= 8)
    || (Math.min(c.length, k.length) >= 10 && distance(c, k) <= 2)
  )))));
  if (loose.length === 1) return { file: loose[0].file };
  if (!loose.length) return {};

  // Several versions: prefer the one whose version words match the song's
  // ("W/Opt Ending" -> "W-Opt end"), or the plain one if the song has none.
  const mainWords = words(stripBrackets(fileTitle));
  const songExtras = words(fileTitle).filter((w) => !mainWords.includes(w) && !NOISE.has(w));
  const ranked = loose.map((s) => {
    const extras = words(s.title).filter((w) => !NOISE.has(w) && !mainWords.some((m) => sameWord(m, w)));
    const overlap = songExtras.filter((w) => extras.some((e) => sameWord(w, e))).length;
    return { s, overlap, extra: extras.length - overlap };
  }).sort((a, b) => b.overlap - a.overlap || a.extra - b.extra);
  const [best, second] = ranked;
  const clear = songExtras.length ? best.overlap > 0 && (!second || best.overlap > second.overlap || best.extra < second.extra)
    : best.extra === 0 && (!second || second.extra > 0);
  return clear ? { file: best.s.file } : { candidates: loose.map((s) => s.file) };
}
