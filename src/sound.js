// Quiet synthesised sounds. Off until the visitor turns them on.
let audio = null;
let out = null;
let on = false;
let lastTick = 0;

function tone(freq, { at = 0, length = 0.25, gain = 0.5, type = 'sine', slide = 0 } = {}) {
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const vol = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, start + length);
  vol.gain.setValueAtTime(0.0001, start);
  vol.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  vol.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(vol).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.05);
}

function noise(length, from, to, gain) {
  const start = audio.currentTime;
  const buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const vol = audio.createGain();
  src.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  vol.gain.setValueAtTime(0.0001, start);
  vol.gain.exponentialRampToValueAtTime(gain, start + length * 0.3);
  vol.gain.exponentialRampToValueAtTime(0.0001, start + length);
  src.connect(filter).connect(vol).connect(out);
  src.start(start);
}

const sounds = {
  arrive: () => { tone(523, { gain: 0.25, length: 0.5 }); tone(784, { at: 0.09, gain: 0.18, length: 0.6 }); },
  catch: () => { tone(320, { slide: 2.6, length: 0.16, type: 'triangle' }); tone(880, { at: 0.16, length: 0.3, gain: 0.35 }); tone(1175, { at: 0.24, length: 0.35, gain: 0.3 }); },
  click: () => tone(660, { length: 0.08, gain: 0.25, type: 'triangle' }),
  paper: () => noise(0.28, 4200, 900, 0.18),
  checkpoint: () => { tone(988, { length: 0.16, gain: 0.22, type: 'triangle' }); tone(1319, { at: 0.09, length: 0.3, gain: 0.2 }); },
  swing: () => noise(0.3, 500, 3800, 0.3),
  cheer: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.11, length: 0.5, gain: 0.28, type: 'triangle' })),
  launch: () => noise(3.2, 180, 1400, 0.55),
  tick: () => {
    if (audio.currentTime - lastTick < 0.09) return;
    lastTick = audio.currentTime;
    tone(1320 + Math.random() * 200, { length: 0.05, gain: 0.08 });
  },
};

/* ---------- the air around the islands ---------- */
// A soft breeze all day, birdsong in the morning, water near the falls and
// crickets with a wind chime in the evening. All synthesised here.
let air = null;
let place = { progress: 0, around: {} };

function loop(type, frequency, q) {
  const buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + (Math.random() * 2 - 1) * 0.04) / 1.02; // brown noise is softer than white
    data[i] = last * 3;
  }
  const src = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const vol = audio.createGain();
  src.buffer = buffer;
  src.loop = true;
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  vol.gain.value = 0;
  src.connect(filter).connect(vol).connect(out);
  src.start(0, Math.random() * 3);
  return { filter, vol };
}

function startAir() {
  const breeze = loop('lowpass', 420, 0.3);
  const water = loop('bandpass', 1500, 0.5);
  const rain = loop('highpass', 2600, 0.4);
  // a low machine hum for the islands with equipment
  const machine = audio.createGain();
  machine.gain.value = 0;
  for (const f of [98, 147.5]) {
    const osc = audio.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = f;
    osc.connect(machine);
    osc.start();
  }
  machine.connect(out);
  // the breeze swells and fades slowly
  const lfo = audio.createOscillator();
  const depth = audio.createGain();
  lfo.frequency.value = 0.09;
  depth.gain.value = 190;
  lfo.connect(depth).connect(breeze.filter.frequency);
  lfo.start();
  air = { breeze, water, rain, machine, timer: setInterval(life, 700) };
}

function life() {
  if (!on || document.hidden) return;
  const { progress } = place;
  const roll = Math.random();
  if (progress < 0.55 && roll < 0.16) {
    // a small bird: two or three falling chirps
    const base = 2100 + Math.random() * 900;
    for (let i = 0; i < 2 + (roll < 0.06); i++) tone(base + i * 130, { at: i * 0.13, length: 0.1, gain: 0.07, slide: 0.72 });
  }
  if (progress > 0.62 && roll < 0.55) {
    for (let i = 0; i < 4; i++) tone(4300, { at: i * 0.055, length: 0.035, gain: 0.022, type: 'triangle' });
  }
  if (progress > 0.3 && roll > 0.93) {
    const note = [1047, 1175, 1319, 1568, 1760][Math.floor(Math.random() * 5)];
    tone(note, { length: 2.2, gain: 0.07 });
    tone(note * 2.76, { length: 1.2, gain: 0.02 });
  }
}

/** Follows the journey: `progress` 0 to 1, and what is near (each 0 to 1). */
export function ambience(progress, around = {}) {
  place = { progress, around };
  if (!air || !on) return;
  const now = audio.currentTime;
  air.breeze.vol.gain.setTargetAtTime(0.55, now, 0.8);
  air.water.vol.gain.setTargetAtTime((around.water ?? 0) * 0.3, now, 0.6);
  air.rain.vol.gain.setTargetAtTime((around.rain ?? 0) * 0.5, now, 0.6);
  air.machine.gain.setTargetAtTime((around.machine ?? 0) * 0.035, now, 0.7);
}

export function play(name) {
  // Nothing is queued while hidden, or it would all play on return.
  if (on && !document.hidden) sounds[name]?.();
}

/** Call from a click: browsers only start audio after one. */
export function setSound(value) {
  on = value;
  if (!on) {
    audio?.suspend();
    return;
  }
  if (!audio) {
    audio = new AudioContext();
    out = audio.createGain();
    out.gain.value = 0.16;
    out.connect(audio.destination);
    startAir();
  }
  audio.resume();
  ambience(place.progress, place.around);
  sounds.arrive();
}

// Silent when the page is not on screen: another app, another tab or a locked phone.
const follow = (away) => {
  if (!audio || !on) return;
  if (away) audio.suspend();
  else audio.resume();
};
document.addEventListener('visibilitychange', () => follow(document.hidden));
addEventListener('pagehide', () => follow(true));
addEventListener('pageshow', () => follow(document.hidden));
