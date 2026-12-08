import User from '../models/User.js';
import { ADMIN } from '../permissions.js';

// One-time move from the old single `role` field (admin/user) to the
// permissions list, run at startup before the server takes requests.
// Idempotent: only touches accounts that don't have permissions yet.
// - admin -> Global admin
// - everyone else -> Directory: view (what every user could do before)
export async function migrateRolesToPermissions() {
  const users = User.collection;
  const admins = await users.updateMany(
    { permissions: { $exists: false }, role: 'admin' },
    { $set: { permissions: [ADMIN] }, $unset: { role: '' } },
  );
  const others = await users.updateMany(
    { permissions: { $exists: false } },
    { $set: { permissions: ['directory.view'] }, $unset: { role: '' } },
  );
  if (admins.modifiedCount || others.modifiedCount) {
    console.log(`🔑 Moved user roles to permissions: ${admins.modifiedCount} global admin(s), ${others.modifiedCount} directory viewer(s)`);
  }
}
