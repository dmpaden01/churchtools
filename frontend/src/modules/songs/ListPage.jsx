import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  getList, createList, saveList, publishList, deleteList, getServiceItems, listNames, listTitle, nextSunday,
} from './api/lists';
import { getSong, fileUrl } from './api/songs';
import SongPicker from './components/SongPicker';
import KidsSheetLink from './components/KidsSheetLink';
import StatusBadge from './components/StatusBadge';
import useDragSort from './components/useDragSort';
import SongPreview from './components/SongPreview';
import PitchButtons from './components/PitchButtons';
import ZipButton from './components/ZipButton';
import ServiceView from './ServiceView';
import useBackClose from './components/useBackClose';

const contents = (x) => JSON.stringify([x.date, x.name, x.items.map((i) => [i.kind, i.song?._id, i.label, i.note])]);

const formatWhen = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Key / first note as hold-to-play pitch buttons; slides/score links only
// where asked (the read-only view - in the editor the song page has them).
function SongDetails({ song, showFiles = false }) {
  if (song.missing) return <span className="field-hint">This song has been deleted from the library.</span>;
  const hasFiles = showFiles && (song.files?.slides || song.files?.score);
  if (!song.key && !song.firstNote && !hasFiles) return null;
  return (
    <span className="list-item-details">
      <PitchButtons song={song} />
      {hasFiles && (
        <span className="list-item-files">
          {song.files?.slides && <a href={fileUrl(song, song.files.slides.filename, true)}>Slides</a>}
          {song.files?.score && <> · <a href={fileUrl(song, song.files.score.filename)} target="_blank" rel="noreferrer">Score</a></>}
        </span>
      )}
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

export default function ListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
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

  // Auto-save. `list` is the copy on the server, `draft` what's on screen;
  // whenever they differ the draft is saved shortly after the last change,
  // one save at a time, and straight away when leaving the page. A new
  // list (/songs/lists/new) is created by its first save - once something
  // is added - so opening one and leaving makes no empty draft. Saving a
  // published list only changes the working copy until "Publish changes".
  const savedRef = useRef(null);
  const draftRef = useRef(null);
  const createdIdRef = useRef(null);
  const inFlight = useRef(null);
  const conflictRef = useRef(false);
  const mounted = useRef(true);
  const [saveState, setSaveState] = useState('saved'); // saved | saving | error | conflict
  const [pendingAddress, setPendingAddress] = useState(null);
  useEffect(() => { savedRef.current = list; draftRef.current = draft; });
  useEffect(() => () => { mounted.current = false; }, []);

  const needsSave = () => {
    const l = savedRef.current;
    const d = draftRef.current;
    if (!l || !d || !l.canEdit) return false;
    return l.isNew ? d.items.length > 0 : contents(d) !== contents(l);
  };

  const saveNow = useCallback(async ({ keepalive = false } = {}) => {
    if (inFlight.current) await inFlight.current.catch(() => {});
    if (conflictRef.current || !needsSave()) return savedRef.current;
    const run = (async () => {
      if (mounted.current) setSaveState('saving');
      const d = draftRef.current;
      let target = savedRef.current;
      try {
        if (target.isNew) {
          target = await createList(d.date, d.name, { keepalive });
          savedRef.current = target;
          createdIdRef.current = target._id;
        }
        const saved = await saveList(target._id, {
          date: d.date,
          name: d.name,
          updatedAt: target.updatedAt,
          items: d.items.map((i) => ({ kind: i.kind, song: i.song?._id, label: i.label, note: i.note })),
        }, { keepalive });
        savedRef.current = saved;
        if (mounted.current) {
          setList(saved);
          setSaveState('saved');
          // The address switches from /new to the list's own once no pop-up
          // is open (see the effect below) - doing it while the song search
          // is open would get undone when the search closes and steps back.
          if (createdIdRef.current === saved._id) setPendingAddress(saved._id);
        }
        return saved;
      } catch (err) {
        if (err.status === 409) {
          conflictRef.current = true;
          if (mounted.current) { setSaveState('conflict'); setError(err.message); }
        } else if (mounted.current) {
          setSaveState('error');
        }
        throw err;
      }
    })();
    inFlight.current = run;
    run.finally(() => { if (inFlight.current === run) inFlight.current = null; }).catch(() => {});
    return run;
  }, [navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pendingAddress || picking || previewId) return undefined;
    // Give a just-closed pop-up's history step time to finish first.
    const timer = setTimeout(() => {
      if (window.location.pathname.endsWith('/new')) navigate(`/songs/lists/${pendingAddress}`, { replace: true });
      setPendingAddress(null);
    }, 150);
    return () => clearTimeout(timer);
  }, [pendingAddress, picking, previewId, navigate]);

  const isNew = id === 'new';
  useEffect(() => {
    if (isNew) {
      load({ date: nextSunday(), name: 'Sunday AM', items: [], status: 'draft', canEdit: true, canDelete: false, isNew: true });
    } else if (id !== createdIdRef.current) {
      // (Not when the id just changed because our own first save created it.)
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

  const dirty = Boolean(list && draft && list.canEdit && (list.isNew ? draft.items.length > 0 : contents(draft) !== contents(list)));

  // Save a moment after the last change; retry a failed save.
  useEffect(() => {
    if (!dirty || saveState === 'conflict') return undefined;
    const timer = setTimeout(() => { saveNow().catch(() => {}); }, saveState === 'error' ? 5000 : 800);
    return () => clearTimeout(timer);
  }, [draft, dirty, saveState, saveNow]);

  // Leaving the page or the app (incl. a phone going to sleep): save now.
  useEffect(() => {
    const flush = () => { if (needsSave()) saveNow({ keepalive: true }).catch(() => {}); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [saveNow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Closing the tab mid-save: let the browser ask first.
  useEffect(() => {
    if (!dirty && saveState !== 'saving') return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saveState]);

  if (error && !list) return <div className="form-error">{error}</div>;
  if (!list || !draft) return <p className="family-search-status">Loading...</p>;

  // Song preview on top of the list (from the editor or the view mode).
  const previewOverlay = previewId && (
    <div className="picker-overlay" onClick={(e) => { if (e.target === e.currentTarget) setPreviewId(null); }}>
      <div className="picker" role="dialog" aria-modal="true" aria-label="Song preview">
        <div className="picker-preview">
          <SongPreview songId={previewId} closeLabel="Back to the list" onClose={() => setPreviewId(null)} />
        </div>
      </div>
    </div>
  );

  // Published lists open in view mode (nothing to change by accident);
  // leaders switch to the editor with Edit (?edit=1, so Back returns).
  // Drafts open straight in the editor.
  const editing = list.canEdit && (!list.published || searchParams.has('edit'));
  if (!editing) {
    return (
      <div className="list-page">
        <Link to="/songs/lists" className="link-btn">‹ All lists</Link>
        <ServiceView list={list} onEdit={() => setSearchParams({ edit: '1' })} onPreview={setPreviewId} onUpdated={load} />
        {previewOverlay}
      </div>
    );
  }

  const setItems = (fn) => setDraft((d) => ({ ...d, items: fn(d.items) }));
  const update = (index, changes) => setItems((items) => items.map((it, i) => (i === index ? { ...it, ...changes } : it)));
  const remove = (index) => setItems((items) => items.filter((_, i) => i !== index));
  const addItem = (item) => setItems((items) => [...items, { _id: `new-${Date.now()}-${Math.random()}`, note: '', ...item }]);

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
    const current = await saveNow();
    const result = await publishList(current._id);
    load(result.list);
    const sent = result.emailNote
      || `Emailed to ${result.emailedTo.length === 1 ? result.emailedTo[0] : `${result.emailedTo.length} slides builders`}.`;
    const kids = result.kidsSheetNote ? ` ${result.kidsSheetNote}` : '';
    if (result.emailError || result.kidsSheetError) {
      setError([result.emailError, result.kidsSheetError].filter(Boolean).join(' '));
    } else {
      // Back to the lists, with the confirmation shown there.
      navigate('/songs/lists', { state: { flash: `Published ${listTitle(result.list)}. ${sent}${kids}` } });
    }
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
        {list.published && (
          <button type="button" className="secondary-btn list-done" onClick={() => setSearchParams({})}>Done</button>
        )}
      </div>
      <p className="field-hint">
        {list.updatedByName && `Last changed by ${list.updatedByName}, ${formatWhen(list.updatedAt)}.`}
        {list.published && ` Published by ${list.published.byName}, ${formatWhen(list.published.at)}.`}
      </p>

      {!list.isNew && <ZipButton list={list} />}
      {list.published && <KidsSheetLink list={list} onUpdated={load} />}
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
        <button
          type="button"
          className="primary-btn"
          disabled={busy || saveState === 'conflict' || !draft.items.length || (!dirty && list.status === 'published')}
          onClick={publish}
        >
          {list.published ? 'Publish changes' : 'Publish'}
        </button>
        <span className={`save-state is-${saveState}`}>
          {saveState === 'saving' && 'Saving…'}
          {saveState === 'saved' && (list.isNew ? 'Saved automatically once you add something' : 'All changes saved')}
          {saveState === 'error' && "Couldn't save - will keep trying"}
          {saveState === 'conflict' && 'Not saving - reload to see the other changes'}
        </span>
        <span className="field-hint list-publish-hint">Publishing emails the list to the slides builders.</span>
        {list.canDelete && (
          <button
            type="button"
            className="list-delete"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete the list "${listTitle(list)}"?`)) return;
              run(async () => {
                conflictRef.current = true; // stop auto-saving a list that's going away
                await inFlight.current?.catch(() => {});
                await deleteList(list._id);
                navigate('/songs/lists');
              });
            }}
          >
            Delete list
          </button>
        )}
      </div>

      {previewOverlay}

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
