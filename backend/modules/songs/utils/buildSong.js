// Shared by uploads and the bulk import: converts a slide file and works out
// the song's fields, ready to store.
import { convertSlides } from './converter.js';
import { extractSong } from './extractSong.js';
import { titleFromFilename } from './titles.js';

// -> { fields, images, numberOnSlides }
// `fields` holds what the slides say; callers decide on title/number.
export async function analyzeSlides(buffer, filename) {
  const pages = await convertSlides(buffer, filename);
  if (!pages.length) throw new Error('No slides were found in that file.');
  const extracted = extractSong(pages);
  return {
    fields: {
      title: titleFromFilename(filename),
      lyrics: extracted.lyrics,
      firstLine: extracted.firstLine,
      sections: extracted.sections,
      lowConfidenceWords: extracted.lowConfidenceWords,
      authors: extracted.authors,
      copyright: extracted.copyright,
    },
    numberOnSlides: extracted.numberOnSlides,
    images: pages.map((page) => page.image),
  };
}

// Fields that come from the slides themselves - re-read when an admin
// replaces a song's slide file.
export const SLIDE_FIELDS = ['lyrics', 'firstLine', 'sections', 'lowConfidenceWords', 'authors', 'copyright'];
