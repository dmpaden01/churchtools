import { useState } from 'react';
import { Link } from 'react-router-dom';
import { shortDate } from '../api/stats';

// Parts of a bar, most recent first (darkest).
const BANDS = {
  6: ['Last 3 months', '3–6 months ago'],
  12: ['Last 3 months', '3–6 months ago', '6–12 months ago'],
};

// Clean axis ticks: 0, step, 2·step… with step 1, 2, 5, 10…
function ticks(max) {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  const out = [];
  for (let t = 0; t <= max; t += step) out.push(t);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

// Horizontal bars: times each song was used in the period, most used
// first. In the 6/12-month views each bar is split by how recently the
// uses were, so songs in current rotation stand out from ones fading out.
export default function UsageChart({ rows, months, limit = 15 }) {
  const [showAll, setShowAll] = useState(false);
  const [tip, setTip] = useState(null);
  if (!rows.length) return null;
  const shown = showAll ? rows : rows.slice(0, limit);
  const axis = ticks(shown[0].count);
  const top = axis[axis.length - 1];
  const bandNames = rows[0].bands ? BANDS[months] : null;
  const pct = (n) => `${(n / top) * 100}%`;

  const describe = (r) => [
    `${r.songNumber ? `${r.songNumber} ` : ''}${r.title}: ${r.count} time${r.count === 1 ? '' : 's'}`,
    ...(bandNames ? r.bands.map((n, i) => `${bandNames[i]}: ${n}`) : []),
    `Last used ${shortDate(r.last)}`,
  ];
  const showTip = (e, r) => {
    const box = e.currentTarget.closest('.usage-chart').getBoundingClientRect();
    const mark = e.currentTarget.getBoundingClientRect();
    setTip({ id: r._id, lines: describe(r), x: Math.min(mark.right - box.left + 8, box.width - 190), y: mark.top - box.top });
  };

  return (
    <figure className="usage-chart" onPointerLeave={() => setTip(null)}>
      {bandNames && (
        <figcaption className="usage-chart-legend">
          {bandNames.map((name, i) => (
            <span key={name}><i className={`band band-${i}`} aria-hidden="true" />{name}</span>
          ))}
        </figcaption>
      )}
      <div className="usage-chart-rows">
        {shown.map((r) => (
          <div key={r._id} className={`usage-chart-row${tip?.id === r._id ? ' is-hover' : ''}`}>
            <Link to={`/songs/${r._id}`} className="usage-chart-label">
              {r.songNumber && <span className="song-row-number">{r.songNumber}</span>}
              <span>{r.title}</span>
            </Link>
            <div className="usage-chart-track">
              {axis.slice(1).map((t) => <span key={t} className="usage-chart-grid" style={{ left: pct(t) }} />)}
              <div
                className="usage-chart-bar"
                style={{ width: pct(r.count) }}
                tabIndex={0}
                role="img"
                aria-label={describe(r).join('. ')}
                onPointerEnter={(e) => showTip(e, r)}
                onFocus={(e) => showTip(e, r)}
                onBlur={() => setTip(null)}
              >
                {(r.bands || [r.count]).map((n, i) => n > 0 && (
                  <span key={i} className={`band band-${r.bands ? i : 0}`} style={{ flexGrow: n }} />
                ))}
              </div>
              <span className="usage-chart-value" style={{ left: pct(r.count) }}>{r.count}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="usage-chart-axis" aria-hidden="true">
        <span />
        <div className="usage-chart-ticks">
          {axis.map((t) => <span key={t} style={{ left: pct(t) }}>{t}</span>)}
        </div>
      </div>
      {tip && (
        <div className="usage-chart-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          {tip.lines.map((l, i) => <div key={i} className={i === 0 ? 'tip-head' : ''}>{l}</div>)}
        </div>
      )}
      {rows.length > limit && (
        <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
          {showAll ? `Show top ${limit}` : `Show all ${rows.length}`}
        </button>
      )}
    </figure>
  );
}
