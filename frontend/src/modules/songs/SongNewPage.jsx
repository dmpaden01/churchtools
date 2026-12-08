import { useState } from 'react';
import { Navigate, useNavigate, useOutletContext } from 'react-router-dom';
import { createSong } from './api/songs';

// Song admins: upload a song's slides (and full score). The slides are
// converted and read on the server, then you land on the new song to check
// and verify what was found.
export default function SongNewPage() {
  const { meta } = useOutletContext();
  const navigate = useNavigate();
  const [slides, setSlides] = useState(null);
  const [score, setScore] = useState(null);
  const [inBook, setInBook] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!meta.canAdmin) return <Navigate to="/songs" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const song = await createSong({ slides, score, inBook });
      navigate(`/songs/${song._id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="song-new-page">
      <h2>Add a song</h2>
      <p className="field-hint">
        The slides are turned into pictures and read for the lyrics, authors and copyright. You&apos;ll then
        see the new song with everything marked amber for checking. The title comes from the file name.
      </p>
      {error && <div className="form-error">{error}</div>}
      <form onSubmit={handleSubmit} className="song-edit-form">
        <div className="field-group">
          <label htmlFor="slides">Slides (.ppt / .pptx) *</label>
          <input id="slides" type="file" accept=".ppt,.pptx,.pps,.ppsx" required onChange={(e) => setSlides(e.target.files[0] || null)} />
        </div>
        <div className="field-group">
          <label htmlFor="score">Full score (.pdf / .ppt / .pptx, optional)</label>
          <input id="score" type="file" accept=".pdf,.ppt,.pptx" onChange={(e) => setScore(e.target.files[0] || null)} />
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={inBook} onChange={(e) => setInBook(e.target.checked)} />
          This song is in our song book (Songs of Faith &amp; Praise) - take the song number from the slides
        </label>
        <div className="form-actions">
          <button type="submit" className="primary-btn" disabled={busy || !slides}>
            {busy ? 'Converting - this can take a minute...' : 'Add song'}
          </button>
        </div>
      </form>
    </div>
  );
}
