import { useState } from 'react';
import { updateUser, updateUserPermissions, sendPasswordResetEmail } from '../api/users';
import ResetPasswordForm from './ResetPasswordForm';
import PermissionPicker from './PermissionPicker';

const sameSet = (a, b) => a.length === b.length && a.every((key) => b.includes(key));

// Inline panel a global admin opens by clicking a user: correct their
// email/name, tick their permissions, or reset their password.
export default function EditUserForm({
  user, isSelf, permissionGroups, onSaved, onPasswordReset, onResetEmailSent, onCancel,
}) {
  const [username, setUsername] = useState(user.username);
  const [permissions, setPermissions] = useState(user.permissions || []);
  const [firstName, setFirstName] = useState(user.firstName || '');
  const [lastName, setLastName] = useState(user.lastName || '');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      // Only send what changed, so permissions can be adjusted on older
      // accounts that have no name on file (names are required when saved).
      const detailsChanged = username !== user.username
        || firstName !== (user.firstName || '')
        || lastName !== (user.lastName || '');
      if (detailsChanged) await updateUser(user._id, { username, firstName, lastName });
      if (!sameSet(permissions, user.permissions || [])) {
        await updateUserPermissions(user._id, permissions);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const handleSendReset = async () => {
    if (!window.confirm(`Email a password reset link to ${user.username}?`)) return;
    setError(null);
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(user._id);
      onResetEmailSent();
    } catch (err) {
      setError(err.message);
      setSendingReset(false);
    }
  };

  const busy = saving || sendingReset;

  return (
    <div className="edit-user-panel">
      <form className="edit-user-form" onSubmit={handleSubmit}>
        {error && <div className="form-error">{error}</div>}
        <div className="field-group">
          <label>First Name *</label>
          <input
            type="text"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            autoFocus
            required={Boolean(user.firstName)}
          />
        </div>
        <div className="field-group">
          <label>Last Name *</label>
          <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} required={Boolean(user.lastName)} />
        </div>
        <div className="field-group">
          <label>Email Address *</label>
          <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        {permissionGroups && (
          <div className="field-group">
            <label>Permissions</label>
            <PermissionPicker
              groups={permissionGroups}
              value={permissions}
              onChange={setPermissions}
              lockAdmin={isSelf}
              disabled={busy}
            />
          </div>
        )}
        <div className="edit-user-form-actions">
          <button type="submit" className="primary-btn" disabled={busy}>
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>
        </div>
        {!showResetPassword && (
          <div className="edit-user-form-actions">
            {user.status === 'active' && (
              <button type="button" onClick={handleSendReset} disabled={busy}>
                {sendingReset ? 'Sending...' : 'Send Password Reset Email'}
              </button>
            )}
            <button type="button" onClick={() => setShowResetPassword(true)} disabled={busy}>
              Set Password Manually
            </button>
          </div>
        )}
      </form>

      {showResetPassword && (
        <ResetPasswordForm
          userId={user._id}
          onCancel={() => setShowResetPassword(false)}
          onDone={onPasswordReset}
        />
      )}
    </div>
  );
}
