// Pitch-pipe tones with the Web Audio API.
const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "F#" / "Bb" / "Dm" -> frequency in the octave from middle C (C4) up to B4.
export function frequency(note) {
  const m = /^([A-G])([#b]?)/.exec(note || '');
  if (!m) return null;
  let n = SEMITONES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  n = (n + 12) % 12; // Cb -> B, B# -> C
  return 440 * 2 ** ((n - 9) / 12);
}

let ctx = null;

// Starts a tone; returns a function that stops it. A soft attack/release
// avoids clicks; a sine plus a little triangle sounds like a pitch pipe.
export function startTone(freq) {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.35, now + 0.03);
  gain.connect(ctx.destination);
  const oscillators = [['sine', 1], ['triangle', 0.35]].map(([type, level]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = level;
    osc.connect(g).connect(gain);
    osc.start(now);
    return osc;
  });
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const t = ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.08);
    oscillators.forEach((osc) => osc.stop(t + 0.1));
  };
}
