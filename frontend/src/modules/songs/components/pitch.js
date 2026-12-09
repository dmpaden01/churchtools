// Pitch-pipe tones with the Web Audio API.
const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Each song stores which octave its pitches play in: middle = from middle
// C up (C4-B4), high = an octave above.
const OCTAVE_SHIFT = { middle: 0, high: 1 };

// "F#" / "Bb" / "Dm" -> frequency in the song's octave.
export function frequency(note, octave = 'middle') {
  const m = /^([A-G])([#b]?)/.exec(note || '');
  if (!m) return null;
  let n = SEMITONES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  n = (n + 12) % 12; // Cb -> B, B# -> C
  return 440 * 2 ** ((n - 9) / 12 + (OCTAVE_SHIFT[octave] ?? 0));
}

// Tone: mostly a pure tone (sine) with a softer triangle and a touch of
// sawtooth filtered at 4x the pitch - a light pitch-pipe reed. LEVEL keeps
// the peak under 0.9 in every octave, so no limiter is needed (a limiter
// reacting to each note's start was a source of crackle).
const LAYERS = [['sine', 0.8, false], ['triangle', 0.3, false], ['sawtooth', 0.15, true]];
const LEVEL = 0.75;
const IDLE_MS = 30000;

let ctx = null;
let idleTimer = null;
let active = 0;

// One audio context for the page. While it's in use, a silent tone keeps
// the output running: many Android phones pop or crackle as the speaker
// output starts up, so it's started once rather than for every note. After
// 30s without a note the context sleeps.
function context() {
  if (!ctx) {
    // 'balanced' rather than the smallest buffers: a little more delay (a
    // few ms - fine for a pitch pipe) but far less chance of the crackle a
    // busy phone makes when the audio briefly runs dry.
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'balanced' });
    const keepAlive = ctx.createOscillator();
    const silent = ctx.createGain();
    silent.gain.value = 0;
    keepAlive.connect(silent).connect(ctx.destination);
    keepAlive.start();
  }
  return ctx;
}

function scheduleSleep() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!active && ctx?.state === 'running') ctx.suspend(); }, IDLE_MS);
}

// Holds the gain where it is right now, cancelling anything scheduled
// after (cancelAndHoldAtTime where supported, e.g. not older Firefox).
function holdAt(param, t) {
  if (param.cancelAndHoldAtTime) {
    param.cancelAndHoldAtTime(t);
  } else {
    const value = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(value, t);
  }
}

function play(c, freq) {
  const start = c.currentTime + 0.015; // a moment of headroom
  const gain = c.createGain();
  // A gain node starts at full volume, so set silence first: otherwise a
  // release before `start` (a quick tap) cancels the fade-in and the note
  // bursts out at full level - a click and distortion.
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, start);
  gain.gain.setTargetAtTime(LEVEL, start, 0.012); // smooth fade-in (~40ms)
  gain.connect(c.destination);
  const reed = c.createBiquadFilter();
  reed.type = 'lowpass';
  reed.frequency.value = freq * 4;
  reed.connect(gain);
  const oscillators = LAYERS.map(([type, level, filtered]) => {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = level;
    osc.connect(g).connect(filtered ? reed : gain);
    osc.start(start);
    return osc;
  });
  let stopped = false;
  // quick: a fast fade, used when another note takes over.
  return (quick = false) => {
    if (stopped) return;
    stopped = true;
    const t = c.currentTime;
    if (t <= start) {
      // Released before it began: never let it sound.
      gain.gain.cancelScheduledValues(0);
      gain.gain.setValueAtTime(0, 0);
      oscillators.forEach((osc) => osc.stop(start + 0.01));
      return;
    }
    holdAt(gain.gain, t);
    gain.gain.setTargetAtTime(0, t, quick ? 0.006 : 0.02); // smooth fade-out
    oscillators.forEach((osc) => osc.stop(t + (quick ? 0.06 : 0.2)));
  };
}

// One note at a time, like a single pitch pipe: a new note quickly fades
// out any that's still sounding, so two can't add up and distort.
let sounding = null;

// Starts a tone; returns a function that stops it. If the audio is still
// waking up, the tone starts once it's ready (or not at all if the button
// was already released).
export function startTone(freq) {
  const c = context();
  clearTimeout(idleTimer);
  active++;
  let stopTone = null;
  let released = false;
  const begin = () => {
    if (released) return;
    sounding?.(true);
    stopTone = play(c, freq);
    sounding = stopTone;
  };
  if (c.state === 'running') begin();
  else c.resume().then(begin, () => {});
  return () => {
    if (released) return;
    released = true;
    active--;
    stopTone?.();
    if (sounding === stopTone) sounding = null;
    scheduleSleep();
  };
}
