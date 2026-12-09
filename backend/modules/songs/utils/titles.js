// Turning file names into song titles, and matching titles loosely.

// Trailing name parts that mark which slide set a file is from, not the song.
const SOURCE_TAGS = /[-\s]+(?:full|sfp|sfpe|esfp|pht|pp)$/i;

// "We Bow Down-SFP.ppt" -> "We Bow Down"
// "A Common Love-W-Opt Descant-SFP.ppt" -> "A Common Love (W-Opt Descant)"
// "In That Home of the Soul-full-sfpe.ppt" -> "In That Home of the Soul"
export function titleFromFilename(filename) {
  let base = filename.replace(/\.[^.]+$/, '')
    .replace(/\s*\(link to incorrect title\)\s*$/i, '')
    // Only widescreen slides are used, so an aspect note isn't a version.
    .replace(/\s*\((?:wide|widescreen|16x9|16:9)\)/i, '')
    .trim();
  let previous;
  do {
    previous = base;
    base = base.replace(SOURCE_TAGS, '').trim();
  } while (base !== previous);
  base = base.replace(/-+$/, '').trim();
  // Anything after the first dash is a variant/arrangement note.
  const dash = base.search(/\s?-\s?/);
  if (dash > 0) {
    const main = base.slice(0, dash).trim();
    const variant = base.slice(dash).replace(/^\s?-\s?/, '').trim();
    if (main && variant) return `${main} (${variant})`;
  }
  return base;
}

// Comparison key: lowercase letters/digits only, so "Tis" = "'Tis" and
// spacing/punctuation differences don't matter.
export function titleKey(title) {
  return title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}
