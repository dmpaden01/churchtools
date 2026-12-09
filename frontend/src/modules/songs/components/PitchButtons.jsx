import { useEffect, useRef, useState } from 'react';
import { frequency, startTone } from './pitch';

// Press and hold to play; release (or slide off) to stop.
function HoldButton({ note, octave, icon, label, kind }) {
  const stop = useRef(null);
  const button = useRef(null);
  const [playing, setPlaying] = useState(false);
  const freq = frequency(note, octave);
  useEffect(() => () => stop.current?.(), []);

  // Android Chrome recognises a held finger as a "long press" and vibrates
  // (even with its menu blocked). Cancelling the touch's default handling
  // from the start means no long press is ever detected. React's own touch
  // listeners are passive and can't do this, hence a direct listener.
  // Pointer events (which play the note) still fire.
  useEffect(() => {
    const el = button.current;
    if (!el) return undefined;
    const cancel = (e) => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchstart', cancel, { passive: false });
    return () => el.removeEventListener('touchstart', cancel);
  }, [freq]);
  if (!freq) return null;

  const end = () => {
    stop.current?.();
    stop.current = null;
    setPlaying(false);
  };

  return (
    <button
      ref={button}
      type="button"
      className={`pitch-btn is-${kind}${playing ? ' is-playing' : ''}`}
      aria-label={`Hold to play ${label}`}
      title={`Hold to play ${label}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        stop.current?.();
        stop.current = startTone(freq);
        setPlaying(true);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !stop.current) {
          e.preventDefault();
          stop.current = startTone(freq);
          setPlaying(true);
        }
      }}
      onKeyUp={end}
      onBlur={end}
    >
      <span className="pitch-icon" aria-hidden="true">{icon}</span>
      {note}
    </button>
  );
}

// Key root and first note of a song, as hold-to-play buttons.
// `only="key"` / `only="firstNote"` shows just that one.
export default function PitchButtons({ song, only }) {
  const showKey = song?.key && only !== 'firstNote';
  const showNote = song?.firstNote && only !== 'key';
  if (!showKey && !showNote) return null;
  const keyName = song.key?.endsWith('m') ? `${song.key.slice(0, -1)} minor` : `${song.key} major`;
  return (
    <span className="pitch-buttons">
      {showKey && <HoldButton note={song.key} octave={song.keyOctave} icon="♯♭" label={`the key note (${keyName})`} kind="key" />}
      {showNote && <HoldButton note={song.firstNote} octave={song.firstNoteOctave} icon="♩" label={`the first note (${song.firstNote})`} kind="note" />}
    </span>
  );
}
