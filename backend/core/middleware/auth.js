import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { effectivePermissions } from '../permissions.js';

export const AUTH_COOKIE = 'directory_token';

// The cookie only proves who you are; what you may do is read from the
// database on every request, so permission changes (or a deleted/blocked
// account) take effect immediately rather than when the 7-day token expires.
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return res.status(401).json({ error: 'Not signed in.' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }

  try {
    const user = await User.findById(payload.sub).select('username firstName lastName permissions status').lean();
    // Older accounts (e.g. the original seeded admin) have no status stored;
    // like the schema default, missing means active.
    if (!user || (user.status ?? 'active') !== 'active') {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }
    req.user = {
      id: user._id.toString(),
      username: user.username,
      // For "verified by ..." style records; falls back to the username.
      name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username,
      permissions: effectivePermissions(user.permissions),
    };
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

export function hasPermission(req, key) {
  return Boolean(req.user?.permissions.includes(key));
}

// Use after requireAuth.
export function requirePermission(key) {
  return (req, res, next) => {
    if (!hasPermission(req, key)) {
      return res.status(403).json({ error: 'You do not have permission to do that.' });
    }
    next();
  };
}

// Use after requireAuth: passes if the user has at least one of the keys.
export function requireAnyPermission(keys) {
  return (req, res, next) => {
    if (!keys.some((key) => hasPermission(req, key))) {
      return res.status(403).json({ error: 'You do not have permission to do that.' });
    }
    next();
  };
}

// Gates the public /wall kiosk display (see modules/directory/routes/wall.js) - a shared secret
// passed as ?key=... instead of a per-user login, since the display has no
// signed-in user of its own. Not a substitute for real auth on its own; it's
// meant to be paired with network-level restrictions on who can reach /wall.
export function requireWallKey(req, res, next) {
  const expected = process.env.WALL_API_KEY;
  if (!expected || req.query.key !== expected) {
    return res.status(401).json({ error: 'Invalid or missing key.' });
  }
  next();
}
