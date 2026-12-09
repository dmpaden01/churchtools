import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { listLists, listTitle, today } from './api/lists';
import StatusBadge from './components/StatusBadge';

function ListRows({ lists }) {
  return (
    <ul className="list-index">
      {lists.map((l) => (
        <li key={l._id}>
          <Link to={`/songs/lists/${l._id}`} className={`list-index-row is-${l.status}`}>
            <span className="list-index-title">{listTitle(l)}</span>
            <StatusBadge status={l.status} />
            <span className="list-index-meta">
              {l.songCount} song{l.songCount === 1 ? '' : 's'}
              {l.createdByName && ` · by ${l.mine ? 'you' : l.createdByName}`}
              {l.updatedByName && l.updatedByName !== l.createdByName && ` · last changed by ${l.updatedByName}`}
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
  const [showAllPast, setShowAllPast] = useState(false);
  const flash = useLocation().state?.flash;
  const [onlyMine, setOnlyMine] = useState(() => {
    try { return localStorage.getItem('songs.listsOnlyMine') === 'true'; } catch { return false; }
  });
  const chooseMine = (value) => {
    setOnlyMine(value);
    try { localStorage.setItem('songs.listsOnlyMine', String(value)); } catch { /* not remembered */ }
  };

  useEffect(() => {
    listLists().then(setLists).catch((err) => setError(err.message));
  }, []);

  const now = today();
  const shown = (lists || []).filter((l) => !onlyMine || l.mine);
  const upcoming = shown.filter((l) => l.date >= now).reverse();
  const past = shown.filter((l) => l.date < now);

  return (
    <div className="lists-page">
      <div className="lists-head">
        <h2>Song lists</h2>
        {meta.canVerify && <Link to="/songs/lists/new" className="primary-btn">+ New list</Link>}
      </div>
      {meta.canVerify && (
        <div className="songs-sort lists-filter" role="group" aria-label="Show">
          <button type="button" className={onlyMine ? '' : 'active'} onClick={() => chooseMine(false)}>All lists</button>
          <button type="button" className={onlyMine ? 'active' : ''} onClick={() => chooseMine(true)}>My lists</button>
        </div>
      )}
      {flash && <div className="form-success">{flash}</div>}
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
