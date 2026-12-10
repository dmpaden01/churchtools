import { useState } from 'react';
import { ticks, monthLabel, axisLabel } from './chartUtils';

// Columns per month, optionally stacked. series: [{ key, label, className }]
// (bottom to top); columns: [{ month, values: { [key]: n }, note }].
// Hover/focus a column for its figures.
export default function ColumnChart({ series, columns, height = 140, ariaLabel, total = true }) {
  const [tip, setTip] = useState(null);
  const sums = columns.map((c) => series.reduce((n, s) => n + (c.values[s.key] || 0), 0));
  const axis = ticks(Math.max(...sums, 1));
  const top = axis[axis.length - 1];
  const keys = columns.map((c) => c.month);

  const lines = (c, i) => [
    monthLabel(c.month, true),
    ...(total && series.length > 1 ? [`${sums[i]} in all`] : []),
    ...series.slice().reverse().map((s) => `${s.label}: ${c.values[s.key] || 0}`),
    ...(c.note ? [c.note] : []),
  ];
  const showTip = (e, c, i) => {
    const box = e.currentTarget.closest('.col-chart').getBoundingClientRect();
    const col = e.currentTarget.getBoundingClientRect();
    const x = col.left - box.left + col.width / 2;
    setTip({ i, lines: lines(c, i), x: Math.max(0, Math.min(x - 90, box.width - 190)) });
  };

  return (
    <figure className="col-chart" aria-label={ariaLabel} onPointerLeave={() => setTip(null)}>
      {series.length > 1 && (
        <figcaption className="usage-chart-legend">
          {series.slice().reverse().map((s) => (
            <span key={s.key}><i className={`band ${s.className}`} aria-hidden="true" />{s.label}</span>
          ))}
        </figcaption>
      )}
      <div className="col-chart-body">
        <div className="col-chart-yaxis" style={{ height }}>
          {axis.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{t}</span>)}
        </div>
        <div className="col-chart-plot">
          <div className="col-chart-area" style={{ height }}>
            {axis.slice(1).map((t) => <span key={t} className="col-chart-grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
            {columns.map((c, i) => (
              <div
                key={c.month}
                className={`col-chart-col${tip?.i === i ? ' is-hover' : ''}`}
                tabIndex={0}
                role="img"
                aria-label={lines(c, i).join('. ')}
                onPointerEnter={(e) => showTip(e, c, i)}
                onFocus={(e) => showTip(e, c, i)}
                onBlur={() => setTip(null)}
              >
                <div className="col-chart-stack" style={{ height: `${(sums[i] / top) * 100}%` }}>
                  {series.map((s) => (c.values[s.key] > 0) && (
                    <span key={s.key} className={`band ${s.className}`} style={{ flexGrow: c.values[s.key] }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="col-chart-xaxis">
            {columns.map((c, i) => (
              <span key={c.month}>{axisLabel(keys, i)}</span>
            ))}
          </div>
        </div>
      </div>
      {tip && (
        <div className="usage-chart-tip col-chart-tip" style={{ left: tip.x }} role="tooltip">
          {tip.lines.map((l, i) => <div key={i} className={i === 0 ? 'tip-head' : ''}>{l}</div>)}
        </div>
      )}
    </figure>
  );
}
