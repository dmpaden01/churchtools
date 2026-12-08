import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { ADMIN, defaultPermissions, permissionGroups, sanitizePermissions } from '../permissions.js';
import { sendApprovalEmail, sendDenialEmail, sendPasswordResetEmail } from '../utils/mailer.js';
import { EMAIL_RE } from '../utils/email.js';

const router = express.Router();

const PASSWORD_SETUP_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
const USER_FIELDS = 'username permissions status firstName lastName createdAt';

router.use(requireAuth, requirePermission(ADMIN));

// GET /api/users/permissions - every permission that can be ticked on the
// Users page, grouped by tool, plus which ones new registrations get.
router.get('/permissions', (req, res) => {
  res.json({ groups: permissionGroups(), defaults: defaultPermissions() });
});

// GET /api/users - list all users, including pending registrations (global admin only)
router.get('/', async (req, res) => {
  try {
    const users = await User.find({}, USER_FIELDS).sort({ username: 1 }).lean();
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users - create a new user directly (global admin only)
router.post('/', async (req, res) => {
  try {
    const { username, password, firstName, lastName } = req.body;
    if (!username || !password || !firstName?.trim() || !lastName?.trim()) {
      return res.status(400).json({ error: 'Username, password, and first and last name are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const permissions = sanitizePermissions(req.body.permissions ?? defaultPermissions());
    if (!permissions) return res.status(400).json({ error: 'Permissions must be a list.' });

    const normalizedUsername = username.trim().toLowerCase();
    const existing = await User.findOne({ username: normalizedUsername });
    if (existing) return res.status(409).json({ error: 'That username is already taken.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      username: normalizedUsername,
      passwordHash,
      permissions,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      status: 'active',
    });
    res.status(201).json({
      _id: user._id,
      username: user.username,
      permissions: user.permissions,
      firstName: user.firstName,
      lastName: user.lastName,
      createdAt: user.createdAt,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/users/:id/approve - approve a pending registration (global admin only)
router.post('/:id/approve', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.status !== 'pending_approval') {
      return res.status(400).json({ error: 'Only registrations awaiting approval can be approved.' });
    }

    const token = crypto.randomBytes(32).toString('hex');

    // Send first: if it fails, leave the user in pending_approval rather than
    // silently marking them active with a setup link they never received.
    await sendApprovalEmail(user.username, user.firstName || '', token);

    user.status = 'active';
    user.passwordSetupToken = token;
    user.passwordSetupTokenExpires = new Date(Date.now() + PASSWORD_SETUP_TTL_MS);
    await user.save();
    res.json({ _id: user._id, username: user.username, status: user.status });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/users/:id/deny - deny a pending registration (global admin only)
router.post('/:id/deny', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.status !== 'pending_approval') {
      return res.status(400).json({ error: 'Only registrations awaiting approval can be denied.' });
    }

    // Send first, same reasoning as approve: don't mark denied if they'll never know why.
    await sendDenialEmail(user.username, user.firstName || '');

    user.status = 'denied';
    user.emailVerifyToken = undefined;
    user.emailVerifyTokenExpires = undefined;
    await user.save();
    res.json({ _id: user._id, username: user.username, status: user.status });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/users/:id/permissions - replace a user's permissions (global admin only)
router.put('/:id/permissions', async (req, res) => {
  try {
    const permissions = sanitizePermissions(req.body.permissions);
    if (!permissions) return res.status(400).json({ error: 'Permissions must be a list.' });
    if (req.params.id === req.user.id && !permissions.includes(ADMIN)) {
      return res.status(400).json({ error: 'You cannot remove your own global admin permission while signed in as it.' });
    }

    const user = await User.findByIdAndUpdate(req.params.id, { permissions }, { new: true, select: USER_FIELDS });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/users/:id - correct a user's email/username and first/last name (global admin only)
router.put('/:id', async (req, res) => {
  try {
    const username = (req.body.username || '').trim().toLowerCase();
    const firstName = (req.body.firstName || '').trim();
    const lastName = (req.body.lastName || '').trim();
    if (!username || !firstName || !lastName) {
      return res.status(400).json({ error: 'Email, first name, and last name are required.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Only validate the format on change, so older non-email usernames (e.g.
    // the seeded admin) can still have their names corrected.
    if (username !== user.username) {
      if (!EMAIL_RE.test(username)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      const existing = await User.findOne({ username });
      if (existing) return res.status(409).json({ error: 'That email address is already in use.' });
    }

    user.username = username;
    user.firstName = firstName;
    user.lastName = lastName;
    await user.save();
    res.json({
      _id: user._id,
      username: user.username,
      permissions: user.permissions,
      status: user.status,
      firstName: user.firstName,
      lastName: user.lastName,
      createdAt: user.createdAt,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/users/:id/send-password-reset - email the user a password reset link (global admin only)
router.post('/:id/send-password-reset', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.status !== 'active') {
      return res.status(400).json({ error: 'Password reset emails can only be sent to active accounts.' });
    }
    if (!EMAIL_RE.test(user.username)) {
      return res.status(400).json({ error: "This user's username isn't an email address." });
    }

    const token = crypto.randomBytes(32).toString('hex');

    // Send first, same reasoning as approve: don't invalidate an existing
    // setup link in favor of one that never arrived.
    await sendPasswordResetEmail(user.username, user.firstName, token, '48 hours');

    user.passwordSetupToken = token;
    user.passwordSetupTokenExpires = new Date(Date.now() + PASSWORD_SETUP_TTL_MS);
    user.passwordResetSentAt = new Date();
    await user.save();
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/users/:id/password - reset another user's password (admin only, no current password needed)
router.put('/:id/password', async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/users/:id - remove a user (admin only, cannot delete yourself)
router.delete('/:id', async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account while signed in as it.' });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
