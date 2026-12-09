// Suggests "Public domain" for the CCLI number of songs that are out of
// copyright, leaving it unverified (amber) with the reason in ccliNote so
// someone can confirm it.
//
//   node modules/songs/scripts/suggestPublicDomain.js [--apply]
//
// US rule: published before 1931 = public domain (as of 2026; the cut-off
// moves forward a year every January). Evidence, from the slides:
// - a copyright notice whose years are all 1930 or earlier, or
// - no copyright notice (Taylor Publications prints one on every song
//   still in copyright) AND every writer died by 1930 - dates from the
//   slides' credits, otherwise looked up by name in Wikidata.
// No notice at all is itself good evidence (Taylor Publications prints one
// on every song still in copyright), so every such song is suggested; the
// note says how strong the case is:
//   "Strong: ..." - every writer died by the cut-off (or notice years are old)
//   "Check: ..."  - a writer lived later (fine if first published before the
//                   cut-off) or writer dates weren't found.
// Contemporary songs and songs with a CCLI number already are skipped.
// Without --apply it only reports.
import 'dotenv/config';
import { promises as fs } from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import Song from '../models/Song.js';
import { PUBLIC_DOMAIN } from '../fields.js';

const APPLY = process.argv.includes('--apply');
const LAST_PD_YEAR = new Date().getFullYear() - 96; // 2026 -> 1930
const OLD_BIRTH = LAST_PD_YEAR - 70; // no death date: born by ~1860 counts as old
const CACHE = path.join(process.env.SONGS_DIR || 'data/songs', 'import-reports', 'wikidata-people.json');
const AGENT = 'churchtools-song-library/1.0 (hymn writer life dates; low volume)';
const ANONYMOUS = /^(traditional|anonymous|unknown|anon\.?|folk( melody| song)?|spiritual|negro spiritual|american folk.*|english folk.*|welsh.*melody|irish.*melody|german.*melody|plainsong|psalm \d+.*|.*psalter.*)$/i;
const LIKELY_PEOPLE = /hymn|composer|songwriter|poet|evangelist|clergy|minister|preacher|musician|singer|lyricist|pastor|bishop|priest|theolog|writer|missionary|music|organist|cantor|educator|author|editor|publisher|teacher/i;

// "Words: Joseph H. Gilmore, 1834-1918; Music: William B. Bradbury, 1816-1868"
// -> [{ name: 'Joseph H. Gilmore', born: 1834, died: 1918 }, ...]
function writers(authors) {
  const people = [];
  for (let part of authors.split(';')) {
    part = part.replace(/\b(All Rights|Used by|©|Copyright|Adm\b|ePraise|Presentation|Arr\.? ©).*$/i, '')
      .replace(/^\s*(words\s*(&|and)\s*music|words|music|lyrics|text|tune|melody|composer|arr(anged)?|harm(onized)?|adapted)\.?\s*(by)?\s*:?\s*(by)?\s*:?\s*/i, '')
      .trim();
    // Split "A, 1800-1870, and B" / "A and B" / "A & B" into people, keeping
    // dates with the name before them.
    const chunks = part.split(/\s*(?:,|\band\b|&)\s*(?=[A-Z])(?!(?:Jr|Sr|II|III|IV)\b)/);
    for (let chunk of chunks) {
      chunk = chunk.replace(/^(des\.?|desc\.?|alt\.?|st\.\s*\d.*|v\.\s*\d.*)\s*/i, '').trim();
      const dates = chunk.match(/\(?\b(1[4-9]\d\d)\s*[-–]\s*(1[5-9]\d\d|20\d\d)?\)?/);
      const name = chunk.replace(/,?\s*\(?\b1[4-9]\d\d\s*[-–]\s*(?:1[5-9]\d\d|20\d\d)?\)?/, '').replace(/[,.;:]+$/, '').trim();
      if (!name || /^\d/.test(name)) {
        // "1834-1918" on its own belongs to the previous name.
        if (dates && people.length && !people.at(-1).born) Object.assign(people.at(-1), { born: Number(dates[1]), died: dates[2] ? Number(dates[2]) : null });
        continue;
      }
      if (name.split(/\s+/).length > 6) continue; // a sentence, not a name
      people.push({ name, born: dates ? Number(dates[1]) : null, died: dates?.[2] ? Number(dates[2]) : null });
    }
  }
  return people;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// At most one request a second; on 429/5xx wait as long as Wikidata asks.
let lastRequest = 0;
async function wikidata(params) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: 'json', maxlag: '5', ...params })}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, lastRequest + 1000 - Date.now()));
    lastRequest = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': AGENT } });
    if (res.ok) return res.json();
    const wait = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
    console.log(`Wikidata said ${res.status}; waiting ${wait}s`);
    await sleep(wait * 1000);
  }
  throw new Error(`Wikidata request failed: ${url}`);
}

const year = (claims, prop) => {
  const t = claims?.[prop]?.[0]?.mainsnak?.datavalue?.value?.time;
  return t ? Number(t.slice(1, 5)) : null;
};

