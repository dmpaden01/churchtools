import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSongUsage, shortDate } from '../api/stats';

// Song page: how often it's been used, and when (from published lists).
export default function SongUsage({ songId }) {
  const [usage, setUsage] = useState(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    getSongUsage(songId).then(setUsage).catch(() => {});
  }, [songId]);
  if (!usage) return null;
  const { counts, services, planned } = usage;
  const shown = showAll ? services : services.slice(0, 8);
  return (
    <section className="song-section song-usage">
      <h3>Usage</h3>
      {!counts.total && !planned.length ? (
        <p className="field-hint">Not used in any published list yet.</p>
      ) : (
        <>
          <div className="usage-counts">
            <span><strong>{counts.n3}</strong> in 3 months</span>
            <span><strong>{counts.n6}</strong> in 6 months</span>
            <span><strong>{counts.n12}</strong> in 12 months</span>
            <span><strong>{counts.total}</strong> in all</span>
          </div>
          {planned.length > 0 && (
            <p className="usage-planned">
              Planned: {planned.map((s, i) => (
                <span key={s._id}>{i > 0 && ', '}<Link to={`/songs/lists/${s._id}`}>{shortDate(s.date)} {s.name}</Link></span>
              ))}
            </p>
          )}
          {services.length > 0 && (
            <ul className="usage-services">
              {shown.map((s) => (
                <li key={s._id}><Link to={`/songs/lists/${s._id}`}>{shortDate(s.date)} – {s.name}</Link></li>
              ))}
            </ul>
          )}
          {!showAll && services.length > shown.length && (
            <button type="button" className="link-btn" onClick={() => setShowAll(true)}>Show all {services.length}</button>
          )}
        </>
      )}
    </section>
  );
}
