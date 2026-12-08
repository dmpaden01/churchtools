import express from 'express';
import { PDFParse } from 'pdf-parse';
import Family from '../models/Family.js';
import upload from '../../../core/middleware/upload.js';
import uploadPdf from '../middleware/uploadPdf.js';
import { hasPermission, requirePermission } from '../../../core/middleware/auth.js';
import { savePhoto, deletePhoto, photoAbsolutePath } from '../../../core/utils/photoStorage.js';
import {
  parseDirectoryPdf,
  flagExistingMatches,
  buildPhotoMatchEntries,
  attachPhotos,
  stripInternalFields,
  isDraftIdenticalToFamily,
} from '../utils/parseDirectoryPdf.js';
import { matchImagesToFamilies } from '../utils/pdfPhotoMatcher.js';
import { normalizeAnniversary } from '../utils/anniversary.js';
import { normalizeBirthday } from '../utils/birthday.js';
import { buildVCard } from '../utils/vcard.js';
import { stripYear } from '../utils/monthDayYear.js';
import { syncGeocodes } from '../utils/geocoder.js';

const router = express.Router();

function findFile(files, fieldname) {
  return files.find((f) => f.fieldname === fieldname);
}

async function toPhoto(file) {
  if (!file) return undefined;
  const filename = await savePhoto(file.buffer, file.mimetype);
  return { filename, contentType: file.mimetype };
}

// Every photo filename currently referenced by a family document (its own
// plus each individual's), used to work out which files on disk are no
// longer referenced after a save and can be deleted.
function collectPhotoFilenames(family) {
  const filenames = [];
  if (family?.photo?.filename) filenames.push(family.photo.filename);
  (family?.individuals || []).forEach((ind) => {
    if (ind?.photo?.filename) filenames.push(ind.photo.filename);
  });
  return filenames;
}

async function deleteUnreferencedPhotos(beforeFilenames, afterFilenames) {
  const kept = new Set(afterFilenames);
  await Promise.all(beforeFilenames.filter((f) => !kept.has(f)).map(deletePhoto));
}

// Build the individuals array for save, handling new/removed/kept photos.
async function buildIndividuals(rawIndividuals, existingIndividuals, files) {
  return Promise.all(rawIndividuals.map(async (raw, index) => {
    const existing = existingIndividuals?.[index];
    let photo = existing?.photo || undefined;

    if (raw.removePhoto) photo = undefined;

    if (raw._photoField) {
      const file = findFile(files, raw._photoField);
      if (file) photo = await toPhoto(file);
    }

    return {
      role: raw.role,
      firstName: raw.firstName,
      lastName: raw.lastName,
      suffix: raw.suffix || undefined,
      roleStatus: raw.roleStatus || undefined,
      cellPhone: raw.cellPhone || undefined,
      email: raw.email || undefined,
      birthday: normalizeBirthday(raw.birthday),
      photo,
    };
  }));
}

// Pulls the import-review notes/highlights out of a save payload, if the
// client supplied them (only the bulk "Accept All Changes" import path does).
// A normal save - whether a brand-new family, a manual edit, or one-at-a-time
// import review - never includes these, so saving through the regular form
// always clears whatever was persisted from an earlier bulk import.
function reviewFieldsFromPayload(payload) {
  return {
    reviewNotes: Array.isArray(payload.reviewNotes) && payload.reviewNotes.length > 0
      ? payload.reviewNotes
      : undefined,
    reviewChangedFields: payload.reviewChangedFields && typeof payload.reviewChangedFields === 'object'
      ? payload.reviewChangedFields
      : undefined,
  };
}

// Fields searched by default: the family name plus every individual's first/last name.
const DEFAULT_SEARCH_FIELDS = ['familyName', 'individuals.firstName', 'individuals.lastName'];

// Every remaining free-text field, searched only when the caller asks for
// allFields=true (address/contact info isn't something most searches want).
const ALL_SEARCH_FIELDS = [
  ...DEFAULT_SEARCH_FIELDS,
  'address',
  'aptSuite',
  'city',
  'state',
  'zipCode',
  'homePhone',
  'anniversary',
  'individuals.suffix',
  'individuals.roleStatus',
  'individuals.cellPhone',
  'individuals.email',
  'individuals.birthday',
];

