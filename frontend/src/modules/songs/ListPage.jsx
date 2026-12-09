import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  getList, createList, saveList, publishList, deleteList, getServiceItems, listNames, listTitle, nextSunday,
} from './api/lists';
import { getSong, fileUrl } from './api/songs';
import SongPicker from './components/SongPicker';
import StatusBadge from './components/StatusBadge';
import useDragSort from './components/useDragSort';
import SongPreview from './components/SongPreview';
import useBackClose from './components/useBackClose';

const formatWhen = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const keyLabel = (k) => (k ? (k.endsWith('m') ? `${k.slice(0, -1)} minor` : k) : null);

// Key / first note for a song entry; slides/score links only where asked
// (the read-only view - in the editor the song's own page has them).
function SongDetails({ song, showFiles = false }) {
  if (song.missing) return <span className="field-hint">This song has been deleted from the library.</span>;
  const hasFiles = showFiles && (song.files?.slides || song.files?.score);
  if (!song.key && !song.firstNote && !hasFiles) return null;
  const bits = [song.key && `Key ${keyLabel(song.key)}`, song.firstNote && `starts on ${song.firstNote}`].filter(Boolean);
  return (
    <span className="list-item-details">
      {bits.join(', ')}
      {showFiles && bits.length > 0 && song.files?.slides && ' · '}
      {showFiles && song.files?.slides && <a href={fileUrl(song, song.files.slides.filename, true)}>Slides</a>}
      {showFiles && song.files?.score && <> · <a href={fileUrl(song, song.files.score.filename)} target="_blank" rel="noreferrer">Score</a></>}
    </span>
  );
}

// In the editor `onPreview` is given: the title opens a preview on top of
// the list instead of leaving it (which would lose unsaved changes).
function ItemTitle({ item, onPreview }) {
  if (item.kind === 'item') return <span className="list-item-label">{item.label}</span>;
  const s = item.song;
  let title = s.title;
  if (!s.missing) {
    title = onPreview
      ? <button type="button" className="list-item-title-btn" onClick={() => onPreview(s._id)}>{s.title}</button>
      : <Link to={`/songs/${s._id}`}>{s.title}</Link>;
  }
  return (
    <span className="list-item-song">
      {s.songNumber && <span className="list-item-number">{s.songNumber}</span>}
      {title}
    </span>
  );
}

