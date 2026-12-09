import { useEffect, useMemo, useState } from 'react';
import { listSongs } from '../api/songs';

// Pop-up song search for adding a song to a list: title, lyrics or
// number; in the book or not; A-Z or by number.
export default function SongPicker({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('title');
  const [songs, setSongs] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      listSongs({ q: q.trim(), filter }).then((r) => setSongs(r.songs)).catch(() => setSongs([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [q, filter]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sorted = useMemo(() => {
    const list = [...(songs || [])];
    if (sort === 'number') list.sort((a, b) => (a.songNumber ?? Infinity) - (b.songNumber ?? Infinity) || a.title.localeCompare(b.title));
    else list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
    // Title matches before lyrics-only matches.
    return [...list.filter((s) => !s.snippet), ...list.filter((s) => s.snippet)].slice(0, 200);
  }, [songs, sort]);

  return (
    <div className="picker-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="picker" role="dialog" aria-modal="true" aria-label="Add a song">
        <div className="picker-head">
          <input type="search" placeholder="Search title, lyrics or number..." value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <button type="button" className="secondary-btn" onClick={onClose}>Close</button>
        </div>
        <div className="picker-controls">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show">
            <option value="all">All songs</option>
            <option value="book">In the book</option>
            <option value="notbook">Not in the book</option>
          </select>
          <div className="songs-sort" role="group" aria-label="Sort by">
            <button type="button" className={sort === 'title' ? 'active' : ''} onClick={() => setSort('title')}>A–Z</button>
            <button type="button" className={sort === 'number' ? 'active' : ''} onClick={() => setSort('number')}>Number</button>
          </div>
        </div>
        <ul className="picker-results">
          {songs === null && <li className="field-hint">Loading...</li>}
          {songs && !sorted.length && <li className="field-hint">No songs match.</li>}
          {sorted.map((s) => (
            <li key={s._id}>
              <button type="button" className="picker-row" onClick={() => onPick(s)}>
                <span className="song-row-number">{s.songNumber ?? ''}</span>
                <span className="song-row-main">
                  <span className="song-row-title">{s.title}</span>
                  <span className="song-row-first-line">{s.snippet || s.firstLine}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
