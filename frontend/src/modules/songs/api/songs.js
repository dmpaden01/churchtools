const BASE_URL = '/api/songs';

async function request(url, options = {}, fallback = 'Something went wrong') {
  const res = await fetch(url, options);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || fallback);
  }
  return res.status === 204 ? null : res.json();
}

const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getMeta = () => request(`${BASE_URL}/meta`, {}, 'Failed to load song settings');
export const getKeywords = () => request(`${BASE_URL}/keywords`, {}, 'Failed to load keywords');

export function listSongs({ q = '', filter = 'all', keyword = '' } = {}) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (filter !== 'all') params.set('filter', filter);
  if (keyword) params.set('keyword', keyword);
  return request(`${BASE_URL}?${params}`, {}, 'Failed to load songs');
}

export const getSong = (id) => request(`${BASE_URL}/${id}`, {}, 'Failed to load the song');
export const updateSong = (id, fields) => request(`${BASE_URL}/${id}`, json('PUT', fields), 'Failed to save the song');
export const verifyFields = (id, fields) => request(`${BASE_URL}/${id}/verify`, json('POST', { fields }), 'Failed to verify');
export const unverifyFields = (id, fields) => request(`${BASE_URL}/${id}/unverify`, json('POST', { fields }), 'Failed to update');
export const flagSong = (id, field, note) => request(`${BASE_URL}/${id}/flags`, json('POST', { field, note }), 'Failed to report the problem');
export const resolveFlag = (id, flagId) => request(`${BASE_URL}/${id}/flags/${flagId}`, { method: 'DELETE' }, 'Failed to resolve');
export const deleteSong = (id) => request(`${BASE_URL}/${id}`, { method: 'DELETE' }, 'Failed to delete the song');
export const removeScore = (id) => request(`${BASE_URL}/${id}/score`, { method: 'DELETE' }, 'Failed to remove the full score');

function uploadForm({ slides, score, inBook }) {
  const form = new FormData();
  if (slides) form.append('slides', slides);
  if (score) form.append('score', score);
  if (inBook !== undefined) form.append('inBook', String(inBook));
  return form;
}

export const createSong = (files) => request(BASE_URL, { method: 'POST', body: uploadForm(files) }, 'Failed to add the song');
export const replaceFiles = (id, files) => request(`${BASE_URL}/${id}/files`, { method: 'POST', body: uploadForm(files) }, 'Failed to upload');

export const fileUrl = (song, filename, download = false) => `${BASE_URL}/${song._id}/files/${encodeURIComponent(filename)}${download ? '?download=1' : ''}`;
export const slideImageUrls = (song) => Array.from(
  { length: song.files?.slideCount || 0 },
  (_, i) => fileUrl(song, `${song.files.imagePrefix}-${String(i + 1).padStart(3, '0')}.jpg`),
);
