import { useEffect, useRef, useState } from 'react';
import useBackClose from './useBackClose';

// The usual video-player icons: corner brackets pointing out (enter full
// screen) or in (leave it).
const FullscreenIcon = ({ exit }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {exit
      ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
      : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
  </svg>
);

const canFullscreen = () => Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);

// Slide thumbnails; tapping one opens a presentation-style viewer: the slide
// as large as the screen allows (keeping its shape), tap the left half for
// the previous slide and the right half for the next (or swipe), "3 / 10"
// to show where you are. The ⤢ button goes true full screen and, where the
// phone allows (Android), turns it to landscape. ✕, Escape or Back closes.
export default function SlideViewer({ urls, title }) {
  const [open, setOpen] = useState(null);
  const [full, setFull] = useState(false);
  const viewer = useRef(null);
  const touchX = useRef(null);
  const swiped = useRef(false);
  // The ✕ / ⤢ buttons fade out after a moment so they don't cover the
  // slide; any tap brings them back briefly. The page count stays.
  const [controls, setControls] = useState(true);
  const hideTimer = useRef(null);
  const showControls = () => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 2500);
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  useEffect(() => { if (open !== null) showControls(); }, [open === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setOpen(null);
  };
  useBackClose(open !== null, () => setOpen(null));

  const go = (step) => setOpen((i) => Math.min(urls.length - 1, Math.max(0, i + step)));

  useEffect(() => {
    if (open === null) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) { e.preventDefault(); close(); }
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    };
    // Capture phase: handled before the song preview underneath sees it.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track full screen (it can also be left with the phone's Back button).
  useEffect(() => {
    const onChange = () => {
      const isFull = Boolean(document.fullscreenElement);
      setFull(isFull);
      if (!isFull) window.screen.orientation?.unlock?.();
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFull = async () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      await viewer.current.requestFullscreen({ navigationUI: 'hide' });
      await window.screen.orientation?.lock?.('landscape').catch(() => {});
    } catch { /* not allowed here */ }
  };

  if (!urls.length) return <p className="family-search-status">No slides.</p>;

  return (
    <>
      <p className="field-hint slide-hint">Tap a slide to show the slides one at a time, as big as your screen allows (tap the right or left side to move between them).</p>
      <div className="slide-grid">
        {urls.map((url, i) => (
          <button type="button" key={url} className="slide-thumb" onClick={() => setOpen(i)} aria-label={`Slide ${i + 1}`}>
            <img src={url} alt={`${title} - slide ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="slide-viewer" ref={viewer} role="dialog" aria-modal="true" aria-label={`${title} slides`}>
          <div
            className="slide-viewer-stage"
            onClick={(e) => {
              showControls();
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
            <img src={urls[open]} alt={`${title} - slide ${open + 1}`} draggable={false} />
          </div>
          <span className="slide-viewer-count">{open + 1} / {urls.length}</span>
          <div className={`slide-viewer-buttons${controls ? '' : ' is-hidden'}`} onPointerDown={showControls}>
            {canFullscreen() && (
              <button type="button" onClick={toggleFull} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'}>
                <FullscreenIcon exit={full} />
              </button>
            )}
            <button type="button" onClick={close} aria-label="Close" title="Close">✕</button>
          </div>
          {/* Preload the neighbours so tapping through is instant. */}
          {[open - 1, open + 1].filter((i) => i >= 0 && i < urls.length).map((i) => (
            <link key={i} rel="preload" as="image" href={urls[i]} />
          ))}
        </div>
      )}
    </>
  );
}
