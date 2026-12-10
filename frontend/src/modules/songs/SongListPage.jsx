import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { listSongs, getKeywords } from './api/songs';
import useUsageSummary from './components/useUsageSummary';
import { usageHint } from './api/stats';

// Short collection names, shown only when two songs share a title.
const SHORT_SOURCES = { sfp: 'Book', traditional: 'Traditional', contemporary: 'Contemporary' };
const titleKey = (title) => title.toLowerCase().replace(/[^a-z0-9]/g, '');

const FILTERS = [
  ['all', 'All songs'],
  ['book', 'In the book'],
  ['notbook', 'Not in the book'],
  ['unverified', 'Needs verification'],
  ['flagged', 'Problems reported'],
];

// Shows the matching lyric line with the search word highlighted.
function Snippet({ text, q }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <span className="song-row-snippet">{text}</span>;
  return (
    <span className="song-row-snippet">
      {text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}
    </span>
  );
}

// Browse/search the song library: title, lyrics or number.
export default function SongListPage() {
  const { meta } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const filter = params.get('filter') || 'all';
  const keyword = params.get('keyword') || '';
  const sort = params.get('sort') || 'title';
  const [typed, setTyped] = useState(q);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [keywords, setKeywords] = useState([]);
  const usage = useUsageSummary();

  const setParam = (name, value) => {
    const next = new URLSearchParams(params);
    if (value && value !== 'all' && !(name === 'sort' && value === 'title')) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  // Search as you type, a moment after typing stops.
  useEffect(() => {
    const value = typed.trim();
    if (value === q) return undefined;
    const timer = setTimeout(() => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('q', value); else next.delete('q');
        return next;
      }, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [typed, q, setParams]);

  useEffect(() => {
    let cancelled = false;
    listSongs({ q, filter, keyword })
      .then((result) => { if (!cancelled) { setData(result); setError(null); } })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [q, filter, keyword]);

  useEffect(() => {
    getKeywords().then(setKeywords).catch(() => {});
  }, []);

  const songs = useMemo(() => {
    if (!data) return [];
    const list = [...data.songs];
    if (sort === 'number') {
      list.sort((a, b) => (a.songNumber ?? Infinity) - (b.songNumber ?? Infinity) || a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
    }
    // When searching, title matches come before lyrics-only matches.
    return [...list.filter((s) => !s.snippet), ...list.filter((s) => s.snippet)];
  }, [data, sort]);

  const sharedTitles = useMemo(() => {
    const counts = new Map();
    for (const song of songs) counts.set(titleKey(song.title), (counts.get(titleKey(song.title)) || 0) + 1);
    return new Set([...counts].filter(([, n]) => n > 1).map(([key]) => key));
  }, [songs]);

  return (
    <div className="songs-page">
      <div className="songs-toolbar">
        <input
          type="search"
          className="songs-search"
          placeholder="Search title, lyrics or number..."
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoFocus
        />
        <select value={filter} onChange={(e) => setParam('filter', e.target.value)} aria-label="Show">
          {FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {keywords.length > 0 && (
          <select value={keyword} onChange={(e) => setParam('keyword', e.target.value)} aria-label="Keyword">
            <option value="">Any keyword</option>
            {keywords.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
        {meta.canAdmin && <Link to="/songs/new" className="secondary-btn songs-add">+ Add song</Link>}
        <div className="songs-sort" role="group" aria-label="Sort by">
          <button type="button" className={sort === 'title' ? 'active' : ''} onClick={() => setParam('sort', 'title')}>A–Z</button>
          <button type="button" className={sort === 'number' ? 'active' : ''} onClick={() => setParam('sort', 'number')}>Number</button>
        </div>
      </div>

      {data && (
        <p className="songs-summary">
          {songs.length === data.totals.total ? `${data.totals.total} songs` : `${songs.length} of ${data.totals.total} songs`}
          {meta.canVerify && ` · ${data.totals.verified} fully verified`}
        </p>
      )}
      {error && <div className="form-error">{error}</div>}
      {!data && !error && <p className="family-search-status">Loading...</p>}
      {data && songs.length === 0 && <p className="family-search-status">No songs match.</p>}

      <ul className="song-list">
        {songs.map((song) => (
          <li key={song._id}>
            <Link to={`/songs/${song._id}`} className="song-row">
              <span className="song-row-number">{song.songNumber ?? ''}</span>
              <span className="song-row-main">
                <span className="song-row-title">
                  {song.title}
                  {sharedTitles.has(titleKey(song.title)) && (
                    <span className="source-pill">{SHORT_SOURCES[song.source]}</span>
                  )}
                  {song.unverifiedCount > 0 && (
                    <span className="unverified-dot" title={`${song.unverifiedCount} field${song.unverifiedCount > 1 ? 's' : ''} not verified yet`} />
                  )}
                  {song.flagCount > 0 && <span className="flag-badge" title="Problem reported">!</span>}
                </span>
                {song.snippet
                  ? <Snippet text={song.snippet} q={q} />
                  : song.firstLine && <span className="song-row-first-line">{song.firstLine}</span>}
                {usageHint(usage[song._id]) && <span className="usage-hint">{usageHint(usage[song._id])}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
