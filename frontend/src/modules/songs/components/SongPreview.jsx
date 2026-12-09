import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { getSong, slideImageUrls } from '../api/songs';
import SlideViewer from './SlideViewer';
import Lyrics from './Lyrics';
import PitchButtons from './PitchButtons';
import OctaveToggle from './OctaveToggle';

const keyLabel = (k) => (k.endsWith('m') ? `${k.slice(0, -1)} minor` : `${k} major`);

// Read-only look at a song (slides, lyrics, key) without leaving the list
// being built. `onAdd` shows an "Add to list" button (from the song search).
export default function SongPreview({ songId, onClose, onAdd, onSongChange, closeLabel = 'Close' }) {
  const [song, setSong] = useState(null);
  const [error, setError] = useState(null);
  const canEdit = Boolean(useOutletContext()?.meta?.editable.includes('pitchOctave'));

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
          {(song.key || song.firstNote) && (
            <div className="song-preview-pitch">
              <PitchButtons song={song} />
              <OctaveToggle song={song} canEdit={canEdit} onChange={(updated) => { setSong(updated); onSongChange?.(updated); }} />
            </div>
          )}
          <SlideViewer urls={slideImageUrls(song)} title={song.title} />
          <details className="song-preview-lyrics">
            <summary>Lyrics</summary>
            <Lyrics lyrics={song.lyrics} />
          </details>
        </>
      )}
    </div>
  );
}
