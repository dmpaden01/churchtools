import { useEffect, useRef, useState } from 'react';
import { frequency, startTone } from './pitch';

// Press and hold to play; release (or slide off) to stop.
function HoldButton({ note, icon, label, kind }) {
  const stop = useRef(null);
  const [playing, setPlaying] = useState(false);
  const freq = frequency(note);
  useEffect(() => () => stop.current?.(), []);
  if (!freq) return null;

  const end = () => {
    stop.current?.();
    stop.current = null;
    setPlaying(false);
  };

  return (
    <button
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
      {showKey && <HoldButton note={song.key} icon="♯♭" label={`the key note (${keyName})`} kind="key" />}
      {showNote && <HoldButton note={song.firstNote} icon="♩" label={`the first note (${song.firstNote})`} kind="note" />}
    </span>
  );
}
