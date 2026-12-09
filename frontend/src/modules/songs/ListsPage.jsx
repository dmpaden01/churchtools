import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { listLists, listNames, createList, listTitle, nextSunday, today } from './api/lists';
import StatusBadge from './components/StatusBadge';

function NewListForm({ onCancel }) {
  const navigate = useNavigate();
  const [date, setDate] = useState(nextSunday());
  const [name, setName] = useState('Sunday AM');
  const [names, setNames] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { listNames().then(setNames).catch(() => {}); }, []);

  return (
    <form
      className="new-list-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const list = await createList(date, name);
          navigate(`/songs/lists/${list._id}`);
        } catch (err) {
          setError(err.message);
          setBusy(false);
        }
      }}
    >
      {error && <div className="form-error">{error}</div>}
      <label>Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
      <label>
        Service
        <input list="list-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sunday AM" />
        <datalist id="list-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </label>
      <div className="form-actions">
        <button type="submit" className="primary-btn" disabled={busy}>Create list</button>
        <button type="button" className="secondary-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function ListRows({ lists }) {
  return (
    <ul className="list-index">
      {lists.map((l) => (
        <li key={l._id}>
          <Link to={`/songs/lists/${l._id}`} className="list-index-row">
            <span className="list-index-title">{listTitle(l)}</span>
            <StatusBadge status={l.status} />
            <span className="list-index-meta">
              {l.songCount} song{l.songCount === 1 ? '' : 's'}
              {l.updatedByName && ` · last changed by ${l.updatedByName}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Song lists: upcoming first, then past. Leaders can start a new one.
export default function ListsPage() {
  const { meta } = useOutletContext();
  const [lists, setLists] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [showAllPast, setShowAllPast] = useState(false);

  useEffect(() => {
    listLists().then(setLists).catch((err) => setError(err.message));
  }, []);

  const now = today();
  const upcoming = (lists || []).filter((l) => l.date >= now).reverse();
  const past = (lists || []).filter((l) => l.date < now);

  return (
    <div className="lists-page">
      <div className="lists-head">
        <h2>Song lists</h2>
        {meta.canVerify && !creating && (
          <button type="button" className="primary-btn" onClick={() => setCreating(true)}>+ New list</button>
        )}
      </div>
      {creating && <NewListForm onCancel={() => setCreating(false)} />}
      {error && <div className="form-error">{error}</div>}
      {!lists && !error && <p className="family-search-status">Loading...</p>}
      {lists && (
        <>
          <h3>Upcoming</h3>
          {upcoming.length ? <ListRows lists={upcoming} /> : <p className="field-hint">No upcoming lists.</p>}
          <h3>Past</h3>
          {past.length ? <ListRows lists={showAllPast ? past : past.slice(0, 12)} /> : <p className="field-hint">No past lists yet.</p>}
          {!showAllPast && past.length > 12 && (
            <button type="button" className="link-btn" onClick={() => setShowAllPast(true)}>Show all {past.length} past lists</button>
          )}
        </>
      )}
    </div>
  );
}
