// Every permission a user can hold. Core owns "admin" (global admin:
// everything in every tool, plus Users and Settings); each module adds its
// own via its manifest's `permissions`, registered at startup by server.js.
//
// A permission entry: { key, label, description, implies?, default? }
// - implies: other keys it includes (e.g. directory.admin -> directory.view)
// - default: granted to newly approved registrations

export const ADMIN = 'admin';

const groups = [
  {
    id: 'core',
    name: 'Global',
    permissions: [{
      key: ADMIN,
      label: 'Global admin',
      description: 'Everything in every tool, plus Users and Settings.',
    }],
  },
];

export function registerModulePermissions(mod) {
  if (mod.permissions?.length) groups.push({ id: mod.id, name: mod.name, permissions: mod.permissions });
}

// For the Users page: [{ id, name, permissions: [...] }]
export function permissionGroups() {
  return groups;
}

const allPermissions = () => groups.flatMap((group) => group.permissions);

export function isKnownPermission(key) {
  return allPermissions().some((perm) => perm.key === key);
}

export function defaultPermissions() {
  return allPermissions().filter((perm) => perm.default).map((perm) => perm.key);
}

// What a user can actually do: global admins get every permission; anyone
// else gets what they hold plus whatever those imply.
export function effectivePermissions(held = []) {
  if (held.includes(ADMIN)) return allPermissions().map((perm) => perm.key);
  const result = new Set();
  const add = (key) => {
    if (result.has(key)) return;
    result.add(key);
    allPermissions().find((perm) => perm.key === key)?.implies?.forEach(add);
  };
  held.filter(isKnownPermission).forEach(add);
  return [...result];
}

// Cleans up a permissions list from a request: known keys only, no repeats.
// Returns null if it isn't a list of strings at all.
export function sanitizePermissions(value) {
  if (!Array.isArray(value) || value.some((key) => typeof key !== 'string')) return null;
  return [...new Set(value.filter(isKnownPermission))];
}
