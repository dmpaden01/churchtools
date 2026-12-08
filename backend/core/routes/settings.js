import express from 'express';
import Setting, { SINGLETON_ID } from '../models/Setting.js';
import upload from '../middleware/upload.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { ADMIN } from '../permissions.js';
import { generateFaviconBuffer } from '../utils/generateFavicon.js';
import { savePhoto, deletePhoto, photoAbsolutePath } from '../utils/photoStorage.js';
import { gitVersion } from '../utils/gitVersion.js';

const router = express.Router();

function servePhoto(photo, res) {
  if (!photo?.filename) return res.status(404).end();
  res.set('Content-Type', photo.contentType);
  res.set('Cache-Control', 'no-cache');
  res.sendFile(photoAbsolutePath(photo.filename), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
}

// GET /api/settings/logo - the original full-size uploaded image (public: not
// sensitive, and may be displayed as site branding before login).
router.get('/logo', async (req, res) => {
  try {
    const settings = await Setting.findById(SINGLETON_ID).select('logo');
    servePhoto(settings?.logo, res);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/settings/favicon - the auto-generated 50x50 version (public: the
// browser needs this before anyone signs in, e.g. for the login page's tab icon).
router.get('/favicon', async (req, res) => {
  try {
    const settings = await Setting.findById(SINGLETON_ID).select('favicon');
    servePhoto(settings?.favicon, res);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/settings/logo - upload a new site logo (admin only). Stores the
// original as-is and derives+stores the 50x50 favicon from it in one step.
router.put('/logo', requireAuth, requirePermission(ADMIN), upload.single('logo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image file was provided.' });

    const previous = await Setting.findById(SINGLETON_ID).select('logo favicon');
    const faviconBuffer = await generateFaviconBuffer(req.file.buffer);

    const logoFilename = await savePhoto(req.file.buffer, req.file.mimetype);
    const faviconFilename = await savePhoto(faviconBuffer.data, faviconBuffer.contentType);

    await Setting.findByIdAndUpdate(
      SINGLETON_ID,
      {
        _id: SINGLETON_ID,
        logo: { filename: logoFilename, contentType: req.file.mimetype },
        favicon: { filename: faviconFilename, contentType: faviconBuffer.contentType },
      },
      { upsert: true },
    );

    await Promise.all([deletePhoto(previous?.logo?.filename), deletePhoto(previous?.favicon?.filename)]);
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/settings/logo - revert to the built-in default (admin only)
router.delete('/logo', requireAuth, requirePermission(ADMIN), async (req, res) => {
  try {
    const previous = await Setting.findByIdAndUpdate(SINGLETON_ID, { $unset: { logo: '', favicon: '' } });
    await Promise.all([deletePhoto(previous?.logo?.filename), deletePhoto(previous?.favicon?.filename)]);
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/settings/version - public: branch/tag + short commit hash, shown
// in the footer on every page (see gitVersion.js for where this comes from).
router.get('/version', (req, res) => {
  res.json(gitVersion);
});

// GET /api/settings/site-name - public: the church's name, shown as the
// title on every page including sign-in (before anyone is signed in).
router.get('/site-name', async (req, res) => {
  try {
    const settings = await Setting.findById(SINGLETON_ID).select('siteName');
    res.json({ siteName: settings?.siteName || null });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/settings/site-name (admin only) - blank clears it back to unset.
router.put('/site-name', requireAuth, requirePermission(ADMIN), async (req, res) => {
  try {
    const siteName = typeof req.body.siteName === 'string' ? req.body.siteName.trim() : '';
    if (siteName) {
      await Setting.findByIdAndUpdate(SINGLETON_ID, { _id: SINGLETON_ID, siteName }, { upsert: true });
    } else {
      await Setting.findByIdAndUpdate(SINGLETON_ID, { $unset: { siteName: '' } });
    }
    res.json({ siteName: siteName || null });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/settings/church-name - public: read by the /wall kiosk display
// (which has no signed-in user) to show in place of the default title.
router.get('/church-name', async (req, res) => {
  try {
    const settings = await Setting.findById(SINGLETON_ID).select('churchName');
    res.json({ churchName: settings?.churchName || null });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/settings/church-name (admin only) - blank clears it back to unset.
router.put('/church-name', requireAuth, requirePermission(ADMIN), async (req, res) => {
  try {
    const churchName = typeof req.body.churchName === 'string' ? req.body.churchName.trim() : '';
    if (churchName) {
      await Setting.findByIdAndUpdate(SINGLETON_ID, { _id: SINGLETON_ID, churchName }, { upsert: true });
    } else {
      await Setting.findByIdAndUpdate(SINGLETON_ID, { $unset: { churchName: '' } });
    }
    res.json({ churchName: churchName || null });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
