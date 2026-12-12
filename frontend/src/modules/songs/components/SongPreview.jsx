import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { getSong, slideImageUrls, fileUrl } from '../api/songs';
import SlideViewer from './SlideViewer';
import Lyrics from './Lyrics';
import PitchButtons from './PitchButtons';

const keyLabel = (k) => (k.endsWith('m') ? `${k.slice(0, -1)} minor` : `${k} major`);

// Read-only look at a song (slides, lyrics, key) without leaving the list
// being built. `onAdd` shows an "Add to list" button (from the song search).
// Which sections are open, remembered per person on this device - e.g.
// lyrics only as a foldback display, or slides only. Slides open by default.
const DEFAULT_OPEN = { slides: true, lyrics: false };

function usePreviewSections() {
  const userId = useOutletContext()?.user?.id || 'anyone';
  const storageKey = `songs.preview.${userId}`;
  const [open, setOpen] = useState(() => {
    try { return { ...DEFAULT_OPEN, ...JSON.parse(localStorage.getItem(storageKey) || '{}') }; } catch { return DEFAULT_OPEN; }
  });
  const toggle = (section, isOpen) => setOpen((prev) => {
    if (prev[section] === isOpen) return prev;
    const next = { ...prev, [section]: isOpen };
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* not remembered */ }
    return next;
  });
  return [open, toggle];
}

export default function SongPreview({ songId, onClose, onAdd, closeLabel = 'Close' }) {
  const canDownload = useOutletContext()?.meta?.canDownload;
  const [song, setSong] = useState(null);
  const [error, setError] = useState(null);
  const [open, toggle] = usePreviewSections();

  useEffect(() => {
    getSong(songId).then(setSong).catch((err) => setError(err.message));
  }, [songId]);

  // Escape goes back, unless something on top (the full-size slide) took it.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="song-preview">
      <div className="song-preview-bar">
        <button type="button" className="secondary-btn" onClick={onClose}>‹ {closeLabel}</button>
        {onAdd && song && <button type="button" className="primary-btn" onClick={() => onAdd(song)}>Add to list</button>}
      </div>
      {error && <div className="form-error">{error}</div>}
      {!song && !error && <p className="family-search-status">Loading...</p>}
      {song && (
        <>
          <h3 className="song-preview-title">
            {song.songNumber && <span className="song-title-number">{song.songNumber}</span>}
            {song.title}
          </h3>
          <p className="song-preview-meta">
            {[song.key && `Key ${keyLabel(song.key)}`, song.firstNote && `starts on ${song.firstNote}`, song.authors].filter(Boolean).join(' · ')}
            {' · '}
            <a href={`/songs/${song._id}`} target="_blank" rel="noreferrer">Open song page ↗</a>
          </p>
          <p className="song-preview-downloads">
            {canDownload && song.files?.slides && <a className="secondary-btn" href={fileUrl(song, song.files.slides.filename, true)}>Download slides</a>}
            {canDownload && song.files?.score && <a className="secondary-btn" href={fileUrl(song, song.files.score.filename)} target="_blank" rel="noreferrer">Full score</a>}
          </p>
          {(song.key || song.firstNote) && (
            <div className="song-preview-pitch"><PitchButtons song={song} /></div>
          )}
          <details className="preview-section" open={open.slides} onToggle={(e) => toggle('slides', e.currentTarget.open)}>
            <summary><h4>Slides</h4></summary>
            <SlideViewer urls={slideImageUrls(song)} title={song.title} />
          </details>
          <details className="preview-section" open={open.lyrics} onToggle={(e) => toggle('lyrics', e.currentTarget.open)}>
            <summary><h4>Lyrics</h4></summary>
            <Lyrics lyrics={song.lyrics} />
          </details>
        </>
      )}
    </div>
  );
}
