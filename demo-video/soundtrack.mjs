// Makes the video's soundtrack, synthesised here so there is nothing to license:
//   0 – 6.4 s   a low drone and a heartbeat under the opening question
//   6.4 s       the logo: a warm low swell and a bell chime
//   6.4 – 26.2  a pad with a soft keys arpeggio; a gentle kick joins on the first app screen (8.8 s)
//   26.2 – 29.4 the privacy scene: the beat drops out, only pad and keys
//   29.4 – end  the beat returns; a second chime on the end logo, then everything fades
// Keys and pad go through a small reverb. No whooshes on the cuts (they sounded harsh), no hard clipping.
// Usage: node soundtrack.mjs <out.wav> <seconds>
import fs from 'node:fs';

const [outFile, secs] = [process.argv[2], Number(process.argv[3] ?? 34.5)];
const SR = 44100;
const N = Math.round(SR * secs);
const dry = [new Float32Array(N), new Float32Array(N)];
const send = new Float32Array(N); // mono into the reverb
const TAU = 2 * Math.PI;
const at = (t) => Math.round(t * SR);
const put = (i, v, pan = 0, rev = 0) => {
  if (i < 0 || i >= N) return;
  dry[0][i] += v * (1 - pan);
  dry[1][i] += v * (1 + pan);
  send[i] += v * rev;
};
// Smooth attack so nothing clicks.
const attack = (s, len = 0.006) => (s < len ? 0.5 - 0.5 * Math.cos((Math.PI * s) / len) : 1);

const LOGO = 6.4, BEAT_IN = 8.8, BREAK_FROM = 26.2, BREAK_TO = 29.4, END_LOGO = 32.2;

// ── Opening: drone + heartbeat ──────────────────────────────────────────────
for (let i = 0; i < at(LOGO + 0.6); i++) {
  const t = i / SR;
  const env = Math.min(1, t / 1.5) * Math.min(1, Math.max(0, (LOGO + 0.6 - t) / 0.8));
  const v = Math.sin(TAU * 55 * t) * 0.5 + Math.sin(TAU * 82.41 * t) * 0.25 + Math.sin(TAU * 110 * t) * 0.08;
  put(i, v * 0.07 * env * (0.85 + 0.15 * Math.sin(TAU * 0.25 * t)));
}
// The heartbeat from the first cut (the one that worked): lub-dub, slowly getting faster.
const beat = (t0, amp) => {
  for (let i = 0; i < SR * 0.25; i++) {
    const s = i / SR;
    put(at(t0) + i, amp * Math.sin(TAU * (55 - 20 * s) * s) * Math.exp(-s * 22));
  }
};
for (let t = 0.3, gap = 0.9; t < LOGO - 0.1; t += gap, gap = Math.max(0.68, gap - 0.03)) {
  beat(t, 0.5);
  beat(t + 0.17, 0.36);
}

// ── Music ───────────────────────────────────────────────────────────────────
// A minor – F – C – G, 2.4 s each (100 bpm, 4 beats).
const CH = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 55, 60, 64], // C
  [55, 59, 62], // G
];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const BAR = 2.4, STEP = 0.3; // eighth notes
const musicGain = (t) => Math.min(1, Math.max(0, (t - LOGO) / 0.6)) * Math.min(1, Math.max(0, (secs - 0.2 - t) / 2.2));

// Pad: each chord is its own note with a slow fade in and out, overlapping the next one,
// so chord changes never jump mid-wave (that is what clicks).
for (let c = 0; LOGO + c * BAR < secs; c++) {
  const t0 = LOGO + c * BAR, len = BAR + 0.5;
  const chord = CH[c % 4];
  for (let i = 0; i < SR * len; i++) {
    const s = i / SR, t = t0 + s;
    const env = Math.sin(Math.PI * Math.min(1, s / 0.5) / 2) ** 2 * Math.cos(Math.PI * Math.max(0, (s - BAR) / 0.5) / 2) ** 2;
    let v = 0;
    for (const m of chord) {
      const f = hz(m);
      v += Math.sin(TAU * f * s) + 0.4 * Math.sin(TAU * f * 1.004 * s + 1) + 0.4 * Math.sin(TAU * f * 0.996 * s + 2);
    }
    const bass = Math.sin(TAU * hz(chord[0] - 24) * s);
    put(at(t0) + i, (v * 0.016 + bass * 0.045) * env * musicGain(t), 0.1 * Math.sin(t * 0.5), 0.35);
  }
}

