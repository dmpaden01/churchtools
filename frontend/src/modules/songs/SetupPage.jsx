import { useEffect, useState } from 'react';
import { Link, Navigate, useOutletContext } from 'react-router-dom';
import {
  getServiceItems, saveServiceItems, keywordCounts, renameKeyword, deleteKeyword,
} from './api/lists';
import useDragSort from './components/useDragSort';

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
      <Keywords />
    </div>
  );
}
