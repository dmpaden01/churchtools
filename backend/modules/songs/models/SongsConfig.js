import mongoose from 'mongoose';

// Songs-module settings, one document. serviceItems: the non-song entries
// leaders can add to a list (Greeting, Prayer, ...), managed by song admins.
export const DEFAULT_SERVICE_ITEMS = ['Greeting', 'Prayer', 'Communion', 'Sermon', 'Closing', 'Announcements'];

const songsConfigSchema = new mongoose.Schema({
  _id: { type: String },
  serviceItems: { type: [String], default: undefined },
  // The kids' sheet (Google Slides) - see utils/kidsSheet.js.
  kidsSheet: {
    refreshToken: { type: String }, // encrypted (utils/google.js)
    email: { type: String }, // the connected Google account
    templateId: { type: String },
    templateName: { type: String },
    folderId: { type: String },
    folderName: { type: String },
    recipients: { type: [String], default: undefined },
    listName: { type: String },
  },
});

const SongsConfig = mongoose.model('SongsConfig', songsConfigSchema);
export default SongsConfig;

export async function getServiceItems() {
  const config = await SongsConfig.findById('singleton').lean();
  return config?.serviceItems ?? DEFAULT_SERVICE_ITEMS;
}

export async function setServiceItems(items) {
  await SongsConfig.findByIdAndUpdate('singleton', { _id: 'singleton', serviceItems: items }, { upsert: true });
}
