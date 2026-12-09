import { useEffect, useState } from 'react';
import { getOctave } from './pitch';

// The current pitch octave, updating when it's changed anywhere.
export default function useOctave() {
  const [octave, set] = useState(getOctave);
  useEffect(() => {
    const sync = () => set(getOctave());
    window.addEventListener('pitchoctave', sync);
    return () => window.removeEventListener('pitchoctave', sync);
  }, []);
  return octave;
}
