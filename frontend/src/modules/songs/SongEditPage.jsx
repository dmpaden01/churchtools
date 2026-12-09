import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  getSong, updateSong, replaceFiles, removeScore, deleteSong,
} from './api/songs';

const toList = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);

// Song admins: the things that aren't one-field edits on the song page -
// other titles, collection, replacing files, deleting the song.
export default function SongEditPage() {
  const { id } = useParams();
  const { meta } = useOutletContext();
  const navigate = useNavigate();
  const [song, setSong] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState({ slides: null, score: null });
  const [uploading, setUploading] = useState(false);

  const load = (s) => {
    setSong(s);
    setForm({
      title: s.title,
      alternateTitles: (s.alternateTitles || []).join(', '),
      songNumber: s.songNumber ?? '',
      source: s.source,
      authors: s.authors || '',
      copyright: s.copyright || '',
      ccliNumber: s.ccliNumber || '',
      key: s.key || '',
      firstNote: s.firstNote || '',
      keywords: (s.keywords || []).join(', '),
      lyrics: s.lyrics || '',
    });
  };

  useEffect(() => {
    getSong(id).then(load).catch((err) => setError(err.message));
  }, [id]);

  if (!meta.canAdmin) return <Navigate to={`/songs/${id}`} replace />;
  if (error && !song) return <div className="form-error">{error}</div>;
  if (!form) return <p className="family-search-status">Loading...</p>;

  const set = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = { alternateTitles: toList(form.alternateTitles), source: form.source };
    try {
      await updateSong(song._id, body);
      navigate(`/songs/${song._id}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const handleUpload = async () => {
    setUploading(true);
    setError(null);
    try {
      load(await replaceFiles(song._id, files));
      setFiles({ slides: null, score: null });
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="song-edit-page">
      <h2>Manage: {song.title}</h2>
      {error && <div className="form-error">{error}</div>}

      <form onSubmit={handleSave} className="song-edit-form">
        <div className="field-group">
          <label htmlFor="alt">Other titles <span className="field-hint">(comma separated - also found by search)</span></label>
          <input id="alt" value={form.alternateTitles} onChange={set('alternateTitles')} />
        </div>
        <div className="field-group">
          <label htmlFor="source">Collection</label>
          <select id="source" value={form.source} onChange={set('source')}>
            {Object.entries(meta.sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="form-actions">
          <button type="submit" className="primary-btn" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          <button type="button" onClick={() => navigate(`/songs/${song._id}`)} disabled={saving}>Cancel</button>
        </div>
        <p className="field-hint">The song&apos;s other details (title, lyrics, key...) are edited one at a time on the song page.</p>
      </form>

      {(
        <section className="song-section song-admin-files">
          <h3>Files</h3>
          <p className="field-hint">
            New slides re-read the lyrics, authors and copyright; anything that changes goes back to unverified.
            The title, song number, key and keywords are kept.
          </p>
          <div className="field-group">
            <label htmlFor="new-slides">Replace slides (.ppt / .pptx)</label>
            <input id="new-slides" type="file" accept=".ppt,.pptx,.pps,.ppsx" onChange={(e) => setFiles((f) => ({ ...f, slides: e.target.files[0] || null }))} />
          </div>
          <div className="field-group">
            <label htmlFor="new-score">{song.files?.score ? 'Replace full score' : 'Add full score'} (.pdf / .ppt / .pptx)</label>
            <input id="new-score" type="file" accept=".pdf,.ppt,.pptx" onChange={(e) => setFiles((f) => ({ ...f, score: e.target.files[0] || null }))} />
          </div>
          <div className="form-actions">
            <button type="button" className="primary-btn" disabled={uploading || (!files.slides && !files.score)} onClick={handleUpload}>
              {uploading ? 'Uploading and converting...' : 'Upload'}
            </button>
            {song.files?.score && (
              <button type="button" disabled={uploading} onClick={async () => {
                if (window.confirm('Remove the full score from this song?')) load(await removeScore(song._id));
              }}>Remove full score</button>
            )}
          </div>

          <h3>Delete song</h3>
          <button
            type="button"
            className="danger-btn-outline"
            onClick={async () => {
              if (!window.confirm(`Delete "${song.title}" and its files? This cannot be undone.`)) return;
              try {
                await deleteSong(song._id);
                navigate('/songs');
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            Delete this song
          </button>
        </section>
      )}
    </div>
  );
}
