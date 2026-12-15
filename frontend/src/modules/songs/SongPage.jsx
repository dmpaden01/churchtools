import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  getSong, updateSong, verifyFields, unverifyFields, flagSong, resolveFlag, getKeywords, fileUrl, slideImageUrls,
} from './api/songs';
import SlideViewer from './components/SlideViewer';
import Lyrics from './components/Lyrics';
import FieldEditor from './components/FieldEditor';
import SongUsage from './components/SongUsage';
import LyricsCheck from './components/LyricsCheck';
import PitchButtons from './components/PitchButtons';

const formatDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function displayValue(field, song) {
  const value = song[field];
  if (field === 'key' && value) {
    return `${value.endsWith('m') ? `${value.slice(0, -1)} minor` : `${value} major`}${song.keyOctave === 'high' ? ' · high octave' : ''}`;
  }
  if (field === 'firstNote' && value) return `${value}${song.firstNoteOctave === 'high' ? ' · high octave' : ''}`;
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function VerifiedNote({ entry }) {
  if (!entry) return null;
  if (!entry.by) return <span className="verified-note">✓ {entry.byName}</span>;
  return <span className="verified-note">✓ Verified by {entry.byName} · {formatDate(entry.at)}</span>;
}

// One verified field: amber until someone confirms it. "Edit" opens an
// editor in the row; saving it verifies just this field.
function FieldRow({ field, song, meta, busy, editing, onEdit, onVerify, onUnverify, onSave, firstSlide }) {
  const entry = song.verified?.[field];
  const value = displayValue(field, song);
  const canEdit = meta.editable.includes(field);
  if (editing) {
    return (
      <div className={`song-field is-editing${entry ? '' : ' is-unverified'}`}>
        <div className="song-field-label">{meta.fieldLabels[field]}</div>
        <div className="song-field-editor">
          <FieldEditor field={field} song={song} meta={meta} firstSlide={firstSlide} onSave={onSave} onCancel={() => onEdit(null)} />
        </div>
      </div>
    );
  }
  return (
    <div className={`song-field${entry ? '' : ' is-unverified'}`}>
      <div className="song-field-label">{meta.fieldLabels[field]}</div>
      <div className="song-field-value">
        {value ?? <span className="field-empty">Not set</span>}
        {(field === 'key' || field === 'firstNote') && song[field] && (
          <span className="field-pitch"><PitchButtons song={song} only={field} /></span>
        )}
        {field === 'ccliNumber' && !entry && song.ccliNote && <div className="field-note">{song.ccliNote}</div>}
      </div>
      <div className="song-field-status">
        {canEdit && (
          <button type="button" className="link-btn" onClick={() => onEdit(field)} disabled={busy}>Edit</button>
        )}
        {entry ? (
          <>
            <VerifiedNote entry={entry} />
            {meta.canAdmin && entry.by && (
              <button type="button" className="link-btn" onClick={() => onUnverify(field)} disabled={busy}>undo</button>
            )}
          </>
        ) : meta.canVerify ? (
          <button type="button" className="verify-btn" onClick={() => onVerify([field])} disabled={busy}>Looks right</button>
        ) : (
          <span className="unverified-note">Not verified yet</span>
        )}
      </div>
    </div>
  );
}

function ReportProblem({ meta, onSubmit, onCancel }) {
  const [field, setField] = useState('');
  const [note, setNote] = useState('');
  return (
    <form className="report-form" onSubmit={(e) => { e.preventDefault(); onSubmit(field || null, note); }}>
      <label>
        What&apos;s wrong?
        <select value={field} onChange={(e) => setField(e.target.value)}>
          <option value="">General</option>
          {meta.verifiedFields.map((f) => <option key={f} value={f}>{meta.fieldLabels[f]}</option>)}
        </select>
      </label>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Describe the problem" required rows={3} />
      <div className="form-actions">
        <button type="submit" className="primary-btn">Report</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function KeywordEditor({ keywords, suggestions, onSave, onCancel }) {
  const [text, setText] = useState(keywords.join(', '));
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="keyword-editor"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        await onSave(text.split(',').map((k) => k.trim()).filter(Boolean));
      }}
    >
      <input list="keyword-suggestions" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Communion, Invitation" autoFocus />
      <datalist id="keyword-suggestions">{suggestions.map((k) => <option key={k} value={k} />)}</datalist>
      <button type="submit" className="primary-btn" disabled={saving}>Save</button>
      <button type="button" className="secondary-btn" onClick={onCancel} disabled={saving}>Cancel</button>
    </form>
  );
}