// name -> { born, died, label, description, id } or null (not found)
async function lookUp(name, cache) {
  if (name in cache && !(cache[name]?.born > LATEST_BIRTH)) return cache[name];
  const search = await wikidata({ action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: '7' });
  const candidates = (search.search || []).filter((c) => LIKELY_PEOPLE.test(c.description || ''));
  let found = null;
  if (candidates.length) {
    const ids = candidates.map((c) => c.id).join('|');
    const { entities } = await wikidata({ action: 'wbgetentities', ids, props: 'claims' });
    for (const c of candidates) {
      const claims = entities[c.id]?.claims;
      const human = (claims?.P31 || []).some((x) => x.mainsnak?.datavalue?.value?.id === 'Q5');
      const born = year(claims, 'P569');
      if (human && born && born <= LATEST_BIRTH) {
        found = { id: c.id, label: c.label, description: c.description, born, died: year(claims, 'P570') };
        break;
      }
    }
  }
  cache[name] = found;
  if (Object.keys(cache).length % 20 === 0) await saveCache(cache);
  return found;
}

async function saveCache(cache) {
  await fs.mkdir(path.dirname(CACHE), { recursive: true });
  await fs.writeFile(CACHE, JSON.stringify(cache, null, 1));
}

// Every song here is old, so a Wikidata match born after this is the wrong
// person with the same name (e.g. a modern "John Hughes").
const LATEST_BIRTH = 1920;

const isOld = (p) => (p.died ? p.died <= LAST_PD_YEAR : p.born != null && p.born <= OLD_BIRTH);

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const cache = JSON.parse(await fs.readFile(CACHE, 'utf8').catch(() => '{}'));
  const songs = await Song.find({ source: { $ne: 'contemporary' }, ccliNumber: '' });
  const out = { notice: [], writers: [], lived: [], unknown: [], copyrighted: 0 };

  for (const song of songs) {
    const years = (song.copyright.match(/\b(1[6-9]\d\d|20\d\d)\b/g) || []).map(Number);
    let note = null;
    if (song.copyright) {
      if (years.length && Math.max(...years) <= LAST_PD_YEAR) {
        note = `Strong: copyright ${years.join(', ')} - published before ${LAST_PD_YEAR + 1}.`;
        out.notice.push(`${song.title}: ${note}`);
      } else {
        out.copyrighted++;
        continue;
      }
    } else {
      const people = writers(song.authors);
      const known = [];
      const later = [];
      const missing = [];
      for (const p of people) {
        if (ANONYMOUS.test(p.name)) { known.push(p.name); continue; }
        let info = p.born ? p : null;
        if (!info) info = await lookUp(p.name, cache);
        if (!info) { missing.push(p.name); continue; }
        const when = info.died ? `${p.name} died ${info.died}` : `${p.name} born ${info.born}`;
        if (isOld(info)) known.push(when);
        else later.push(info.died ? `${p.name} lived until ${info.died}` : `${p.name} born ${info.born}`);
      }
      const base = 'No copyright notice on the slides';
      if (people.length && !later.length && !missing.length) {
        note = `Strong: ${base}, and every writer died by ${LAST_PD_YEAR} (${known.join('; ')}).`;
        out.writers.push(`${song.title}: ${known.join('; ')}`);
      } else {
        const why = [];
        if (later.length) why.push(`${later.join('; ')} - public domain only if first published before ${LAST_PD_YEAR + 1}`);
        if (missing.length) why.push(`dates not found for ${missing.join(', ')}`);
        if (!people.length) why.push('no writers credited');
        note = `Check: ${base}, so likely public domain; ${why.join('; ')}.`;
        (later.length ? out.lived : out.unknown).push(`${song.title}: ${why.join('; ')}`);
      }
    }
    if (APPLY && note) {
      song.ccliNumber = PUBLIC_DOMAIN;
      song.ccliNote = note;
      song.verified.delete('ccliNumber');
      await song.save();
    }
  }
  await saveCache(cache);

  const report = [
    `Public domain suggestions ${new Date().toISOString()} (${APPLY ? 'applied' : 'dry run'}) - cut-off: published by ${LAST_PD_YEAR}`,
    `${out.notice.length + out.writers.length + out.lived.length + out.unknown.length} suggested (${out.notice.length + out.writers.length} strong, ${out.lived.length + out.unknown.length} to check); ${out.copyrighted} with a later copyright left for a CCLI number`,
    '', `Strong - copyright notice from ${LAST_PD_YEAR} or earlier (${out.notice.length}):`, ...out.notice.map((l) => `  ${l}`),
    '', `Strong - no notice, every writer died by ${LAST_PD_YEAR} (${out.writers.length}):`, ...out.writers.map((l) => `  ${l}`),
    '', `Check - no notice, a writer lived after ${LAST_PD_YEAR} (${out.lived.length}):`, ...out.lived.map((l) => `  ${l}`),
    '', `Check - no notice, writer dates not found (${out.unknown.length}):`, ...out.unknown.map((l) => `  ${l}`),
  ].join('\n');
  console.log(report);
  const file = path.join(path.dirname(CACHE), `public-domain-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
  await fs.writeFile(file, report);
  console.log(`\nReport saved to ${file}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Failed:', err);
  process.exit(1);
});