// Fields stored as "MM/DD[/YYYY]" whose year only admins get to see.
const YEAR_FIELDS = ['anniversary', 'individuals.birthday'];

// Directory admins (and global admins) see birth/anniversary years and
// review details; everyone else gets them stripped.
function isAdmin(req) {
  return hasPermission(req, 'directory.admin');
}

// Plain-object copy of a family with birthday/anniversary years removed, for
// non-admin responses (issue #16) - done here rather than in the UI so the
// year never reaches a non-admin's browser at all.
function withoutYears(family) {
  const obj = typeof family.toObject === 'function' ? family.toObject() : family;
  return {
    ...obj,
    anniversary: stripYear(obj.anniversary),
    individuals: obj.individuals?.map((ind) => ({ ...ind, birthday: stripYear(ind.birthday) })),
  };
}

// Search condition for one field. For non-admins, year fields are matched
// against just their "MM/DD" part, so searching e.g. "1962" can't be used to
// find out who was born that year.
function searchCondition(field, regex, admin) {
  if (admin || !YEAR_FIELDS.includes(field)) {
    return { [field]: { $regex: regex, $options: 'i' } };
  }
  const monthDay = (path) => ({ $substrCP: [{ $ifNull: [path, ''] }, 0, 5] });
  const matches = (path) => ({ $regexMatch: { input: monthDay(path), regex, options: 'i' } });
  if (field === 'anniversary') return { $expr: matches('$anniversary') };
  return {
    $expr: {
      $anyElementTrue: [{ $map: { input: { $ifNull: ['$individuals', []] }, as: 'ind', in: matches('$$ind.birthday') } }],
    },
  };
}

