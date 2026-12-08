export const ADMIN = 'admin';

// Keys that the held permissions include through `implies`
// (e.g. directory.admin -> directory.view). See backend core/permissions.js.
export function impliedBy(groups, held) {
  const byKey = new Map(groups.flatMap((g) => g.permissions).map((p) => [p.key, p]));
  const implied = new Set();
  const add = (key) => byKey.get(key)?.implies?.forEach((k) => { implied.add(k); add(k); });
  held.forEach(add);
  return implied;
}

// Short summary for the user list, e.g. "Global admin" or
// "Directory: Admin". null when they hold nothing.
export function permissionSummary(groups, held = []) {
  if (held.includes(ADMIN)) return 'Global admin';
  const implied = impliedBy(groups, held);
  const parts = groups.flatMap((group) => group.permissions
    .filter((perm) => perm.key !== ADMIN && held.includes(perm.key) && !implied.has(perm.key))
    .map((perm) => `${group.name}: ${perm.label}`));
  return parts.length ? parts.join(', ') : null;
}