// Keys arpeggio: a soft electric-piano tone.
const note = (t0, m, amp, pan) => {
  const f = hz(m);
  for (let i = 0; i < SR * 1.1; i++) {
    const s = i / SR;
    const env = attack(s, 0.004) * Math.exp(-s * 4.2);
    const v = Math.sin(TAU * f * s) + 0.22 * Math.sin(TAU * 2 * f * s) * Math.exp(-s * 6) + 0.06 * Math.sin(TAU * 3 * f * s) * Math.exp(-s * 10);
    put(at(t0) + i, v * amp * env * musicGain(t0 + s), pan, 0.6);
  }
};
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
for (let t = LOGO + BAR * 0.5; t < secs - 1.6; t += STEP) {
  const n = Math.round((t - LOGO) / STEP);
  const k = Math.floor((t - LOGO + 1e-6) / BAR) % 4;
  const tones = CH[k].slice(0, 3).map((m) => m + 12);
  const accent = n % 8 === 0 ? 1.25 : n % 2 === 0 ? 1 : 0.75;
  const inBreak = t >= BREAK_FROM && t < BREAK_TO;
  note(t, tones[ARP[n % 8]], 0.05 * accent * (inBreak ? 0.8 : 1), (n % 2 ? 0.25 : -0.25));
}

// Gentle kick on the beat, with a soft shaker on the off-beat. Drops out in the privacy scene.
const kick = (t0, amp) => {
  for (let i = 0; i < SR * 0.4; i++) {
    const s = i / SR;
    const ph = TAU * (48 * s + (70 / 28) * (1 - Math.exp(-s * 28)));
    put(at(t0) + i, Math.sin(ph) * amp * attack(s, 0.003) * Math.exp(-s * 8));
  }
};
let seed = 5;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const shaker = (t0, amp) => {
  let hp = 0, prev = 0;
  for (let i = 0; i < SR * 0.07; i++) {
    const s = i / SR;
    const x = noise();
    hp = 0.85 * (hp + x - prev); // high-pass: a light "tss", not a hiss
    prev = x;
    put(at(t0) + i, hp * amp * attack(s, 0.01) * Math.exp(-s * 60), 0.3);
  }
};
for (let t = BEAT_IN; t < secs - 1.4; t += STEP * 2) {
  if (t >= BREAK_FROM - 0.05 && t < BREAK_TO - 0.05) continue;
  kick(t, 0.26);
  shaker(t + STEP, 0.035);
}

// Logo moments: a warm low swell and a bell chime.
const swell = (t0, amp) => {
  for (let i = 0; i < SR * 2.2; i++) {
    const s = i / SR;
    put(at(t0) + i, Math.sin(TAU * 41.2 * s) * amp * attack(s, 0.05) * Math.exp(-s * 1.8), 0, 0.2);
  }
};
const chime = (t0, amp) => {
  for (const [ratio, a, d] of [[1, 1, 2.2], [2.01, 0.35, 3.5], [3.98, 0.12, 6]]) {
    const f = hz(81) * ratio; // A5
    for (let i = 0; i < SR * 2.5; i++) {
      const s = i / SR;
      put(at(t0) + i, Math.sin(TAU * f * s) * amp * a * attack(s, 0.003) * Math.exp(-s * d), 0, 0.8);
    }
  }
};
swell(LOGO + 0.05, 0.12);
chime(LOGO + 0.15, 0.07);
swell(END_LOGO, 0.1);
chime(END_LOGO + 0.1, 0.07);

// ── Reverb (Freeverb-style: parallel combs, then allpasses) on the send ─────
const wet = new Float32Array(N);
for (const [d, fb] of [[1557, 0.8], [1617, 0.79], [1491, 0.81], [1422, 0.8], [1277, 0.78], [1356, 0.79]]) {
  const buf = new Float32Array(d);
  let idx = 0, lp = 0;
  for (let i = 0; i < N; i++) {
    const y = buf[idx];
    lp = y * 0.6 + lp * 0.4; // darker tail
    buf[idx] = send[i] + lp * fb;
    wet[i] += y / 6;
    idx = (idx + 1) % d;
  }
}
for (const d of [556, 441, 341]) {
  const buf = new Float32Array(d);
  let idx = 0;
  for (let i = 0; i < N; i++) {
    const b = buf[idx];
    const y = -wet[i] + b;
    buf[idx] = wet[i] + b * 0.5;
    wet[i] = y;
    idx = (idx + 1) % d;
  }
}
const pre = Math.round(SR * 0.012); // a little stereo width
for (let i = 0; i < N; i++) {
  dry[0][i] += wet[i] * 0.55;
  dry[1][i] += (i >= pre ? wet[i - pre] : 0) * 0.55;
}

// Fade the very end, normalise to -1 dBFS, write 16-bit stereo WAV.
for (let i = 0; i < N; i++) {
  const g = Math.min(1, Math.max(0, (secs - i / SR) / 0.5));
  dry[0][i] *= g;
  dry[1][i] *= g;
}
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(dry[0][i]), Math.abs(dry[1][i]));
const gain = 0.89 / peak;
const out = Buffer.alloc(44 + N * 4);
out.write('RIFF', 0); out.writeUInt32LE(36 + N * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  out.writeInt16LE(Math.round(dry[0][i] * gain * 32767), 44 + i * 4);
  out.writeInt16LE(Math.round(dry[1][i] * gain * 32767), 46 + i * 4);
}
fs.writeFileSync(outFile, out);
console.log('soundtrack:', outFile);
