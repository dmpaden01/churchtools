import express from 'express';
import crypto from 'crypto';
import SongsConfig from '../models/SongsConfig.js';
import { requirePermission } from '../../../core/middleware/auth.js';
import { googleConfigured, authUrl, exchangeCode, encrypt, revoke, forgetAccessToken, google, idFromLink } from '../utils/google.js';
import { kidsSheetConfig, templateMarkers } from '../utils/kidsSheet.js';

// /api/google - connecting the church's Google account and the kids'
// sheet settings (song admins).
const router = express.Router();
router.use(requirePermission('songs.admin'));

const STATE_COOKIE = 'google_oauth_state';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const save = (fields) => SongsConfig.findByIdAndUpdate('singleton', { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`kidsSheet.${k}`, v])) }, { upsert: true });

async function status() {
  const c = await kidsSheetConfig();
  return {
    configured: googleConfigured(),
    connected: Boolean(c.refreshToken),
    email: c.email || null,
    template: c.templateId ? { id: c.templateId, name: c.templateName, url: `https://docs.google.com/presentation/d/${c.templateId}/edit` } : null,
    folder: c.folderId ? { id: c.folderId, name: c.folderName, url: `https://drive.google.com/drive/folders/${c.folderId}` } : null,
    recipients: c.recipients || [],
    listName: c.listName || 'Sunday AM',
  };
}

router.get('/status', async (req, res) => res.json(await status()));

// Browser navigation: off to Google's consent screen, back to /callback.
router.get('/connect', (req, res) => {
  if (!googleConfigured()) return res.status(400).send('Google is not set up on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https', maxAge: 10 * 60 * 1000 });
  res.redirect(authUrl(state));
});

router.get('/callback', async (req, res) => {
  const back = (result) => res.redirect(`/songs/setup?google=${encodeURIComponent(result)}`);
  const expected = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE);
  if (req.query.error) return back(req.query.error === 'access_denied' ? 'cancelled' : `error:${req.query.error}`);
  if (!expected || req.query.state !== expected) return back('error:The sign-in took too long or came from another tab. Try again.');
  try {
    const { refreshToken, email } = await exchangeCode(req.query.code);
    await revoke(); // drop any previously connected account
    forgetAccessToken();
    await save({ refreshToken: encrypt(refreshToken), email });
    back('connected');
  } catch (err) {
    back(`error:${err.message}`);
  }
});

router.post('/disconnect', async (req, res) => {
  await revoke();
  await SongsConfig.findByIdAndUpdate('singleton', { $unset: { 'kidsSheet.refreshToken': 1, 'kidsSheet.email': 1 } });
  res.json(await status());
});

// PUT /settings { template, folder, recipients, listName } - template and
// folder as Google links (or ids); checked against Google before saving.
router.put('/settings', async (req, res) => {
  const { template, folder, recipients = [], listName } = req.body;
  const update = {};
  try {
    if (template !== undefined) {
      const id = idFromLink(template);
      if (!id) return res.status(400).json({ error: 'Paste the link to the Google Slides template.' });
      const file = await google(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType&supportsAllDrives=true`);
      if (file.mimeType !== 'application/vnd.google-apps.presentation') return res.status(400).json({ error: `"${file.name}" isn't a Google Slides file.` });
      const markers = await templateMarkers(id);
      if (!markers.SONGS) return res.status(400).json({ error: `"${file.name}" has no {{SONGS}} box. Type {{SONGS}} (two braces each side) in the box where the songs go.` });
      Object.assign(update, { templateId: id, templateName: file.name });
    }
    if (folder !== undefined) {
      const id = idFromLink(folder);
      if (!id) return res.status(400).json({ error: 'Paste the link to the Google Drive folder.' });
      const file = await google(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType&supportsAllDrives=true`);
      if (file.mimeType !== 'application/vnd.google-apps.folder') return res.status(400).json({ error: `"${file.name}" isn't a folder.` });
      Object.assign(update, { folderId: id, folderName: file.name });
    }
  } catch (err) {
    return res.status(400).json({ error: err.status === 404 ? `Google can't find that file or folder for ${(await kidsSheetConfig()).email || 'the connected account'}. Check the link, and that the account can open it.` : err.message });
  }
  const emails = (Array.isArray(recipients) ? recipients : String(recipients).split(/[,;\s]+/)).map((e) => e.trim()).filter(Boolean);
  const bad = emails.find((e) => !EMAIL_RE.test(e));
  if (bad) return res.status(400).json({ error: `"${bad}" isn't an email address.` });
  update.recipients = [...new Set(emails)];
  if (listName !== undefined) update.listName = String(listName).trim() || 'Sunday AM';
  await save(update);
  res.json(await status());
});

export default router;
