// Prepares each recording for the app: a small playable audio file and a loudness track.
// Usage: node scripts/prepare.mjs            (all files in recordings/)
//        node scripts/prepare.mjs REC001.WAV (one file)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const recordingsDir = path.join(root, 'recordings');
const dataDir = path.join(root, 'data');
const LEVELS_PER_SECOND = 10;
const SAMPLE_RATE = 16000;

const idFor = (file) => path.parse(file).name.toLowerCase();

function duration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(out.toString().trim());
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

// RMS loudness in dBFS, 10 values per second, computed from 16 kHz mono PCM.
function levels(file) {
  return new Promise((resolve, reject) => {
    const window = SAMPLE_RATE / LEVELS_PER_SECOND;
    const db = [];
    let sum = 0;
    let n = 0;
    let carry = null;
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', '-']);
    p.stdout.on('data', (chunk) => {
      let buf = carry ? Buffer.concat([carry, chunk]) : chunk;
      const usable = buf.length - (buf.length % 2);
      carry = usable < buf.length ? buf.subarray(usable) : null;
      for (let i = 0; i < usable; i += 2) {
        const s = buf.readInt16LE(i) / 32768;
        sum += s * s;
        if (++n === window) {
          const rms = Math.sqrt(sum / n);
          db.push(rms > 0 ? Math.max(-90, Math.round(20 * Math.log10(rms))) : -90);
          sum = 0;
          n = 0;
        }
      }
    });
    p.on('close', (code) => (code === 0 ? resolve(db) : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

async function prepare(file) {
  const id = idFor(file);
  const outDir = path.join(dataDir, id);
  fs.mkdirSync(outDir, { recursive: true });
  const src = path.join(recordingsDir, file);
  const audio = path.join(outDir, 'audio.m4a');
  if (!fs.existsSync(audio)) {
    console.log(`[${id}] converting audio`);
    await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ac', '1', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', audio]);
  }
  const levelsFile = path.join(outDir, 'levels.json');
  if (!fs.existsSync(levelsFile)) {
    console.log(`[${id}] measuring loudness`);
    const db = await levels(src);
    fs.writeFileSync(levelsFile, JSON.stringify({ perSecond: LEVELS_PER_SECOND, db }));
  }
  const metaFile = path.join(outDir, 'meta.json');
  // Keep what was set later: a start time from the app, a joined day, a name from drive-sync.mjs.
  const old = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  fs.writeFileSync(metaFile, JSON.stringify({ ...old, id, name: old.name ?? file, duration: duration(src), recordedAt: old.recordedAt ?? null }, null, 2));
  console.log(`[${id}] ready`);
}

/** Flags not yet checked or dismissed in the app (state.json), by severity. */
export function remainingCounts(flags, dir) {
  const stateFile = path.join(dir, 'state.json');
  const reviews = fs.existsSync(stateFile) ? (JSON.parse(fs.readFileSync(stateFile, 'utf8')).reviews ?? {}) : {};
  const flagCounts = { high: 0, medium: 0, low: 0 };
  for (const f of flags) if (!reviews[f.id]) flagCounts[f.severity] = (flagCounts[f.severity] ?? 0) + 1;
  const suspiciousCount = flags.filter((f) => reviews[f.id] === 'suspicious').length;
  return { flagCounts, totalFlags: flags.length, suspiciousCount };
}

export function writeIndex() {
  const items = fs
    .readdirSync(dataDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dataDir, d.name, 'meta.json')))
    // Recordings joined into a day are shown only as part of that day.
    .filter((d) => !JSON.parse(fs.readFileSync(path.join(dataDir, d.name, 'meta.json'), 'utf8')).mergedInto)
    .map((d) => {
      const dir = path.join(dataDir, d.name);
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      const analysisFile = path.join(dir, 'analysis.json');
      let flagCounts = null;
      let totalFlags = 0;
      let suspiciousCount = 0;
      let analyzedUntil = 0;
      let updatedAt = 0;
      if (fs.existsSync(analysisFile)) {
        updatedAt = fs.statSync(analysisFile).mtimeMs;
        const a = JSON.parse(fs.readFileSync(analysisFile, 'utf8'));
        ({ flagCounts, totalFlags, suspiciousCount } = remainingCounts(a.flags ?? [], dir));
        analyzedUntil = a.analyzedUntil ?? meta.duration;
      }
      // Transcription status for the app. A "running" status that hasn't moved for 10 minutes means it stopped.
      const statusFile = path.join(dir, 'transcribe-status.json');
      let transcription = { state: 'waiting', done: 0, total: 0 };
      if (fs.existsSync(statusFile)) {
        transcription = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
        if (transcription.state === 'running' && Date.now() - new Date(transcription.updatedAt).getTime() > 10 * 60 * 1000) transcription.state = 'stopped';
      }
      const stateFile = path.join(dir, 'state.json');
      const heard = fs.existsSync(stateFile) ? (JSON.parse(fs.readFileSync(stateFile, 'utf8')).heard ?? []) : [];
      const heardPercent = Math.min(100, Math.round((heard.reduce((s, [a, b]) => s + (b - a), 0) / meta.duration) * 100));
      return { ...meta, flagCounts, totalFlags, analyzedUntil, updatedAt, transcription, heardPercent, suspiciousCount };
    })
    // A joined day sits where its first recording was.
    .sort((a, b) => (a.sources?.[0]?.name ?? a.name).localeCompare(b.sources?.[0]?.name ?? b.name));
  fs.writeFileSync(path.join(dataDir, 'index.json'), JSON.stringify(items, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(dataDir, { recursive: true });
  const files = process.argv.slice(2).length
    ? process.argv.slice(2)
    : fs.readdirSync(recordingsDir).filter((f) => /\.(wav|mp3|m4a|flac|ogg)$/i.test(f));
  for (const f of files) await prepare(f);
  writeIndex();
}