// Read-only list (slides builders, and the published version).
function ListView({ list }) {
  return (
    <ol className="list-items is-readonly">
      {list.items.map((item) => (
        <li key={item._id} className={`list-item is-${item.kind}`}>
          <div className="list-item-main">
            <ItemTitle item={item} />
            {item.song && <SongDetails song={item.song} showFiles />}
            {item.note && <div className="list-item-note">{item.note}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function ListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [list, setList] = useState(null); // as last saved
  const [draft, setDraft] = useState(null); // being edited
  const [serviceItems, setServiceItems] = useState([]);
  const [names, setNames] = useState([]);
  const [picking, setPicking] = useState(false);
  const [previewId, setPreviewId] = useState(null);
  useBackClose(Boolean(previewId), () => setPreviewId(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback((data) => {
    setList(data);
    setDraft({ date: data.date, name: data.name, items: data.items });
  }, []);

  // /songs/lists/new: an unsaved list for the coming Sunday; it's created
  // on the first Save or Publish, so walking away leaves no empty draft.
  const isNew = id === 'new';
  useEffect(() => {
    if (isNew) {
      load({ date: nextSunday(), name: 'Sunday AM', items: [], status: 'draft', canEdit: true, canDelete: false, isNew: true });
    } else {
      getList(id).then(load).catch((err) => setError(err.message));
    }
    getServiceItems().then(setServiceItems).catch(() => {});
    listNames().then(setNames).catch(() => {});
  }, [id, isNew, load]);

  const { listRef, handleProps, itemStyle, dragging } = useDragSort((from, to) => setDraft((d) => {
    const items = [...d.items];
    items.splice(to, 0, items.splice(from, 1)[0]);
    return { ...d, items };
  }));

  const dirty = Boolean(list?.isNew && draft?.items.length) || Boolean(list && draft && JSON.stringify([draft.date, draft.name, draft.items.map((i) => [i.kind, i.song?._id, i.label, i.note])])
    !== JSON.stringify([list.date, list.name, list.items.map((i) => [i.kind, i.song?._id, i.label, i.note])]));

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (error && !list) return <div className="form-error">{error}</div>;
  if (!list || !draft) return <p className="family-search-status">Loading...</p>;

  if (!list.canEdit) {
    return (
      <div className="list-page">
        <Link to="/songs/lists" className="link-btn">‹ All lists</Link>
        <h2>{listTitle(list)}</h2>
        {list.published && <p className="field-hint">Published by {list.published.byName}, {formatWhen(list.published.at)}</p>}
        <ListView list={list} />
      </div>
    );
  }

  const setItems = (fn) => setDraft((d) => ({ ...d, items: fn(d.items) }));
  const move = (from, to) => setItems((items) => {
    if (to < 0 || to >= items.length) return items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  });
  const update = (index, changes) => setItems((items) => items.map((it, i) => (i === index ? { ...it, ...changes } : it)));
  const remove = (index) => setItems((items) => items.filter((_, i) => i !== index));
  const addItem = (item) => setItems((items) => [...items, { _id: `new-${Date.now()}-${Math.random()}`, note: '', ...item }]);

  const save = async () => {
    let target = list;
    if (list.isNew) target = await createList(draft.date, draft.name);
    const saved = await saveList(target._id, {
      date: draft.date,
      name: draft.name,
      updatedAt: target.updatedAt,
      items: draft.items.map((i) => ({ kind: i.kind, song: i.song?._id, label: i.label, note: i.note })),
    });
    load(saved);
    if (list.isNew) navigate(`/songs/lists/${saved._id}`, { replace: true });
    return saved;
  };

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const publish = () => run(async () => {
    const current = dirty || list.isNew ? await save() : list;
    const result = await publishList(current._id);
    load(result.list);
    const sent = result.emailNote
      || `Emailed to ${result.emailedTo.length === 1 ? result.emailedTo[0] : `${result.emailedTo.length} slides builders`}.`;
    if (result.emailError) setError(result.emailError);
    else setMessage(`Published. ${sent}`);
  });

  return (
    <div className="list-page">
      <Link to="/songs/lists" className="link-btn">‹ All lists</Link>

      <div className="list-head">
        <label>Date <input type="date" value={draft.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))} /></label>
        <label>
          Service
          <input list="list-names" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
          <datalist id="list-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        </label>
        <StatusBadge status={dirty && list.status === 'published' ? 'changed' : list.status} />
      </div>
      <p className="field-hint">
        {list.isNew && 'New list - not saved yet. '}
        {list.updatedByName && `Last changed by ${list.updatedByName}, ${formatWhen(list.updatedAt)}.`}
        {list.published && ` Published by ${list.published.byName}, ${formatWhen(list.published.at)}.`}
      </p>

      {error && <div className="form-error">{error}</div>}
      {message && <div className="form-success">{message}</div>}

      <ol className={`list-items${dragging !== null ? ' is-sorting' : ''}`} ref={listRef}>
        {draft.items.map((item, index) => (
          <li
            key={item._id}
            className={`list-item is-${item.kind}${dragging === index ? ' is-dragging' : ''}`}
            style={itemStyle(index)}
          >
            <span className="list-item-handle" title="Drag to reorder" aria-hidden="true" {...handleProps(index)}>⋮⋮</span>
            <div className="list-item-main">
              <ItemTitle item={item} onPreview={setPreviewId} />
              {item.song && <SongDetails song={item.song} />}
              <input
                className="list-item-note-input"
                value={item.note}
                onChange={(e) => update(index, { note: e.target.value })}
                placeholder={item.kind === 'song' ? 'Note, e.g. verses 1 & 3, repeat chorus' : 'Note'}
              />
            </div>
            <div className="list-item-controls">
              <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label="Move up">↑</button>
              <button type="button" onClick={() => move(index, index + 1)} disabled={index === draft.items.length - 1} aria-label="Move down">↓</button>
              <button type="button" onClick={() => remove(index)} aria-label="Remove">✕</button>
            </div>
          </li>
        ))}
      </ol>
      {!draft.items.length && <p className="field-hint">Nothing in this list yet - add songs and service items below.</p>}

      <div className="list-add">
        <button type="button" className="primary-btn" onClick={() => setPicking(true)}>+ Song</button>
        {serviceItems.map((label) => (
          <button type="button" key={label} className="secondary-btn" onClick={() => addItem({ kind: 'item', label })}>+ {label}</button>
        ))}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            const label = window.prompt('Name of the item (e.g. Scripture Reading):');
            if (label?.trim()) addItem({ kind: 'item', label: label.trim() });
          }}
        >
          + Other item
        </button>
      </div>

      <div className="list-actions">
        <button type="button" className="secondary-btn" disabled={busy || !dirty} onClick={() => run(save)}>
          {dirty ? 'Save' : 'Saved'}
        </button>
        <button
          type="button"
          className="primary-btn"
          disabled={busy || !draft.items.length || (!dirty && list.status === 'published')}
          onClick={publish}
        >
          {list.published ? 'Publish changes' : 'Publish'}
        </button>
        <span className="field-hint">Publishing emails the list to the slides builders.</span>
        {list.canDelete && (
          <button
            type="button"
            className="list-delete"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete the list "${listTitle(list)}"?`)) return;
              run(async () => { await deleteList(list._id); navigate('/songs/lists'); });
            }}
          >
            Delete list
          </button>
        )}
      </div>

      {previewId && (
        <div className="picker-overlay" onClick={(e) => { if (e.target === e.currentTarget) setPreviewId(null); }}>
          <div className="picker" role="dialog" aria-modal="true" aria-label="Song preview">
            <div className="picker-preview">
              <SongPreview songId={previewId} closeLabel="Back to the list" onClose={() => setPreviewId(null)} />
            </div>
          </div>
        </div>
      )}

      {picking && (
        <SongPicker
          onClose={() => setPicking(false)}
          onPick={async (s) => {
            setPicking(false);
            const full = await getSong(s._id).catch(() => s);
            addItem({ kind: 'song', song: full });
          }}
        />
      )}
    </div>
  );
}
