import { useState } from 'react';
import { updateSong } from '../api/songs';

// Middle / High for a song's pitch buttons, saved on the song (so it's the
// same for everyone and in every list). Read-only for people who can't
// edit songs. onChange(updatedSong) after saving.
export default function OctaveToggle({ song, canEdit, onChange }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const octave = song.pitchOctave || 'middle';
  if (!canEdit) return octave === 'high' ? <span className="octave-toggle">High octave</span> : null;

  const choose = async (value) => {
    if (value === octave || saving) return;
    setSaving(true);
    setError(null);
    try {
      onChange(await updateSong(song._id, { pitchOctave: value }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <span className="octave-toggle" role="group" aria-label="Pitch octave for this song">
      <span className="octave-toggle-label">Octave</span>
      <span className="songs-sort">
        {[['middle', 'Middle'], ['high', 'High']].map(([value, label]) => (
          <button key={value} type="button" className={octave === value ? 'active' : ''} disabled={saving} onClick={() => choose(value)}>{label}</button>
        ))}
      </span>
      {error && <span className="form-error">{error}</span>}
    </span>
  );
}
