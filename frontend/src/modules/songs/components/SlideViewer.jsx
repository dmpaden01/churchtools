import { useEffect, useState } from 'react';

// Slide thumbnails; clicking one opens it full size, with previous/next
// (buttons, arrow keys or swiping) and Escape/tap outside to close.
export default function SlideViewer({ urls, title }) {
  const [open, setOpen] = useState(null);
  const [touchX, setTouchX] = useState(null);

  useEffect(() => {
    if (open === null) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(null); }
      if (e.key === 'ArrowRight') setOpen((i) => Math.min(urls.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setOpen((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, urls.length]);

  if (!urls.length) return <p className="family-search-status">No slides.</p>;

  return (
    <>
      <div className="slide-grid">
        {urls.map((url, i) => (
          <button type="button" key={url} className="slide-thumb" onClick={() => setOpen(i)} aria-label={`Slide ${i + 1}`}>
            <img src={url} alt={`${title} - slide ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      {open !== null && (
        <div
          className="slide-viewer"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}
          onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX === null) return;
            const dx = e.changedTouches[0].clientX - touchX;
            if (dx < -40) setOpen((i) => Math.min(urls.length - 1, i + 1));
            if (dx > 40) setOpen((i) => Math.max(0, i - 1));
            setTouchX(null);
          }}
        >
          <img src={urls[open]} alt={`${title} - slide ${open + 1}`} />
          <div className="slide-viewer-bar">
            <button type="button" onClick={() => setOpen(Math.max(0, open - 1))} disabled={open === 0}>‹ Prev</button>
            <span>{open + 1} / {urls.length}</span>
            <button type="button" onClick={() => setOpen(Math.min(urls.length - 1, open + 1))} disabled={open === urls.length - 1}>Next ›</button>
            <button type="button" onClick={() => setOpen(null)}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}
