import { ADMIN, impliedBy } from '../utils/permissions';
import './PermissionPicker.css';

// Tick boxes for a user's permissions, grouped by tool. Global admin covers
// everything, and a permission that includes another (Admin includes View)
// shows that one ticked and locked. The underlying choices are kept, so
// unticking Global admin brings back whatever was ticked before.
export default function PermissionPicker({ groups, value, onChange, lockAdmin = false, disabled = false }) {
  const isAdmin = value.includes(ADMIN);
  const implied = impliedBy(groups, value);

  const toggle = (key) => {
    onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  };

  return (
    <div className="permission-picker">
      {groups.map((group) => (
        <fieldset key={group.id} className="permission-group">
          <legend>{group.name}</legend>
          {group.permissions.map((perm) => {
            const isAdminBox = perm.key === ADMIN;
            const coveredByAdmin = !isAdminBox && isAdmin;
            const coveredByOther = !isAdminBox && implied.has(perm.key);
            const locked = (isAdminBox && lockAdmin && isAdmin) || coveredByAdmin || coveredByOther;
            const checked = value.includes(perm.key) || coveredByAdmin || coveredByOther;
            let note = perm.description;
            if (isAdminBox && lockAdmin && isAdmin) note = 'You can’t remove this from your own account.';
            else if (coveredByAdmin) note = 'Included with Global admin.';
            else if (coveredByOther) note = 'Included with a permission above.';
            return (
              <label key={perm.key} className={`permission-option${locked ? ' is-locked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled || locked}
                  onChange={() => toggle(perm.key)}
                />
                <span>
                  <span className="permission-label">{perm.label}</span>
                  <span className="permission-description">{note}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
