import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  getSong, updateSong, getKeywords, replaceFiles, removeScore, deleteSong, slideImageUrls,
} from './api/songs';

const toList = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);

// Edits whatever this user may change (song leaders: lyrics, key, first
// note, keywords; song admins: everything). Saving a changed field marks it
// verified by you. Admins can also replace the files or delete the song.
export default function SongEditPage() {
  const { id } = useParams();
  const { meta } = useOutletContext();
  const navigate = useNavigate();
  const [song, setSong] = useState(null);
  const [form, setForm] = useState(null);
  const [keywordSuggestions, setKeywordSuggestions] = useState([]);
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
    getKeywords().then(setKeywordSuggestions).catch(() => {});
  }, [id]);

  if (error && !song) return <div className="form-error">{error}</div>;
  if (!form) return <p className="family-search-status">Loading...</p>;

  const can = (field) => meta.editable.includes(field);
  const set = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {};
    for (const field of meta.editable) {
      if (field === 'keywords' || field === 'alternateTitles') body[field] = toList(form[field]);
      else if (field === 'songNumber') body[field] = form.songNumber === '' ? null : Number(form.songNumber);
      else body[field] = form[field];
    }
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

  const firstSlide = slideImageUrls(song)[0];

  return (
    <div className="song-edit-page">
      <h2>Edit: {song.title}</h2>
      {error && <div className="form-error">{error}</div>}

      <form onSubmit={handleSave} className="song-edit-form">
        {can('title') && (
          <div className="field-group">
            <label htmlFor="title">Title</label>
            <input id="title" value={form.title} onChange={set('title')} required />
          </div>
        )}
        {can('alternateTitles') && (
          <div className="field-group">
            <label htmlFor="alt">Other titles <span className="field-hint">(comma separated - also found by search)</span></label>
            <input id="alt" value={form.alternateTitles} onChange={set('alternateTitles')} />
          </div>
        )}
        <div className="song-edit-row">
          {can('songNumber') && (
            <div className="field-group">
              <label htmlFor="num">Song number</label>
              <input id="num" type="number" min="1" value={form.songNumber} onChange={set('songNumber')} placeholder="Not in the book" />
            </div>
          )}
          {can('source') && (
            <div className="field-group">
              <label htmlFor="source">Collection</label>
              <select id="source" value={form.source} onChange={set('source')}>
                {Object.entries(meta.sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          )}
          {can('ccliNumber') && (
            <div className="field-group">
              <label htmlFor="ccli">CCLI number</label>
              <input
                id="ccli"
                inputMode="numeric"
                value={form.ccliNumber === meta.publicDomain ? '' : form.ccliNumber}
                onChange={set('ccliNumber')}
                disabled={form.ccliNumber === meta.publicDomain}
                placeholder={form.ccliNumber === meta.publicDomain ? 'Public domain' : ''}
              />
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.ccliNumber === meta.publicDomain}
                  onChange={(e) => setForm((prev) => ({ ...prev, ccliNumber: e.target.checked ? meta.publicDomain : '' }))}
                />
                Public domain
              </label>
            </div>
          )}
        </div>

        {(can('key') || can('firstNote')) && (
          <div className="song-edit-pitch">
            <div className="song-edit-row">
              {can('key') && (
                <div className="field-group">
                  <label htmlFor="key">Key</label>
                  <select id="key" value={form.key} onChange={set('key')}>
                    <option value="">Not set</option>
                    {meta.keys.map((k) => <option key={k} value={k}>{k.endsWith('m') ? `${k.slice(0, -1)} minor` : `${k} major`}</option>)}
                  </select>
                </div>
              )}
              {can('firstNote') && (
                <div className="field-group">
                  <label htmlFor="note">First note</label>
                  <select id="note" value={form.firstNote} onChange={set('firstNote')}>
                    <option value="">Not set</option>
                    {meta.firstNotes.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
              )}
            </div>
            {firstSlide && <img className="song-edit-first-slide" src={firstSlide} alt="First slide" />}
          </div>
        )}

        {can('authors') && (
          <div className="field-group">
            <label htmlFor="authors">Authors</label>
            <input id="authors" value={form.authors} onChange={set('authors')} />
          </div>
        )}
        {can('copyright') && (
          <div className="field-group">
            <label htmlFor="copyright">Copyright</label>
            <textarea id="copyright" rows={2} value={form.copyright} onChange={set('copyright')} />
          </div>
        )}
        {can('keywords') && (
          <div className="field-group">
            <label htmlFor="keywords">Keywords <span className="field-hint">(comma separated, e.g. Communion, Invitation)</span></label>
            <input id="keywords" list="keyword-suggestions" value={form.keywords} onChange={set('keywords')} />
            <datalist id="keyword-suggestions">
              {keywordSuggestions.map((k) => <option key={k} value={k} />)}
            </datalist>
          </div>
        )}
        {can('lyrics') && (
          <div className="field-group">
            <label htmlFor="lyrics">Lyrics <span className="field-hint">(one section per block, headed like [Verse 1] or [Chorus])</span></label>
            <textarea id="lyrics" rows={18} value={form.lyrics} onChange={set('lyrics')} className="lyrics-input" />
          </div>
        )}

        <div className="form-actions">
          <button type="submit" className="primary-btn" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          <button type="button" onClick={() => navigate(`/songs/${song._id}`)} disabled={saving}>Cancel</button>
        </div>
        <p className="field-hint">Any field you change is marked as verified by you when you save.</p>
      </form>

      {meta.canAdmin && (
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
