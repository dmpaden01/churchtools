import mongoose from 'mongoose';

// Songs-module settings, one document. serviceItems: the non-song entries
// leaders can add to a list (Greeting, Prayer, ...), managed by song admins.
export const DEFAULT_SERVICE_ITEMS = ['Greeting', 'Prayer', 'Communion', 'Sermon', 'Closing', 'Announcements'];

const songsConfigSchema = new mongoose.Schema({
  _id: { type: String },
  serviceItems: { type: [String], default: undefined },
});

const SongsConfig = mongoose.model('SongsConfig', songsConfigSchema);

export async function getServiceItems() {
  const config = await SongsConfig.findById('singleton').lean();
  return config?.serviceItems ?? DEFAULT_SERVICE_ITEMS;
}

export async function setServiceItems(items) {
  await SongsConfig.findByIdAndUpdate('singleton', { _id: 'singleton', serviceItems: items }, { upsert: true });
}
