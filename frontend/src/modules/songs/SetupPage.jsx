import { useEffect, useState } from 'react';
import { Link, Navigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  getServiceItems, saveServiceItems, keywordCounts, renameKeyword, deleteKeyword,
} from './api/lists';
import useDragSort from './components/useDragSort';
import { getGoogleStatus, saveKidsSheetSettings, disconnectGoogle } from './api/google';

const GOOGLE_RESULTS = {
  connected: { ok: 'Google is connected.' },
  cancelled: { error: 'Connecting Google was cancelled.' },
};

// The kids' sheet: connect the church's Google account, then choose the
// Slides template, the folder for the weekly copies and who's emailed.
function KidsSheet() {
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const load = (s) => {
    setStatus(s);
    setForm({ template: s.template?.url || '', folder: s.folder?.url || '', recipients: s.recipients.join(', '), listName: s.listName });
  };
  useEffect(() => {
    getGoogleStatus().then(load).catch((err) => setError(err.message));
    const result = searchParams.get('google');
    if (result) {
      const known = GOOGLE_RESULTS[result];
      if (known?.ok) setMessage(known.ok);
      else setError(known?.error || `Google couldn't be connected: ${result.replace(/^error:/, '')}`);
      setSearchParams({}, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!status || !form) return error ? <section className="song-section"><h3>Kids&apos; sheet</h3><div className="form-error">{error}</div></section> : null;

  const run = async (fn, done) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      load(await fn());
      if (done) setMessage(done);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="song-section kids-sheet-setup">
      <h3>Kids&apos; sheet</h3>
      <p className="field-hint">
        When a <strong>{status.listName}</strong> list is published, a copy of the Google Slides template is made in the folder
        (named snfk_<em>date</em>) with the date and songs filled in, and the people below are emailed a link to print it.
        Republishing updates the same copy. In the template, type <code>{'{{SONGS}}'}</code> in the box for the songs and{' '}
        <code>{'{{DATE}}'}</code> where the date goes (or <code>{'{{MONTH}}'}</code>, <code>{'{{DAY}}'}</code>, <code>{'{{YEAR}}'}</code>), each alone in its box.
      </p>
      {error && <div className="form-error">{error}</div>}
      {message && <div className="form-success">{message}</div>}
      {!status.configured ? (
        <p className="form-error">Google isn&apos;t set up on this server yet: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET need to be added to its settings.</p>
      ) : !status.connected ? (
        <p>
          <a className="primary-btn" href="/api/google/connect">Connect Google</a>{' '}
          <span className="field-hint">Sign in with the church Google account that can open the template and the folder.</span>
        </p>
      ) : (
        <>
          <p>
            Connected as <strong>{status.email}</strong>.{' '}
            <a className="link-btn" href="/api/google/connect">Switch account</a>{' '}
            <button type="button" className="link-btn danger-link" disabled={busy} onClick={() => {
              if (window.confirm('Disconnect Google? Kids\' sheets will stop being made until it is connected again.')) run(disconnectGoogle, 'Google is disconnected.');
            }}
            >
              Disconnect
            </button>
          </p>
          <form
            className="kids-sheet-form"
            onSubmit={(e) => { e.preventDefault(); run(() => saveKidsSheetSettings(form), 'Saved.'); }}
          >
            <label>
              Template (link to the Google Slides file)
              <input value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })} placeholder="https://docs.google.com/presentation/d/…" />
              {status.template && <a className="field-hint" href={status.template.url} target="_blank" rel="noreferrer">{status.template.name} ↗</a>}
            </label>
            <label>
              Folder for the weekly sheets (link)
              <input value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} placeholder="https://drive.google.com/drive/folders/…" />
              {status.folder && <a className="field-hint" href={status.folder.url} target="_blank" rel="noreferrer">{status.folder.name} ↗</a>}
            </label>
            <label>
              Email the link to (comma-separated)
              <input value={form.recipients} onChange={(e) => setForm({ ...form, recipients: e.target.value })} placeholder="someone@example.com" />
            </label>
            <label>
              Lists that get a sheet (service name)
              <input value={form.listName} onChange={(e) => setForm({ ...form, listName: e.target.value })} />
            </label>
            <div className="form-actions">
              <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Checking…' : 'Save'}</button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}

function ServiceItems() {
  const [items, setItems] = useState(null);
  const [saved, setSaved] = useState(null);
  const [adding, setAdding] = useState('');
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const { listRef, handleProps, itemStyle, dragging } = useDragSort((from, to) => setItems((list) => {
    const next = [...list];
    next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  }));

  useEffect(() => {
    getServiceItems().then((list) => { setItems(list); setSaved(list); }).catch((err) => setError(err.message));
  }, []);
  if (!items) return error ? <div className="form-error">{error}</div> : null;

  const dirty = JSON.stringify(items) !== JSON.stringify(saved);

  return (
    <section className="song-section">
      <h3>Service items</h3>
      <p className="field-hint">The non-song entries leaders can add to a list with one click, in this order (drag ⋮⋮ to reorder). Leaders can still add any other item by name.</p>
      {error && <div className="form-error">{error}</div>}
      {message && <div className="form-success">{message}</div>}
      <ul className={`setup-list${dragging !== null ? ' is-sorting' : ''}`} ref={listRef}>
        {items.map((item, i) => (
          <li key={item} style={itemStyle(i)} className={dragging === i ? 'is-dragging' : ''}>
            <span className="list-item-handle" title="Drag to reorder" aria-hidden="true" {...handleProps(i)}>⋮⋮</span>
            <span>{item}</span>
            <span className="list-item-controls">
              <button type="button" onClick={() => setItems(items.filter((x) => x !== item))} aria-label={`Remove ${item}`}>✕</button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="keyword-editor"
        onSubmit={(e) => {
          e.preventDefault();
          const value = adding.trim();
          if (value && !items.includes(value)) setItems([...items, value]);
          setAdding('');
        }}
      >
        <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add an item, e.g. Scripture Reading" />
        <button type="submit" className="secondary-btn">Add</button>
      </form>
      <div className="form-actions">
        <button
          type="button"
          className="primary-btn"
          disabled={!dirty}
          onClick={async () => {
            setError(null);
            try {
              const result = await saveServiceItems(items);
              setItems(result); setSaved(result); setMessage('Saved.');
            } catch (err) { setError(err.message); }
          }}
        >
          {dirty ? 'Save' : 'Saved'}
        </button>
      </div>
    </section>
  );
}

function Keywords() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const reload = () => keywordCounts().then(setRows).catch((err) => setError(err.message));
  useEffect(() => { reload(); }, []);

  const act = async (fn, done) => {
    setError(null);
    try { const r = await fn(); setMessage(done(r)); reload(); } catch (err) { setError(err.message); }
  };

  return (
    <section className="song-section">
      <h3>Keywords</h3>
      <p className="field-hint">Leaders tag songs with keywords on each song&apos;s page. Rename one onto an existing keyword to merge them.</p>
      {error && <div className="form-error">{error}</div>}
      {message && <div className="form-success">{message}</div>}
      {rows && !rows.length && <p className="field-hint">No keywords yet.</p>}
      <ul className="setup-list">
        {(rows || []).map(({ keyword, count }) => (
          <li key={keyword}>
            <Link to={`/songs?keyword=${encodeURIComponent(keyword)}`}>{keyword}</Link>
            <span className="field-hint">{count} song{count === 1 ? '' : 's'}</span>
            <span className="setup-actions">
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  const to = window.prompt(`Rename "${keyword}" to:`, keyword)?.trim();
                  if (to && to !== keyword) act(() => renameKeyword(keyword, to), (r) => `Renamed on ${r.changed} song(s).`);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="link-btn danger-link"
                onClick={() => {
                  if (window.confirm(`Remove the keyword "${keyword}" from ${count} song(s)?`)) {
                    act(() => deleteKeyword(keyword), (r) => `Removed from ${r.changed} song(s).`);
                  }
                }}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Song admins: service items for lists, and the keyword list.
export default function SetupPage() {
  const { meta } = useOutletContext();
  if (!meta.canAdmin) return <Navigate to="/songs" replace />;
  return (
    <div className="setup-page">
      <h2>Song setup</h2>
      <ServiceItems />
      <KidsSheet />
      <Keywords />
    </div>
  );
}
