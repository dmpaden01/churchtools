// Works out a song's fields from converted slides (see utils/converter.js):
// sections from the slide labels, lyrics from the OCR of what's visible on
// each slide, and authors/copyright from the footer. Everything it finds is
// a starting point - each field stays unverified until someone checks it.

// Lines in the top/bottom bands of a slide are titles and footers, not lyrics.
const HEADER_BOTTOM = 0.09;
const FOOTER_TOP = 0.86;
// Tesseract scores real words low too (hyphenated syllables, old
// contractions like tho't/e'er), so only flag the really doubtful ones.
const LOW_CONFIDENCE = 30;

// Slide labels: "1-2" (verse 1, part 2), "C-1", "R-1", "B-1", "T-1",
// "V1a" / "C1b" / "B2a" (Acappella style), "tag".
const DASH_LABEL = /([1-9]|[CRBT])-(\d{1,2})(?!\d)/;
const LETTER_LABEL = /\b([VCBT])([1-9])([a-z])\b/;

const SECTION_NAMES = { C: 'Chorus', R: 'Refrain', B: 'Bridge', T: 'Tag', V: 'Verse' };

function sectionFromLabel(text) {
  const flat = text.replace(/\s+/g, ' ');
  let m = flat.match(LETTER_LABEL);
  if (m) {
    const [, kind, n] = m;
    if (kind === 'V') return `Verse ${n}`;
    return n === '1' ? SECTION_NAMES[kind] : `${SECTION_NAMES[kind]} ${n}`;
  }
  m = flat.match(DASH_LABEL);
  if (m) return /\d/.test(m[1]) ? `Verse ${m[1]}` : SECTION_NAMES[m[1]];
  if (/\btag\b/i.test(flat)) return 'Tag';
  return null;
}

