import mongoose from 'mongoose';

const { Schema } = mongoose;

// One entry in a list: a song, or a service item like "Prayer" (no song).
const itemSchema = new Schema({
  kind: { type: String, enum: ['song', 'item'], required: true },
  song: { type: Schema.Types.ObjectId, ref: 'Song' },
  label: { type: String, trim: true }, // service item name
  note: { type: String, trim: true, default: '' },
});

// What was published, frozen: statistics and the slides builders always
// use this, never a half-edited list. Song titles/numbers are copied so a
// later rename or delete doesn't change history.
const publishedItemSchema = new Schema({
  kind: { type: String, enum: ['song', 'item'], required: true },
  song: { type: Schema.Types.ObjectId, ref: 'Song' },
  title: { type: String },
  songNumber: { type: Number },
  label: { type: String },
  note: { type: String },
}, { _id: false });

const songListSchema = new Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // YYYY-MM-DD
    name: { type: String, trim: true, default: 'Sunday AM' },
    items: { type: [itemSchema], default: [] },

    published: {
      at: { type: Date },
      byName: { type: String },
      date: { type: String },
      name: { type: String },
      items: { type: [publishedItemSchema], default: undefined },
    },

    // The kids' sheet made from the published list (Sunday AM only).
    kidsSheet: {
      fileId: { type: String },
      url: { type: String },
      name: { type: String },
      boxes: { type: Schema.Types.Mixed }, // marker -> box id in the file
      updatedAt: { type: Date },
      error: { type: String },
    },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String },
    updatedByName: { type: String },
  },
  { timestamps: true },
);

songListSchema.index({ date: -1 });
songListSchema.index({ 'published.items.song': 1 });

export default mongoose.model('SongList', songListSchema);
