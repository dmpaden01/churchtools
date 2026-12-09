import { OCTAVES, setOctave } from './pitch';
import useOctave from './useOctave';

// Low / Middle / High for the pitch buttons; remembered on this device and
// shared by every page.
export default function OctaveToggle() {
  const octave = useOctave();
  return (
    <span className="octave-toggle" role="group" aria-label="Pitch octave">
      <span className="octave-toggle-label">Pitch octave</span>
      <span className="songs-sort">
        {Object.entries(OCTAVES).map(([value, label]) => (
          <button key={value} type="button" className={octave === value ? 'active' : ''} onClick={() => setOctave(value)}>{label}</button>
        ))}
      </span>
    </span>
  );
}