// GET /api/families?search=...&allFields=true - list families, optionally
// filtered by name (default) or every field (allFields=true).
router.get('/', async (req, res) => {
  try {
    const { search, allFields } = req.query;
    const trimmed = search?.trim();
    const fields = allFields === 'true' ? ALL_SEARCH_FIELDS : DEFAULT_SEARCH_FIELDS;
    const filter = trimmed
      ? { $or: fields.map((field) => searchCondition(field, trimmed, isAdmin(req))) }
      : {};
    const families = await Family.find(filter)
      .sort({ familyName: 1 })
      .select('-address -aptSuite -zipCode -homePhone -anniversary -geo')
      .lean();
    res.json(isAdmin(req) ? families : families.map(withoutYears));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/families/dates - every birthday and anniversary, for the Dates
// page. Years are only included for admins (see withoutYears above).
router.get('/dates', async (req, res) => {
  try {
    const families = await Family.find()
      .select('familyName anniversary individuals.role individuals.firstName individuals.lastName individuals.suffix individuals.birthday')
      .lean();

    const year = (value) => (isAdmin(req) ? value : stripYear(value));
    const dates = [];
    for (const family of families) {
      for (const ind of family.individuals) {
        if (!ind.birthday) continue;
        dates.push({
          type: 'birthday',
          familyId: family._id,
          name: [ind.firstName, ind.lastName, ind.suffix].filter(Boolean).join(' '),
          date: year(ind.birthday),
        });
      }
      if (family.anniversary) {
        const couple = family.individuals.filter((ind) => ind.role !== 'child').map((ind) => ind.firstName);
        dates.push({
          type: 'anniversary',
          familyId: family._id,
          name: `${couple.join(' & ')} ${family.familyName}`.trim(),
          date: year(family.anniversary),
        });
      }
    }
    res.json(dates);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/families/parse-pdf - extract draft families from a legacy directory PDF for review.
// Nothing is saved here; the client reviews/completes each draft and creates it via POST /.
router.post('/parse-pdf', requirePermission('directory.admin'), uploadPdf.single('pdf'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No PDF file was provided.' });
    const parser = new PDFParse({ data: req.file.buffer });
    const textResult = await parser.getText();
    const parsed = parseDirectoryPdf(textResult.text, textResult.pages);
    const existingFamilies = await Family.find({}, 'familyName address').lean();
    let families = flagExistingMatches(parsed, existingFamilies);

    const photoEntries = buildPhotoMatchEntries(families).filter((e) => e.pageNum != null && e.prefix);
    if (photoEntries.length > 0) {
      try {
        const imageMatches = await matchImagesToFamilies(req.file.buffer, photoEntries);
        if (imageMatches.size > 0) {
          const imageResult = await parser.getImage();
          const imagesByName = new Map();
          imageResult.pages.forEach((p) => p.images.forEach((img) => imagesByName.set(img.name, img)));
          families = attachPhotos(families, imageMatches, imagesByName);
        }
      } catch (photoErr) {
        // Photo extraction needs PDF page rendering, which isn't available on every host
        // (see backend/vendor/napi-rs-canvas-stub). Degrade to photo-less drafts rather
        // than failing the whole import.
        families.forEach((f) => f.notes.push('Photos could not be imported from the source PDF on this server.'));
      }
    }

    // Drop drafts that exactly match what's already saved (address, every
    // field, and the photo) - nothing would change if saved, so there's
    // nothing to review.
    const addressMatchIds = [...new Set(
      families.filter((f) => f.existingMatch === 'address').map((f) => f.existingFamilyId),
    )];
    let skippedUpToDateCount = 0;
    if (addressMatchIds.length > 0) {
      const fullExisting = await Family.find({ _id: { $in: addressMatchIds } }).lean();
      const existingById = new Map(fullExisting.map((f) => [String(f._id), f]));
      const before = families.length;
      families = families.filter((f) => {
        if (f.existingMatch !== 'address') return true;
        const existing = existingById.get(f.existingFamilyId);
        return !(existing && isDraftIdenticalToFamily(f, existing));
      });
      skippedUpToDateCount = before - families.length;
    }

    res.json({ families: stripInternalFields(families), skippedUpToDateCount });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/families/:id/photo - the family's own photo
router.get('/:id/photo', async (req, res) => {
  try {
    const family = await Family.findById(req.params.id).select('photo');
    if (!family?.photo?.filename) return res.status(404).end();
    res.set('Content-Type', family.photo.contentType);
    res.set('Cache-Control', 'private, max-age=3600');
    res.sendFile(photoAbsolutePath(family.photo.filename), (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/families/:id/individuals/:index/photo - one individual's photo
router.get('/:id/individuals/:index/photo', async (req, res) => {
  try {
    const family = await Family.findById(req.params.id).select('individuals');
    const individual = family?.individuals?.[req.params.index];
    if (!individual?.photo?.filename) return res.status(404).end();
    res.set('Content-Type', individual.photo.contentType);
    res.set('Cache-Control', 'private, max-age=3600');
    res.sendFile(photoAbsolutePath(individual.photo.filename), (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/families/:id/individuals/:index/vcard - one individual as a vCard.
// Served inline (not as an attachment) so iOS Safari shows its "Create New
// Contact" sheet directly; Android downloads it and opens it in Contacts.
router.get('/:id/individuals/:index/vcard', async (req, res) => {
  try {
    const found = await Family.findById(req.params.id);
    const family = found && (isAdmin(req) ? found : withoutYears(found));
    const individual = family?.individuals?.[req.params.index];
    if (!individual) return res.status(404).end();
    const filename = [individual.firstName, individual.lastName]
      .join('-')
      .replace(/[^A-Za-z0-9-]/g, '') || 'contact';
    res.set('Content-Type', 'text/vcard; charset=utf-8');
    res.set('Content-Disposition', `inline; filename="${filename}.vcf"`);
    res.set('Cache-Control', 'private, no-cache');
    res.send(await buildVCard(family, individual));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/families/:id - full family record
router.get('/:id', async (req, res) => {
  try {
    const family = await Family.findById(req.params.id);
    if (!family) return res.status(404).json({ error: 'Family not found' });
    res.json(isAdmin(req) ? family : withoutYears(family));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/families/:id/complete-review - dismisses needsReview and any
// import-review notes/highlights without touching the family's actual data
// (directory admin only). Lets a reviewer confirm a flagged family looks fine as-is
// from the read-only view, without a full edit-and-save round trip.
router.patch('/:id/complete-review', requirePermission('directory.admin'), async (req, res) => {
  try {
    const family = await Family.findByIdAndUpdate(
      req.params.id,
      { $set: { needsReview: false }, $unset: { reviewNotes: '', reviewChangedFields: '' } },
      { new: true },
    );
    if (!family) return res.status(404).json({ error: 'Family not found' });
    res.json(family);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/families/:id/flag-review - marks a family as needing a
// follow-up check, with an optional note (directory admin only). Lets a reviewer flag
// something noticed in passing (e.g. told in conversation that an address is
// wrong) straight from the read-only view, before the correct info is known
// and without a full edit-and-save round trip.
router.patch('/:id/flag-review', requirePermission('directory.admin'), async (req, res) => {
  try {
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const update = { $set: { needsReview: true } };
    if (note) update.$push = { reviewNotes: note };

    const family = await Family.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!family) return res.status(404).json({ error: 'Family not found' });
    res.json(family);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/families - create a new family (directory admin only)
router.post('/', requirePermission('directory.admin'), upload.any(), async (req, res) => {
  try {
    const payload = JSON.parse(req.body.data || '{}');
    const files = req.files || [];

    const individuals = await buildIndividuals(payload.individuals || [], [], files);
    if (individuals.length === 0 || individuals[0].role !== 'head') {
      return res.status(400).json({ error: 'A head of household is required.' });
    }

    let photo;
    if (payload._photoField) {
      const file = findFile(files, payload._photoField);
      if (file) photo = await toPhoto(file);
    }

    const family = new Family({
      familyName: individuals[0].lastName,
      address: payload.address,
      aptSuite: payload.aptSuite || undefined,
      city: payload.city,
      state: payload.state,
      zipCode: payload.zipCode,
      homePhone: payload.homePhone || undefined,
      anniversary: normalizeAnniversary(payload.anniversary),
      needsReview: Boolean(payload.needsReview),
      ...reviewFieldsFromPayload(payload),
      photo,
      individuals,
    });

    await family.save();
    syncGeocodes(); // locate the new address for the Family Map
    res.status(201).json(family);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/families/:id - update an existing family (directory admin only)
router.put('/:id', requirePermission('directory.admin'), upload.any(), async (req, res) => {
  try {
    const existing = await Family.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Family not found' });

    const beforePhotos = collectPhotoFilenames(existing);

    const payload = JSON.parse(req.body.data || '{}');
    const files = req.files || [];

    const individuals = await buildIndividuals(payload.individuals || [], existing.individuals, files);
    if (individuals.length === 0 || individuals[0].role !== 'head') {
      return res.status(400).json({ error: 'A head of household is required.' });
    }

    let photo = existing.photo;
    if (payload.removeFamilyPhoto) photo = undefined;
    if (payload._photoField) {
      const file = findFile(files, payload._photoField);
      if (file) photo = await toPhoto(file);
    }

    existing.familyName = individuals[0].lastName;
    existing.address = payload.address;
    existing.aptSuite = payload.aptSuite || undefined;
    existing.city = payload.city;
    existing.state = payload.state;
    existing.zipCode = payload.zipCode;
    existing.homePhone = payload.homePhone || undefined;
    existing.anniversary = normalizeAnniversary(payload.anniversary);
    existing.needsReview = Boolean(payload.needsReview);
    const { reviewNotes, reviewChangedFields } = reviewFieldsFromPayload(payload);
    existing.reviewNotes = reviewNotes;
    existing.reviewChangedFields = reviewChangedFields;
    existing.photo = photo;
    existing.individuals = individuals;

    await existing.save();
    await deleteUnreferencedPhotos(beforePhotos, collectPhotoFilenames(existing));
    syncGeocodes(); // re-locate for the Family Map if the address changed
    res.json(existing);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/families/:id (directory admin only)
router.delete('/:id', requirePermission('directory.admin'), async (req, res) => {
  try {
    const family = await Family.findByIdAndDelete(req.params.id);
    if (!family) return res.status(404).json({ error: 'Family not found' });
    await Promise.all(collectPhotoFilenames(family).map(deletePhoto));
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
