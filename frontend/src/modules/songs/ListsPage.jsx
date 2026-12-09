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
  const [showAllPast, setShowAllPast] = useState(false);
  const flash = useLocation().state?.flash;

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
        {meta.canVerify && <Link to="/songs/lists/new" className="primary-btn">+ New list</Link>}
      </div>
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
