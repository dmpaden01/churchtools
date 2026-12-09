import mongoose from 'mongoose';
import { VERIFIED_FIELDS, SOURCES } from '../fields.js';

const { Schema } = mongoose;

// Who confirmed a field and when. `by` is null for automatic entries (e.g.
// the import marking "no song number" as correct for songs not in the book).
const verificationSchema = new Schema(
  {
    by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Files live on disk under SONGS_DIR/<song id>/ (see utils/songFiles.js);
// only names and types are stored here.
const fileSchema = new Schema(
  {
    filename: { type: String, required: true },
    originalName: { type: String },
    contentType: { type: String },
    size: { type: Number },
  },
  { _id: false },
);

const flagSchema = new Schema({
  field: { type: String },
  note: { type: String, trim: true },
  by: { type: Schema.Types.ObjectId, ref: 'User' },
  byName: { type: String },
  at: { type: Date, default: Date.now },
});

const songSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    alternateTitles: { type: [String], default: [] },
    songNumber: { type: Number, min: 1, default: null },
    source: { type: String, enum: Object.keys(SOURCES), default: 'contemporary' },

    // Sung order, one section per block: "[Verse 1]\nline\nline\n\n[Chorus]\n...".
    lyrics: { type: String, default: '' },
    firstLine: { type: String, default: '' },
    sections: { type: [String], default: [] },
    // Words OCR was unsure of - underlined while the lyrics are unverified.
    lowConfidenceWords: { type: [String], default: [] },

    authors: { type: String, trim: true, default: '' },
    copyright: { type: String, trim: true, default: '' },
    // A CCLI song number, or "Public domain".
    ccliNumber: { type: String, trim: true, default: '' },
    // Why "Public domain" was suggested (e.g. "No copyright notice; ...
    // died 1918"), shown to whoever verifies it. Cleared once verified.
    ccliNote: { type: String, default: '' },
    key: { type: String, default: '' },
    firstNote: { type: String, default: '' },
    // Octave each pitch button plays: middle (C4-B4) or high (C5-B5).
    keyOctave: { type: String, enum: ['middle', 'high'], default: 'middle' },
    firstNoteOctave: { type: String, enum: ['middle', 'high'], default: 'middle' },
    keywords: { type: [String], default: [] },

    files: {
      slides: { type: fileSchema },
      // Slide pictures: <imagePrefix>-001.jpg ... one per slide.
      imagePrefix: { type: String },
      slideCount: { type: Number, default: 0 },
      score: { type: fileSchema },
    },

    verified: { type: Map, of: verificationSchema, default: {} },
    // How many VERIFIED_FIELDS are still unconfirmed - kept in step on save
    // so lists can filter and count without loading every song's map.
    unverifiedCount: { type: Number, default: VERIFIED_FIELDS.length },
    flags: { type: [flagSchema], default: [] },

    importInfo: {
      sourcePath: { type: String },
      scorePath: { type: String },
      importedAt: { type: Date },
      warnings: { type: [String], default: undefined },
    },
    createdByName: { type: String },
    updatedByName: { type: String },
  },
  { timestamps: true },
);

songSchema.index({ title: 1 });
songSchema.index({ songNumber: 1 });
songSchema.index({ keywords: 1 });
songSchema.index({ 'importInfo.sourcePath': 1 });

songSchema.pre('save', function countUnverified() {
  this.unverifiedCount = VERIFIED_FIELDS.filter((field) => !this.verified?.get(field)).length;
});

export default mongoose.model('Song', songSchema);
