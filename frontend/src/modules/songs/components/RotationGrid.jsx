import { useState } from 'react';
import { Link } from 'react-router-dom';
import { monthLabel, axisLabel } from './chartUtils';

const level = (n) => (n >= 3 ? 0 : n === 2 ? 1 : n === 1 ? 2 : null);

// The top songs (rows) by month (columns); a cell's shade says how many
// times the song was sung that month - darker = more.
export default function RotationGrid({ rows, months }) {
  const [tip, setTip] = useState(null);
  if (!rows.length || !months.length) return null;
  const keys = months.map((m) => m.month);
  const showTip = (e, r, j) => {
    const box = e.currentTarget.closest('.rot-grid').getBoundingClientRect();
    const cell = e.currentTarget.getBoundingClientRect();
    const n = r.months[j];
    setTip({
      key: `${r._id}-${j}`,
      lines: [`${r.songNumber ? `${r.songNumber} ` : ''}${r.title}`, `${monthLabel(months[j].month, true)}: ${n ? `${n} time${n === 1 ? '' : 's'}` : 'not sung'}`],
      x: Math.max(0, Math.min(cell.left - box.left - 80, box.width - 200)),
      y: cell.bottom - box.top + 6,
    });
  };
  return (
    <figure className="rot-grid" onPointerLeave={() => setTip(null)}>
      <figcaption className="usage-chart-legend">
        <span><i className="band rot-empty" aria-hidden="true" />Not sung</span>
        <span><i className="band band-2" aria-hidden="true" />Once</span>
        <span><i className="band band-1" aria-hidden="true" />Twice</span>
        <span><i className="band band-0" aria-hidden="true" />3+ times</span>
      </figcaption>
      <div className="rot-grid-table" style={{ '--cols': months.length }}>
        {rows.map((r) => (
          <div key={r._id} className="rot-grid-row">
            <Link to={`/songs/${r._id}`} className="usage-chart-label">
              {r.songNumber && <span className="song-row-number">{r.songNumber}</span>}
              <span>{r.title}</span>
            </Link>
            <div className="rot-grid-cells">
              {r.months.map((n, j) => (
                <span
                  key={j}
                  className={`rot-cell band ${level(n) === null ? 'rot-empty' : `band-${level(n)}`}${tip?.key === `${r._id}-${j}` ? ' is-hover' : ''}`}
                  tabIndex={0}
                  role="img"
                  aria-label={`${r.title}, ${monthLabel(months[j].month, true)}: ${n}`}
                  onPointerEnter={(e) => showTip(e, r, j)}
                  onFocus={(e) => showTip(e, r, j)}
                  onBlur={() => setTip(null)}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="rot-grid-row rot-grid-axis" aria-hidden="true">
          <span />
          <div className="rot-grid-cells">
            {months.map((m, j) => <span key={m.month}>{axisLabel(keys, j)}</span>)}
          </div>
        </div>
      </div>
      {tip && (
        <div className="usage-chart-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          {tip.lines.map((l, i) => <div key={i} className={i === 0 ? 'tip-head' : ''}>{l}</div>)}
        </div>
      )}
    </figure>
  );
}
