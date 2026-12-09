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
let output = null;

// Everything goes through a limiter so the louder level can't clip.
function getOutput() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (!output) {
    output = ctx.createDynamicsCompressor();
    output.threshold.value = -6;
    output.knee.value = 6;
    output.ratio.value = 12;
    output.attack.value = 0.003;
    output.release.value = 0.1;
    output.connect(ctx.destination);
  }
  return output;
}

// Starts a tone; returns a function that stops it. Phone speakers are weak
// at these pitches, so besides the fundamental (sine) there's a softened
// sawtooth for a reedy, pitch-pipe sound - its harmonics carry far better
// on small speakers without changing the pitch heard. Soft attack/release
// avoids clicks.
export function startTone(freq) {
  const out = getOutput();
  if (ctx.state === 'suspended') ctx.resume();
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.9, now + 0.03);
  gain.connect(out);

  const tone = ctx.createBiquadFilter(); // takes the edge off the sawtooth
  tone.type = 'lowpass';
  tone.frequency.value = Math.min(4000, freq * 8);
  tone.connect(gain);

  const oscillators = [['sine', 0.7, gain], ['sawtooth', 0.45, tone]].map(([type, level, dest]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = level;
    osc.connect(g).connect(dest);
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
