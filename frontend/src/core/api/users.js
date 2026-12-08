const BASE_URL = '/api/users';

export async function listUsers() {
  const res = await fetch(BASE_URL);
  if (!res.ok) throw new Error('Failed to load users');
  return res.json();
}

// { groups: [{ id, name, permissions: [{ key, label, description, implies? }] }], defaults: [keys] }
export async function listPermissions() {
  const res = await fetch(`${BASE_URL}/permissions`);
  if (!res.ok) throw new Error('Failed to load permissions');
  return res.json();
}

export async function createUser({ username, password, permissions, firstName, lastName }) {
  const res = await fetch(BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, permissions, firstName, lastName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create user');
  }
  return res.json();
}

export async function updateUser(id, { username, firstName, lastName }) {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, firstName, lastName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update user');
  }
  return res.json();
}

export async function sendPasswordResetEmail(id) {
  const res = await fetch(`${BASE_URL}/${id}/send-password-reset`, { method: 'POST' });
  if (!res.ok && res.status !== 204) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to send password reset email');
  }
}

export async function resetUserPassword(id, newPassword) {
  const res = await fetch(`${BASE_URL}/${id}/password`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newPassword }),
  });
  if (!res.ok && res.status !== 204) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to reset password');
  }
}

export async function approveUser(id) {
  const res = await fetch(`${BASE_URL}/${id}/approve`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to approve user');
  }
  return res.json();
}

export async function denyUser(id) {
  const res = await fetch(`${BASE_URL}/${id}/deny`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to deny user');
  }
  return res.json();
}

export async function updateUserPermissions(id, permissions) {
  const res = await fetch(`${BASE_URL}/${id}/permissions`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ permissions }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update permissions');
  }
  return res.json();
}

export async function deleteUser(id) {
  const res = await fetch(`${BASE_URL}/${id}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 204) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to delete user');
  }
}
