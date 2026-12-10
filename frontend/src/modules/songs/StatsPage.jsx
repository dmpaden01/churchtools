import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { getStats, getCcliReport, ccliCsvUrl, shortDate } from './api/stats';
import { getKeywords } from './api/songs';
import { today } from './api/lists';
import UsageChart from './components/UsageChart';
import ColumnChart from './components/ColumnChart';
import RotationGrid from './components/RotationGrid';
import { monthLabel } from './components/chartUtils';

const SOURCE_CLASS = { sfp: 'cat-0', traditional: 'cat-1', contemporary: 'cat-2' };
const serviceNote = (m) => `${m.services} service${m.services === 1 ? '' : 's'}`;

// Month-by-month charts under "Most used": rotation grid, variety and
// collection mix, plus the same figures as a table.
function MonthCharts({ data, meta, source }) {
  const { months, grid } = data;
  if (!months.length) return null;
  const sources = Object.keys(SOURCE_CLASS).filter((k) => months.some((m) => m.bySource[k]));
  return (
    <>
      <h3>Song rotation</h3>
      <p className="field-hint">The {grid.length} most used songs, month by month.</p>
      <RotationGrid rows={grid} months={months} />

      <h3>Variety</h3>
      <p className="field-hint">Different songs sung each month, and how many were sung for the first time in any list.</p>
      <ColumnChart
        ariaLabel="Different songs sung each month"
        series={[
          { key: 'before', label: 'Sung before', className: 'band-2' },
          { key: 'firstTime', label: 'First time', className: 'band-0' },
        ]}
        columns={months.map((m) => ({ month: m.month, values: { before: m.distinct - m.firstTime, firstTime: m.firstTime }, note: serviceNote(m) }))}
      />

      {!source && sources.length > 1 && (
        <>
          <h3>Collection mix</h3>
          <p className="field-hint">Songs sung each month by collection.</p>
          <ColumnChart
            ariaLabel="Songs sung each month by collection"
            series={sources.map((k) => ({ key: k, label: meta.sources[k] || k, className: SOURCE_CLASS[k] }))}
            columns={months.map((m) => ({ month: m.month, values: m.bySource, note: serviceNote(m) }))}
          />
        </>
      )}

      <details className="stats-table">
        <summary>Month-by-month numbers</summary>
        <div className="ccli-table-wrap">
          <table className="ccli-table">
            <thead>
              <tr>
                <th>Month</th><th>Services</th><th>Different songs</th><th>First time</th>
                {sources.map((k) => <th key={k}>{meta.sources[k] || k}</th>)}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td>{monthLabel(m.month, true)}</td><td>{m.services}</td><td>{m.distinct}</td><td>{m.firstTime}</td>
                  {sources.map((k) => <td key={k}>{m.bySource[k] || 0}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function monthsAgo(n) {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function SongLink({ song }) {
  return (
    <Link to={`/songs/${song._id}`} className="stats-song">
      {song.songNumber && <span className="song-row-number">{song.songNumber}</span>}
      <span>{song.title}</span>
    </Link>
  );
}

function Usage({ meta }) {
  const [period, setPeriod] = useState('3');
  const [from, setFrom] = useState(monthsAgo(3));
  const [to, setTo] = useState(today());
  const [source, setSource] = useState('');
  const [keyword, setKeyword] = useState('');
  const [keywords, setKeywords] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState('chart');

  useEffect(() => { getKeywords().then(setKeywords).catch(() => {}); }, []);
  useEffect(() => {
    const params = period === 'custom' ? { from, to } : { months: period };
    getStats({ ...params, source, keyword }).then((d) => { setData(d); setError(null); }).catch((err) => setError(err.message));
  }, [period, from, to, source, keyword]);

  return (
    <section className="song-section">
      <div className="stats-controls">
        <div className="songs-sort" role="group" aria-label="Period">
          {[['3', '3 months'], ['6', '6 months'], ['12', '12 months'], ['custom', 'Dates…']].map(([v, l]) => (
            <button key={v} type="button" className={period === v ? 'active' : ''} onClick={() => setPeriod(v)}>{l}</button>
          ))}
        </div>
        {period === 'custom' && (
          <span className="stats-dates">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
            to
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
          </span>
        )}
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Collection">
          <option value="">All collections</option>
          {Object.entries(meta.sources).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {keywords.length > 0 && (
          <select value={keyword} onChange={(e) => setKeyword(e.target.value)} aria-label="Keyword">
            <option value="">Any keyword</option>
            {keywords.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
      </div>
      {error && <div className="form-error">{error}</div>}
      {data && (
        <>
          <p className="songs-summary">
            {data.services} published service{data.services === 1 ? '' : 's'} from {shortDate(data.period.from)} to {shortDate(data.period.to)}
            {' · '}{data.used.length} song{data.used.length === 1 ? '' : 's'} used
          </p>
          <div className="stats-heading">
            <h3>Most used</h3>
            {data.used.length > 0 && (
              <div className="songs-sort" role="group" aria-label="Show as">
                {[['chart', 'Chart'], ['list', 'List']].map(([v, l]) => (
                  <button key={v} type="button" className={view === v ? 'active' : ''} onClick={() => setView(v)}>{l}</button>
                ))}
              </div>
            )}
          </div>
          {!data.used.length ? <p className="field-hint">No songs used in this period.</p> : view === 'chart' ? (
            <UsageChart rows={data.used} months={period === 'custom' ? null : Number(period)} />
          ) : (
            <ol className="stats-list">
              {data.used.map((s) => (
                <li key={s._id}>
                  <span className="stats-count">{s.count}×</span>
                  <SongLink song={s} />
                  <span className="stats-last">last {shortDate(s.last)}</span>
                </li>
              ))}
            </ol>
          )}
          <MonthCharts data={data} meta={meta} source={source} />
          <h3>Used before, but not in this period</h3>
          {!data.notLately.length ? (
            <p className="field-hint">None yet - songs show here once they&apos;ve been used, but not in the period chosen.</p>
          ) : (
            <>
              <p className="field-hint">Longest since last used first.</p>
              <ul className="stats-list">
                {data.notLately.map((s) => (
                  <li key={s._id}>
                    <SongLink song={s} />
                    <span className="stats-last">last {shortDate(s.last)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function CcliReport() {
  const [from, setFrom] = useState(monthsAgo(6));
  const [to, setTo] = useState(today());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!from || !to) return;
    getCcliReport(from, to).then((d) => { setData(d); setError(null); }).catch((err) => setError(err.message));
  }, [from, to]);

  const needsWork = data ? data.rows.filter((r) => r.attention).length : 0;
  return (
    <section className="song-section ccli-report">
      <h2>CCLI report</h2>
      <p className="field-hint">
        Every use of a song in published lists in the period. Songs are left out only when marked public domain
        <em> and</em> verified; anything not yet verified is included and marked.
      </p>
      <div className="stats-controls">
        <span className="stats-dates">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          to
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </span>
        {data && data.rows.length > 0 && <a className="primary-btn" href={ccliCsvUrl(from, to)}>Download CSV</a>}
      </div>
      {error && <div className="form-error">{error}</div>}
      {data && (
        <>
          <p className="songs-summary">
            {data.services} service{data.services === 1 ? '' : 's'} · {data.rows.length} song{data.rows.length === 1 ? '' : 's'} to report
            {data.excludedPublicDomain > 0 && ` · ${data.excludedPublicDomain} verified public domain left out`}
            {needsWork > 0 && <> · <strong className="ccli-needs">{needsWork} need attention</strong></>}
          </p>
          {data.rows.length > 0 && (
            <div className="ccli-table-wrap">
              <table className="ccli-table">
                <thead><tr><th>CCLI #</th><th>Song</th><th>Uses</th><th>Note</th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r._id} className={r.attention ? 'is-attention' : ''}>
                      <td>{r.ccliNumber || '–'}</td>
                      <td><SongLink song={r} /><div className="ccli-authors">{r.authors}</div></td>
                      <td>{r.uses}</td>
                      <td>{r.attention || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// Statistics from published song lists (a list counts from its service
// date, once that's come). CCLI report for song admins.
export default function StatsPage() {
  const { meta } = useOutletContext();
  return (
    <div className="stats-page">
      <h2>Song statistics</h2>
      <Usage meta={meta} />
      {meta.canAdmin && <CcliReport />}
    </div>
  );
}
