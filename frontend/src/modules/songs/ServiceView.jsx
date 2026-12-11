import { listTitle } from './api/lists';
import PitchButtons from './components/PitchButtons';
import KidsSheetLink from './components/KidsSheetLink';
import ZipButton from './components/ZipButton';
import useWakeLock, { wakeLockSupported } from './components/useWakeLock';

const formatWhen = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// View mode for a published list, tuned for a phone while leading: nothing
// can be changed by a stray tap. Shows the published version (what the
// slides were made from). Tap a song for its preview (lyrics / slides);
// pitch buttons; notes under each entry. Leaders get Edit.
export default function ServiceView({ list, onEdit, onPreview, onUpdated }) {
  const [keepOn, setKeepOn] = useWakeLock();
  const pub = list.published;
  return (
    <div className="service-view">
      <div className="service-view-head">
        <h2>{listTitle(pub)}</h2>
        {list.canEdit && <button type="button" className="secondary-btn" onClick={onEdit}>Edit</button>}
      </div>
      <p className="field-hint">Published by {pub.byName}, {formatWhen(pub.at)}</p>
      {list.canEdit && list.status === 'changed' && (
        <p className="service-view-changes">
          There are saved changes that haven&apos;t been published yet. <button type="button" className="link-btn" onClick={onEdit}>See them in the editor</button>
        </p>
      )}
      {wakeLockSupported && (
        <label className="keep-on">
          <input type="checkbox" checked={keepOn} onChange={(e) => setKeepOn(e.target.checked)} />
          Keep screen on
        </label>
      )}

      <ol className="service-items">
        {pub.items.map((item) => (
          <li key={item._id} className={`service-item is-${item.kind}`}>
            {item.kind === 'item' ? (
              <div className="service-item-label">{item.label}</div>
            ) : (
              <>
                <div className="service-item-song">
                  {item.song.songNumber && <span className="service-item-number">{item.song.songNumber}</span>}
                  {item.song.missing
                    ? <span>{item.song.title}</span>
                    : <button type="button" className="service-item-title" onClick={() => onPreview(item.song._id)}>{item.song.title}</button>}
                </div>
                <PitchButtons song={item.song} />
              </>
            )}
            {item.note && <div className="service-item-note">{item.note}</div>}
          </li>
        ))}
      </ol>
      <ZipButton list={list} items={pub.items} published />
      <KidsSheetLink list={list} onUpdated={onUpdated} />
    </div>
  );
}
