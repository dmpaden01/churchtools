async function request(url, options = {}, fallback = 'Something went wrong') {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || fallback), { data });
  return data;
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getGoogleStatus = () => request('/api/google/status', {}, 'Failed to load the Google settings');
export const saveKidsSheetSettings = (body) => request('/api/google/settings', json('PUT', body), 'Failed to save');
export const disconnectGoogle = () => request('/api/google/disconnect', { method: 'POST' }, 'Failed to disconnect');
export const remakeKidsSheet = (listId, { fresh = false } = {}) => request(`/api/song-lists/${listId}/kids-sheet`, json('POST', { fresh }), "Failed to make the kids' sheet");
