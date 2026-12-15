import { useEffect, useRef, useState } from 'react';
import Lyrics from './Lyrics';
import useBackClose from './useBackClose';

// Checking or editing lyrics against the slides without scrolling back and
// forth: one slide on top (‹ › buttons, tap a side, or swipe), the lyrics
// below in their own scroll area. On a wide screen the two sit side by side.
export default function LyricsCheck({
  song, urls, startEditing, canEdit, canVerify, verified, doubtful, onSave, onVerify, onClose,
}) {
  const [editing, setEditing] = useState(startEditing);
  const [value, setValue] = useState(song.lyrics || '');
  const [slide, setSlide] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const touchX = useRef(null);
  const swiped = useRef(false);
  const dirty = editing && value !== (song.lyrics || '');

  useBackClose(true, onClose);
  // The page underneath shouldn't scroll while this is open.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, []);

  const go = (step) => setSlide((i) => Math.min(urls.length - 1, Math.max(0, i + step)));
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'TEXTAREA') return; // arrows move the cursor there
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [urls.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (dirty && !window.confirm('Close without saving your lyric changes?')) return;
    onClose();
  };

  return (
    <div className="lyrics-check" role="dialog" aria-modal="true" aria-label={`${song.title} - lyrics and slides`}>
      <div className="lyrics-check-head">
        <strong className="lyrics-check-title">{song.title}</strong>
        <div className="lyrics-check-actions">
          {editing ? (
            <>
              <button type="button" className="secondary-btn" disabled={busy} onClick={() => { setValue(song.lyrics || ''); setEditing(false); if (startEditing) onClose(); }}>Cancel</button>
              <button type="button" className="primary-btn" disabled={busy} onClick={() => run(async () => { await onSave(value); setEditing(false); })}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </>
          ) : (
            <>
              {canEdit && <button type="button" className="secondary-btn" onClick={() => setEditing(true)}>Edit</button>}
              {canVerify && !verified && (
                <button type="button" className="verify-btn" disabled={busy} onClick={() => run(onVerify)}>Looks right</button>
              )}
              <button type="button" className="secondary-btn" onClick={close} aria-label="Close">✕</button>
            </>
          )}
        </div>
      </div>
      {error && <div className="form-error lyrics-check-error">{error}</div>}
      <div className="lyrics-check-body">
        <div
          className="lyrics-check-slide"
          onClick={(e) => {
            if (swiped.current) { swiped.current = false; return; }
            const r = e.currentTarget.getBoundingClientRect();
            go(e.clientX < r.left + r.width / 2 ? -1 : 1);
          }}
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; swiped.current = false; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            if (Math.abs(dx) > 40) { swiped.current = true; go(dx < 0 ? 1 : -1); }
            touchX.current = null;
          }}
        >
          {urls.length ? (
            <>
              <img src={urls[slide]} alt={`${song.title} - slide ${slide + 1}`} draggable={false} />
              <button type="button" className="lyrics-check-nav is-prev" disabled={slide === 0} onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Previous slide">‹</button>
              <button type="button" className="lyrics-check-nav is-next" disabled={slide === urls.length - 1} onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Next slide">›</button>
              <span className="lyrics-check-count">{slide + 1} / {urls.length}</span>
            </>
          ) : <p className="field-empty">No slides.</p>}
        </div>
        <div className={`lyrics-check-text${editing ? ' is-editing' : ''}`}>
          {editing ? (
            <>
              <span className="field-hint">One section per block, headed like [Verse 1] or [Chorus]. Saving marks the lyrics as checked by you.</span>
              <textarea className="lyrics-input" value={value} onChange={(e) => setValue(e.target.value)} autoFocus spellCheck />
            </>
          ) : (
            <Lyrics lyrics={song.lyrics} doubtful={verified ? [] : doubtful} />
          )}
        </div>
      </div>
    </div>
  );
}
