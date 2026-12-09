// Shared definitions for song fields: which are verified, who may edit what,
// and the allowed values for key / first note / collection.

// Shown amber until a song leader or admin confirms (or edits) them.
export const VERIFIED_FIELDS = ['title', 'songNumber', 'authors', 'copyright', 'lyrics', 'key', 'firstNote', 'ccliNumber'];

export const FIELD_LABELS = {
  title: 'Title',
  songNumber: 'Song number',
  authors: 'Authors',
  copyright: 'Copyright',
  lyrics: 'Lyrics',
  key: 'Key',
  firstNote: 'First note',
  ccliNumber: 'CCLI number',
};

// Song leaders can edit these; song admins can edit everything.
export const LEADER_FIELDS = ['lyrics', 'key', 'keyOctave', 'firstNote', 'firstNoteOctave', 'keywords'];
export const ADMIN_FIELDS = [
  'title', 'alternateTitles', 'songNumber', 'source', 'authors', 'copyright', 'ccliNumber', ...LEADER_FIELDS,
];

// The CCLI number field's value for songs that are out of copyright.
export const PUBLIC_DOMAIN = 'Public domain';

const NOTE_NAMES = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
export const FIRST_NOTES = NOTE_NAMES;
// Which octave each pitch button plays (key note and first note are set
// separately): middle = from middle C up, high = an octave above.
export const PITCH_OCTAVES = ['middle', 'high'];
export const KEYS = [...NOTE_NAMES, ...NOTE_NAMES.map((n) => `${n}m`)];

// Where a song came from. Only Songs of Faith & Praise songs carry a song
// number - numbers on other slides may not match the church's book.
// Arrangements from other publishers are marked in the title instead, e.g.
// "Oceans (Acappella)" - the plain titles are Taylor Publications' versions.
export const SOURCES = {
  sfp: 'Songs of Faith & Praise',
  traditional: 'Traditional',
  contemporary: 'Contemporary',
};
