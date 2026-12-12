import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSongUsage, shortDate } from '../api/stats';
import ColumnChart from './ColumnChart';
import { lastMonths } from './chartUtils';

// Song page: how often it's been used, and when (from published lists).
export default function SongUsage({ songId, linkLists = true }) {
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
          {counts.total > 0 && (
            <>
              <h4 className="usage-subhead">Uses per month, last 2 years</h4>
              <ColumnChart
                height={90}
                ariaLabel="Uses per month over the last two years"
                series={[{ key: 'n', label: 'Times sung', className: 'band-0' }]}
                columns={lastMonths(usage.today.slice(0, 7), 24).map((month) => ({
                  month,
                  values: { n: services.filter((s) => s.date.startsWith(month)).length },
                }))}
              />
            </>
          )}
          {planned.length > 0 && (
            <p className="usage-planned">
              Planned: {planned.map((s, i) => (
                <span key={s._id}>{i > 0 && ', '}{linkLists ? <Link to={`/songs/lists/${s._id}`}>{shortDate(s.date)} {s.name}</Link> : `${shortDate(s.date)} ${s.name}`}</span>
              ))}
            </p>
          )}
          {services.length > 0 && (
            <ul className="usage-services">
              {shown.map((s) => (
                <li key={s._id}>{linkLists ? <Link to={`/songs/lists/${s._id}`}>{shortDate(s.date)} – {s.name}</Link> : `${shortDate(s.date)} – ${s.name}`}</li>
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
