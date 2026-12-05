// An original smooth-jazz bed, instruments only, synthesised here (no samples, no downloads, nothing licensed): an
// electric piano (Rhodes-like: sine tine + bell + tremolo) on a ii-V-I progression, a soft bass, brushes on 2 and 4, a
// light swung ride, all through a small room reverb. Made for the training videos, mixed quietly under the subtitles.
//   node music.cjs <out.wav> <seconds> [seed]
// The same seed gives the same music; each video can take its own seed for a slightly different voicing order.
const fs = require('fs');
const [out, secArg, seedArg] = process.argv.slice(2);
if (!out || !secArg) { console.error('node music.cjs <out.wav> <seconds> [seed]'); process.exit(1); }
const SR = 44100, SEC = Number(secArg), N = Math.ceil(SEC * SR);
const BPM = 84, BEAT = 60 / BPM, BAR = BEAT * 4;
let seed = Number(seedArg || 7);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const L = new Float32Array(N), R = new Float32Array(N);
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
function add(t0, dur, fn, gain, pan = 0) {   // fn(t, k) -> sample, t seconds from note start
  const a = Math.floor(t0 * SR), n = Math.min(N - a, Math.floor(dur * SR));
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n; i++) { if (a + i < 0) continue; const v = fn(i / SR, i); L[a + i] += v * gl; R[a + i] += v * gr; }
}

// Electric piano: a sine tine, a quick bell partial, soft attack, long decay, gentle tremolo.
function ep(t0, m, dur, vel) {
  const f = midi(m);
  add(t0, dur + 1.2, (t) => {
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 1.1) * (t > dur ? Math.exp(-(t - dur) * 5) : 1);
    const trem = 1 + 0.18 * Math.sin(2 * Math.PI * 4.6 * t);
    const tine = Math.sin(2 * Math.PI * f * t + 0.9 * Math.exp(-t * 6) * Math.sin(2 * Math.PI * f * t));
    const bell = 0.22 * Math.exp(-t * 9) * Math.sin(2 * Math.PI * f * 7.02 * t);
    return (tine + bell) * env * trem;
  }, 0.085 * vel, (m - 62) / 30);
}
// Bass: round sine with a little second harmonic, plucked envelope.
function bass(t0, m, dur) {
  const f = midi(m);
  add(t0, dur + 0.3, (t) => {
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.6) * (t > dur ? Math.exp(-(t - dur) * 12) : 1);
    return (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * env;
  }, 0.16, -0.05);
}
// Brushes and ride: band-limited noise (a fast one-pole low-pass, less a slow one, keeps only the band between), so a
// brush is a soft swish and the ride a quiet tick, never full-range hiss. lo/hi are the two filters' coefficients
// (0..1; larger = higher cut-off).
function noiseHit(t0, dur, attack, decay, gain, lo, hi, pan) {
  let a = 0, b = 0;
  add(t0, dur, (t) => {
    const w = rnd() * 2 - 1; a += hi * (w - a); b += lo * (w - b);
    return (a - b) * Math.min(1, t / attack) * Math.exp(-t * decay);
  }, gain, pan);
}
function kick(t0) {
  add(t0, 0.35, (t) => Math.sin(2 * Math.PI * (52 + 60 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9), 0.10, 0);
}

// The progression: 8 bars in F, a ii-V-I with a turnaround, voiced as rootless 9ths/13ths in the middle register.
const CHORDS = [
  { root: 43, v: [58, 62, 65, 69] },        // Gm9      (G)  Bb D F A
  { root: 36, v: [58, 62, 64, 69] },        // C13      (C)  Bb D E A
  { root: 41, v: [57, 60, 64, 67] },        // Fmaj9    (F)  A C E G
  { root: 38, v: [57, 60, 64, 65] },        // Dm9      (D)  A C E F
  { root: 43, v: [58, 62, 65, 69] },        // Gm9
  { root: 36, v: [58, 62, 64, 67] },        // C9       Bb D E G
  { root: 41, v: [57, 60, 64, 67] },        // Fmaj9
  { root: 36, v: [58, 61, 64, 67] },        // C7b9     Bb Db E G  (back to the top)
];
const bars = Math.ceil(SEC / BAR) + 1;
for (let b = 0; b < bars; b++) {
  const c = CHORDS[b % CHORDS.length], t = b * BAR;
  // Piano: a held chord on 1, a soft anticipation on the "and" of 3 (sometimes), slight strum.
  c.v.forEach((m, i) => ep(t + i * 0.012, m, BEAT * 2.6, 0.9 + rnd() * 0.15));
  if (rnd() < 0.7) c.v.slice(1).forEach((m, i) => ep(t + BEAT * 2.5 + i * 0.01, m, BEAT * 1.3, 0.55));
  // Bass: root on 1, fifth on 3, an approach note on 4.
  const next = CHORDS[(b + 1) % CHORDS.length].root;
  bass(t, c.root, BEAT * 1.8);
  bass(t + BEAT * 2, c.root + 7, BEAT * 0.9);
  bass(t + BEAT * 3, next + (rnd() < 0.5 ? 1 : -1), BEAT * 0.8);
  // Drums: soft kick on 1, brushes on 2 and 4, a swung ride.
  kick(t);
  noiseHit(t + BEAT, 0.45, 0.03, 8, 0.05, 0.02, 0.22, 0.2);        // brush swish on 2 (a slow attack: swept, not hit)
  noiseHit(t + BEAT * 3, 0.45, 0.03, 8, 0.05, 0.02, 0.22, 0.2);    // and on 4
  for (let k = 0; k < 4; k++) {
    noiseHit(t + k * BEAT, 0.2, 0.002, 26, 0.012, 0.35, 0.8, -0.35);                 // ride
    noiseHit(t + k * BEAT + BEAT * 0.66, 0.12, 0.002, 34, 0.007, 0.35, 0.8, -0.35);  // the swung "and"
  }
}

// A small room: a few feedback delays, mixed in lightly.
function reverb(x, taps) {
  const y = new Float32Array(x.length);
  for (const [ms, g] of taps) { const d = Math.floor(ms * SR / 1000); for (let i = d; i < x.length; i++) y[i] += g * (x[i - d] + 0.5 * y[i - d]); }
  return y;
}
const rl = reverb(L, [[29, 0.16], [37, 0.13], [53, 0.10], [71, 0.08]]), rr = reverb(R, [[31, 0.16], [41, 0.13], [59, 0.10], [67, 0.08]]);
// Fade in and out, normalise to a quiet peak (it sits under speech-free subtitles, not in front of them).
let peak = 0;
for (let i = 0; i < N; i++) { L[i] += 0.35 * rl[i]; R[i] += 0.35 * rr[i]; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const FIN = 1.5 * SR, FOUT = 2.5 * SR, g = 0.5 / (peak || 1);
const pcm = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  const f = Math.min(1, i / FIN, (N - i) / FOUT) * g;
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * f)) * 32767), i * 4);
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * f)) * 32767), i * 4 + 2);
}
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32);
h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(out, Buffer.concat([h, pcm]));
console.log(out, `${SEC}s`);
