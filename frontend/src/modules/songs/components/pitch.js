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

// Starts a tone; returns a function that stops it. Mostly a pure tone
// (sine), with a softer triangle and just a touch of filtered sawtooth for
// a light pitch-pipe reed - enough character to carry on a phone speaker
// without buzzing. Soft attack/release avoids clicks.
export function startTone(freq) {
  const out = getOutput();
  if (ctx.state === 'suspended') ctx.resume();
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.95, now + 0.03);
  gain.connect(out);

  const reed = ctx.createBiquadFilter(); // keeps only the reed's lower overtones
  reed.type = 'lowpass';
  reed.frequency.value = freq * 4;
  reed.connect(gain);

  const layers = [['sine', 0.8, gain], ['triangle', 0.3, gain], ['sawtooth', 0.15, reed]];
  const oscillators = layers.map(([type, level, dest]) => {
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