// Real lyric/footer lines are mostly words; music notation OCRs as symbols
// and one- or two-letter fragments, which Tesseract is also unsure of.
function looksLikeText(text) {
  const words = text.match(/[A-Za-z][A-Za-z'’-]+/g) || [];
  // Ordinary punctuation doesn't count against a line, only odd symbols.
  const compact = text.replace(/[\s.,;:!?'’"“”()-]/g, '');
  const letters = (compact.match(/[A-Za-z0-9]/g) || []).length;
  return words.length >= 2
    && letters / Math.max(1, compact.length) > 0.8
    && words.filter((w) => w.length >= 3).length >= 2;
}

const meanConfidence = (words) => words.reduce((sum, [, c]) => sum + Math.max(0, c), 0) / Math.max(1, words.length);
const MIN_LINE_CONFIDENCE = 60;

// Credit phrases - not just "words" or "music", which turn up in lyrics.
const FOOTER_WORDS = /©|copyright|rights reserved|used by permission|\bwords\s*(?:&|and|:|by)|\bmusic\s*(?::|by)|\barr(?:\.|:|anged by)|taylor publications|epraise|\badm\.? |ascap|\bbmi\b|sesac|acappella company/i;

// Held syllables print as underscores/dashes; OCR reads a capital I as "|".
function tidyLine(text) {
  return text
    .replace(/(^|\s)\|(?=\s|')/g, '$1I')
    .replace(/[_|«»]+/g, ' ')
    .replace(/\s[-–—.,;:]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// "cre-a - tion" -> "creation", "ev-'ry-thing" -> "ev'rything"
const joinSyllables = (line) => line.replace(/_+/g, ' ').replace(/([A-Za-z'’])\s*[-–—]\s*(?=[a-z'’])/g, '$1');

// Scripture references printed in some footers ("John 1:1", "Psalm 145:1-3").
const SCRIPTURE = /\b(?:[1-3]\s?)?[A-Z][a-z]+\.?\s\d{1,3}:\d{1,3}(?:\s?[-–,]\s?\d{1,3})*\b/g;
// The slide maker's credit, not the song's copyright.
const PRESENTATION_CREDIT = /epraise|taylor publications|presentation/i;

function parseFooter(footerLines) {
  const authors = [];
  const copyright = [];
  for (const raw of footerLines) {
    const line = raw.replace(SCRIPTURE, ' ').replace(/\s+/g, ' ').trim();
    // Split at each ©: "Words & Music by X © 2005 ePraise..." is two things.
    const parts = line.split(/(?=©)/).map((p) => p.trim()).filter(Boolean);
    for (let part of parts) {
      if (PRESENTATION_CREDIT.test(part) && /©/.test(part)) continue;
      if (!looksLikeText(part)) continue;
      part = part.replace(/\s*\bPresentation\s*$/i, '').trim();
      if (!part) continue;
      const credit = part.search(/\b(words|music|arr|arranged|lyrics|composer)\b/i);
      if (credit >= 0 && !/^©/.test(part)) {
        // Drop anything before the credit (a slide label OCR'd on the same
        // line) and junk after it.
        part = part.slice(credit).replace(/(\s+\S*[^\w\s.,'’()&-]\S*|\s+\S)+$/, '').trim();
        if (!authors.includes(part)) authors.push(part);
      } else if (/^©|copyright|rights reserved|used by permission|\badm\b/i.test(part)) {
        if (!copyright.includes(part)) copyright.push(part);
      }
    }
  }
  return { authors: authors.join('; '), copyright: copyright.join(' ') };
}

// Numbers printed on the slides (next to the title) - the most common
// standalone 1-3 digit number across slides, ignoring label digits.
function numberFromSlides(pages) {
  const counts = new Map();
  for (const page of pages) {
    const text = page.text.replace(new RegExp(DASH_LABEL, 'g'), ' ').replace(new RegExp(LETTER_LABEL, 'g'), ' ');
    const seen = new Set(text.match(/(?<![\d:,.-])\b\d{1,3}\b(?![\d:,.-])/g) || []);
    for (const n of seen) counts.set(n, (counts.get(n) || 0) + 1);
  }
  let best = null;
  for (const [n, count] of counts) {
    if (Number(n) > 0 && (!best || count > best.count)) best = { n: Number(n), count };
  }
  return best && best.count >= Math.max(1, Math.ceil(pages.length / 2)) ? best.n : null;
}

export function extractSong(pages) {
  const sections = []; // [{ name, lines }]
  const done = new Set();
  let current = null;
  const footerLines = [];
  const lowConfidence = new Set();

  for (const page of pages) {
    const label = sectionFromLabel(page.text);
    const body = [];
    for (const raw of page.lines) {
      const line = { ...raw, text: tidyLine(joinSyllables(raw.text)) };
      if (!looksLikeText(line.text)) continue;
      if (line.top >= FOOTER_TOP || FOOTER_WORDS.test(line.text)) {
        footerLines.push(line.text);
        continue;
      }
      if (meanConfidence(line.words) < MIN_LINE_CONFIDENCE) continue;
      if (line.bottom <= HEADER_BOTTOM) continue;
      body.push(line);
    }

    // A verse number at the start of a line ("2. You are King...") marks
    // the section when the slide has no label.
    const numbered = body[0]?.text.match(/^\s*([1-9])\.\s/);
    const name = label || (numbered ? `Verse ${numbered[1]}` : current?.name || 'Lyrics');

    if (!current || current.name !== name) {
      if (current) done.add(current.name);
      // Repeated choruses: keep only the first time a section appears.
      current = done.has(name) ? { name, skip: true } : { name, lines: [] };
      if (!current.skip) sections.push(current);
    }
    if (current.skip) continue;

    for (const line of body) {
      const text = line.text.replace(/^\s*[1-9]\.\s*/, '').trim();
      if (text) current.lines.push(text);
      for (const [word, conf] of line.words) {
        if (conf >= LOW_CONFIDENCE || /['’-]/.test(word)) continue;
        const clean = word.replace(/[^A-Za-z]/g, '');
        if (clean.length >= 2) lowConfidence.add(clean);
      }
    }
  }

  const kept = sections.filter((s) => s.lines.length);
  const lyrics = kept.length === 1 && kept[0].name === 'Lyrics'
    ? kept[0].lines.join('\n')
    : kept.map((s) => `[${s.name}]\n${s.lines.join('\n')}`).join('\n\n');

  return {
    lyrics,
    firstLine: kept[0]?.lines[0] || '',
    sections: kept.map((s) => s.name),
    lowConfidenceWords: [...lowConfidence],
    ...parseFooter(footerLines),
    numberOnSlides: numberFromSlides(pages),
  };
}
