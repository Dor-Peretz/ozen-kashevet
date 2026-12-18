// Transcribes recordings in 10-minute pieces so results show up in the app as they come.
// Each piece is cleaned first (cut rumble and hiss, lift quiet distant voices), then
// whisper.cpp runs the ivrit.ai Hebrew model. (A voice detector was tried and dropped:
// it threw away distant speech. Invented text is filtered in analyze.mjs instead.)
// -mc 0 stops whisper feeding its own earlier text back in, which caused long loops of
// invented lines ("thank you very much", Knesset phrases) over quiet stretches.
// Output: data/<id>/parts/NNN.json, then analysis.json is rebuilt after every piece.
// Usage: node scripts/transcribe.mjs [id ...]
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const recordingsDir = path.join(root, 'recordings');
const MODEL = path.join(root, 'models', 'ggml-ivrit-turbo.bin');
// whisper.cpp's command. On Windows, set WHISPER_CLI to the full path of whisper-cli.exe if its folder isn't on PATH.
const WHISPER = process.env.WHISPER_CLI || 'whisper-cli';
const THREADS = String(Math.min(8, os.availableParallelism()));
export const PART_SECONDS = 600;
const CLEAN = 'highpass=f=120,lowpass=f=7000,afftdn=nf=-25,dynaudnorm=f=150:g=15:p=0.9:m=20';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'listner-'));

/** Progress for the app: data/<id>/transcribe-status.json */
function writeStatus(id, status) {
  fs.writeFileSync(path.join(dataDir, id, 'transcribe-status.json'), JSON.stringify({ ...status, updatedAt: new Date().toISOString() }));
}

const recordings = fs.readdirSync(recordingsDir).filter((f) => /\.(wav|mp3|m4a|flac|ogg)$/i.test(f));
const wanted = process.argv.slice(2);

for (const file of recordings) {
  const id = path.parse(file).name.toLowerCase();
  if (wanted.length && !wanted.includes(id)) continue;
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, id, 'meta.json'), 'utf8'));
  const partsDir = path.join(dataDir, id, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });
  const total = Math.ceil(meta.duration / PART_SECONDS);

  const doneCount = () => fs.readdirSync(partsDir).filter((f) => f.endsWith('.json')).length;
  let failed = 0;
  for (let n = 0; n < total; n++) {
    const out = path.join(partsDir, `${String(n).padStart(3, '0')}.json`);
    if (fs.existsSync(out)) continue;
    writeStatus(id, { state: 'running', done: doneCount(), total });
    const offset = n * PART_SECONDS;
    const wav = path.join(tmp, 'part.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(offset), '-t', String(PART_SECONDS), '-i', path.join(recordingsDir, file), '-af', CLEAN, '-ar', '16000', '-ac', '1', wav]);
    const base = path.join(tmp, 'part');
    const r = spawnSync(WHISPER, ['-m', MODEL, '-l', 'he', '-t', THREADS, '-sow', '-ml', '80', '-mc', '0', '-oj', '-ojf', '-np', '-of', base, '-f', wav], { stdio: 'ignore' });
    if (r.status !== 0 || !fs.existsSync(`${base}.json`)) {
      console.log(`[${id}] piece ${n + 1}/${total} FAILED (exit ${r.status ?? r.error?.code})`);
      failed++;
      continue;
    }
    // whisper.cpp can write raw control characters (even line breaks) inside strings. Turning every
    // control character into a space is always valid JSON: outside strings it's just whitespace.
    const raw = fs.readFileSync(`${base}.json`, 'utf8').replace(/[\u0000-\u001f]/g, ' ');
    let whisper;
    try {
      whisper = JSON.parse(raw);
    } catch (e) {
      console.log(`[${id}] piece ${n + 1}/${total} FAILED to read output: ${e.message}`);
      failed++;
      continue;
    }
    fs.rmSync(`${base}.json`);
    fs.writeFileSync(out, JSON.stringify({ offset, length: Math.min(PART_SECONDS, meta.duration - offset), transcription: whisper.transcription ?? [] }));
    try {
      execFileSync(process.execPath, [path.join(root, 'scripts', 'analyze.mjs'), id], { stdio: 'ignore' });
    } catch {
      console.log(`[${id}] analysis after piece ${n + 1} FAILED`);
    }
    console.log(`[${id}] piece ${n + 1}/${total} done`);
  }
  const done = doneCount();
  writeStatus(id, done >= total ? { state: 'done', done, total } : { state: 'failed', done, total, failed });
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts', 'analyze.mjs'), id], { stdio: 'ignore' });
  } catch {}
  console.log(`[${id}] transcription ${done >= total ? 'complete' : `incomplete (${failed} pieces failed)`}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('all done');
