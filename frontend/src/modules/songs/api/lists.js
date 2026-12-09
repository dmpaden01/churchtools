const BASE = '/api/song-lists';

async function request(url, options = {}, fallback = 'Something went wrong') {
  const res = await fetch(url, options);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || fallback);
    error.status = res.status;
    throw error;
  }
  return res.status === 204 ? null : res.json();
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const listLists = () => request(BASE, {}, 'Failed to load song lists');
export const listNames = () => request(`${BASE}/names`, {}, 'Failed to load list names');
export const getList = (id) => request(`${BASE}/${id}`, {}, 'Failed to load the list');
// keepalive lets a save finish even as the page is being closed.
export const createList = (date, name, { keepalive = false } = {}) => request(BASE, { ...json('POST', { date, name }), keepalive }, 'Failed to create the list');
export const saveList = (id, body, { keepalive = false } = {}) => request(`${BASE}/${id}`, { ...json('PUT', body), keepalive }, 'Failed to save the list');
export const publishList = (id) => request(`${BASE}/${id}/publish`, { method: 'POST' }, 'Failed to publish the list');
export const deleteList = (id) => request(`${BASE}/${id}`, { method: 'DELETE' }, 'Failed to delete the list');

export const getServiceItems = () => request('/api/songs/service-items', {}, 'Failed to load service items');
export const saveServiceItems = (items) => request('/api/songs/service-items', json('PUT', { items }), 'Failed to save service items');
export const keywordCounts = () => request('/api/songs/keywords?counts=1', {}, 'Failed to load keywords');
export const renameKeyword = (from, to) => request('/api/songs/keywords/rename', json('POST', { from, to }), 'Failed to rename');
export const deleteKeyword = (keyword) => request(`/api/songs/keywords/${encodeURIComponent(keyword)}`, { method: 'DELETE' }, 'Failed to delete');

// "2026-12-13" -> "12/13/26"
export function shortDate(date) {
  if (!date) return '';
  const [y, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}/${y.slice(2)}`;
}
export const listTitle = (list) => `${shortDate(list.date)} – ${list.name || 'Untitled'}`;

// The coming Sunday (today, if it's Sunday), as YYYY-MM-DD in local time.
export function nextSunday() {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