export default function SongPage() {
  const { id } = useParams();
  const { meta } = useOutletContext();
  const navigate = useNavigate();
  const [song, setSong] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(null); // null = default
  const [checking, setChecking] = useState(null); // null | 'view' | 'edit' (lyrics beside the slides)
  const [editing, setEditing] = useState(null); // field name being edited
  const [keywordSuggestions, setKeywordSuggestions] = useState([]);

  useEffect(() => {
    getSong(id).then(setSong).catch((err) => setError(err.message));
    getKeywords().then(setKeywordSuggestions).catch(() => {});
  }, [id]);

  // Saves one field. Unchanged = "Looks right" (the server only marks a
  // field verified when its value changes).
  // `extra`: fields saved along with this one (the key's / first note's
  // octave).
  const saveField = async (field, value, extra = {}) => {
    const current = field === 'keywords' ? JSON.stringify(song.keywords || []) : String(song[field] ?? '');
    const next = field === 'keywords' ? JSON.stringify(value) : String(value ?? '');
    let updated = await updateSong(song._id, { [field]: value, ...extra });
    if (current === next && meta.verifiedFields.includes(field) && !updated.verified?.[field]) {
      updated = await verifyFields(song._id, [field]);
    }
    setSong(updated);
    setEditing(null);
  };

  const act = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      setSong(await fn());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !song) return <div className="form-error">{error}</div>;
  if (!song) return <p className="family-search-status">Loading...</p>;

  // Song viewers (e.g. small-group hosts): slides first, then the basics -
  // no verification marks, editing or downloads.
  if (!meta.canDownload) {
    const basics = ['authors', 'key', 'firstNote', 'copyright'].filter((f) => song[f]);
    return (
      <div className="song-page song-page-simple">
        <div className="song-page-top">
          <button type="button" className="link-btn" onClick={() => navigate(-1)}>‹ Back</button>
        </div>
        <h2 className="song-title">
          {song.songNumber && <span className="song-title-number">{song.songNumber}</span>}
          {song.title}
        </h2>
        {song.alternateTitles?.length > 0 && <p className="song-alt-titles">Also known as: {song.alternateTitles.join(', ')}</p>}
        <div className="song-meta-line">
          {meta.sources[song.source]}
          {song.keywords?.length > 0 && <> · {song.keywords.map((k) => <Link key={k} to={`/songs?keyword=${encodeURIComponent(k)}`} className="keyword-chip">{k}</Link>)}</>}
        </div>
        <section className="song-section">
          <h3>Slides</h3>
          <SlideViewer urls={slideImageUrls(song)} title={song.title} />
        </section>
        {basics.length > 0 && (
          <section className="song-section">
            <div className="song-fields">
              {basics.map((field) => (
                <div key={field} className="song-field">
                  <div className="song-field-label">{meta.fieldLabels[field]}</div>
                  <div className="song-field-value">
                    {displayValue(field, song)}
                    {(field === 'key' || field === 'firstNote') && <span className="field-pitch"><PitchButtons song={song} only={field} /></span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {song.lyrics && (
          <details className="song-section song-lyrics" open={lyricsOpen ?? false} onToggle={(e) => setLyricsOpen(e.currentTarget.open)}>
            <summary className="song-lyrics-head"><h3>Lyrics</h3></summary>
            <Lyrics lyrics={song.lyrics} doubtful={[]} />
          </details>
        )}
        <SongUsage songId={song._id} linkLists={false} />
      </div>
    );
  }

  const unverified = meta.verifiedFields.filter((f) => !song.verified?.[f]);
  const otherFields = meta.verifiedFields.filter((f) => f !== 'lyrics');
  const lyricsEntry = song.verified?.lyrics;
  const firstSlide = slideImageUrls(song)[0];

  return (
    <div className="song-page">
      <div className="song-page-top">
        <button type="button" className="link-btn" onClick={() => navigate(-1)}>‹ Back</button>
        <div className="song-page-actions">
          {meta.canAdmin && <Link to={`/songs/${song._id}/edit`} className="secondary-btn">Manage</Link>}
          {meta.canVerify && unverified.length > 0 && (
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Mark all ${unverified.length} unverified field(s) as checked and correct?`)) {
                  act(() => verifyFields(song._id, unverified));
                }
              }}
            >
              Verify all
            </button>
          )}
        </div>
      </div>

      <h2 className="song-title">
        {song.songNumber && <span className="song-title-number">{song.songNumber}</span>}
        {song.title}
      </h2>
      {song.alternateTitles?.length > 0 && <p className="song-alt-titles">Also known as: {song.alternateTitles.join(', ')}</p>}
      <div className="song-meta-line">
        {meta.sources[song.source]}
        {editing === 'keywords' ? (
          <KeywordEditor
            keywords={song.keywords || []}
            suggestions={keywordSuggestions}
            onSave={(list) => saveField('keywords', list)}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <>
            {song.keywords?.length > 0 && <> · {song.keywords.map((k) => <Link key={k} to={`/songs?keyword=${encodeURIComponent(k)}`} className="keyword-chip">{k}</Link>)}</>}
            {meta.editable.includes('keywords') && (
              <button type="button" className="link-btn" onClick={() => setEditing('keywords')}>
                {song.keywords?.length ? 'Edit keywords' : '+ Keywords'}
              </button>
            )}
          </>
        )}
      </div>

      {error && <div className="form-error">{error}</div>}

      {song.flags?.length > 0 && (
        <div className="song-flags">
          <h3>Problems reported</h3>
          {song.flags.map((flag) => (
            <div key={flag._id} className="song-flag">
              <div>
                {flag.field && <strong>{meta.fieldLabels[flag.field]}: </strong>}
                {flag.note}
                <div className="song-flag-by">{flag.byName} · {formatDate(flag.at)}</div>
              </div>
              {meta.canAdmin && (
                <button type="button" onClick={() => act(() => resolveFlag(song._id, flag._id))} disabled={busy}>Resolved</button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="song-downloads">
        {meta.canDownload && song.files?.slides && <a className="secondary-btn" href={fileUrl(song, song.files.slides.filename, true)}>Download slides</a>}
        {meta.canDownload && song.files?.score && <a className="secondary-btn" href={fileUrl(song, song.files.score.filename)} target="_blank" rel="noreferrer">Full score</a>}
        {meta.canVerify && !reporting && <button type="button" className="link-btn" onClick={() => setReporting(true)}>Report a problem</button>}
      </div>
      {reporting && (
        <ReportProblem
          meta={meta}
          onCancel={() => setReporting(false)}
          onSubmit={(field, note) => act(async () => { const s = await flagSong(song._id, field, note); setReporting(false); return s; })}
        />
      )}

      <section className="song-section">
        <h3>Details</h3>
        <div className="song-fields">
          {otherFields.map((field) => (
            <FieldRow
              key={field}
              field={field}
              song={song}
              meta={meta}
              busy={busy}
              editing={editing === field}
              onEdit={setEditing}
              onSave={(value, extra) => saveField(field, value, extra)}
              firstSlide={firstSlide}
              onVerify={(fields) => act(() => verifyFields(song._id, fields))}
              onUnverify={(f) => act(() => unverifyFields(song._id, [f]))}
            />
          ))}
        </div>
      </section>

      {/* The heading is the collapse control; open by default until verified. */}
      <details
        className={`song-section song-lyrics${lyricsEntry ? '' : ' is-unverified'}`}
        open={lyricsOpen ?? !lyricsEntry}
        onToggle={(e) => setLyricsOpen(e.currentTarget.open)}
      >
        <summary className="song-lyrics-head">
          <h3>Lyrics</h3>
          {/* Clicks here shouldn't fold the lyrics away. */}
          <div className="song-field-status" onClick={(e) => e.preventDefault()}>
            {(meta.canVerify || meta.editable.includes('lyrics')) && song.files?.slideCount > 0 && (
              <button type="button" className="link-btn" onClick={() => setChecking('view')} disabled={busy}>Check with slides</button>
            )}
            {meta.editable.includes('lyrics') && editing !== 'lyrics' && (
              <button type="button" className="link-btn" onClick={() => (song.files?.slideCount ? setChecking('edit') : (setLyricsOpen(true), setEditing('lyrics')))} disabled={busy}>Edit</button>
            )}
            {lyricsEntry ? <VerifiedNote entry={lyricsEntry} />
              : meta.canVerify ? (
                <button type="button" className="verify-btn" onClick={() => act(() => verifyFields(song._id, ['lyrics']))} disabled={busy}>Looks right</button>
              ) : <span className="unverified-note">Not verified yet</span>}
          </div>
        </summary>
        {!lyricsEntry && song.lowConfidenceWords?.length > 0 && (
          <p className="lyrics-hint">Underlined words are ones the text reader wasn&apos;t sure of - compare them with the slides below.</p>
        )}
        {editing === 'lyrics' ? (
          <FieldEditor field="lyrics" song={song} meta={meta} onSave={(value) => saveField('lyrics', value)} onCancel={() => setEditing(null)} />
        ) : (
          <Lyrics lyrics={song.lyrics} doubtful={lyricsEntry ? [] : song.lowConfidenceWords} />
        )}
      </details>

      {checking && (
        <LyricsCheck
          song={song}
          urls={slideImageUrls(song)}
          startEditing={checking === 'edit'}
          canEdit={meta.editable.includes('lyrics')}
          canVerify={meta.canVerify}
          verified={Boolean(lyricsEntry)}
          doubtful={song.lowConfidenceWords || []}
          onSave={(value) => saveField('lyrics', value)}
          onVerify={async () => setSong(await verifyFields(song._id, ['lyrics']))}
          onClose={() => setChecking(null)}
        />
      )}

      <SongUsage songId={song._id} linkLists={meta.canUseLists} />

      <section className="song-section">
        <h3>Slides</h3>
        <SlideViewer urls={slideImageUrls(song)} title={song.title} />
      </section>
    </div>
  );
}
