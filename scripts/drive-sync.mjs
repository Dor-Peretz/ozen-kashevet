// Watches a shared Google Drive folder (synced to this computer by Google Drive for Desktop) and analyses every
// recording someone uploads there. The shared folder holds one folder per day; audio files go straight into it:
//
//   <inbox>/2026-12-18/REC001.WAV          uploaded by someone else
//   <inbox>/2026-12-18/אוזן קשבת - תוצאות/  written here: one file, "אוזן קשבת - 2026-12-18.html", with the app,
//                                          the analysis and the audio inside; download it and double-click it
//
// For each new file: copy it into recordings/, prepare, transcribe, have Claude review the transcript (headless
// `claude -p`, following scripts/REVIEW.md), then rebuild that day's results folder with all of its recordings.
// A "קראו אותי - איך פותחים.txt" file in the results folder says what is happening and how to open the results.
//
// Setup: data/drive.json  { "inbox": "/Users/me/Library/CloudStorage/GoogleDrive-…/My Drive/<shared folder>" }
// Usage: node scripts/drive-sync.mjs          one pass (launchd runs this every few minutes)
//        node scripts/drive-sync.mjs --dry    only list what it would do
//        node scripts/drive-sync.mjs --install   macOS: run a pass every 10 minutes (launchd)
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSingleFile } from './export.mjs';
import { writeIndex } from './prepare.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const recordingsDir = path.join(root, 'recordings');
const configFile = path.join(dataDir, 'drive.json');
const stateFile = path.join(dataDir, 'drive-state.json');
const lockFile = path.join(dataDir, 'drive-sync.lock');
const RESULTS = 'אוזן קשבת - תוצאות';
const STATUS = 'קראו אותי - איך פותחים.txt';
/** Files earlier versions wrote into the results folder. */
const OLD_FILES = ['assets', 'data', 'פתחו אותי.html', 'קראו אותי.txt', 'מצב.txt'];
const AUDIO = /\.(wav|mp3|m4a|flac|ogg)$/i;
const dry = process.argv.includes('--dry');

const read = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Recording id for a file in a day folder: "d-2026-12-18-rec001". Folder names without Latin letters or digits get a short hash. */
export function idFor(folder, file) {
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const day = slug(folder) || crypto.createHash('sha1').update(folder).digest('hex').slice(0, 8);
  const name = slug(path.parse(file).name) || crypto.createHash('sha1').update(file).digest('hex').slice(0, 8);
  return `d-${day}-${name}`;
}

/** SHA-1 of a file's content, read as a stream. */
function hashFile(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/**
 * The id of a recording already on this computer with the same audio, if any: a file in recordings/ (added by hand or
 * by an earlier upload). Hashes of local files are kept in the state, so each is read once.
 */
async function sameRecording(state, size, hash) {
  state.local ??= {};
  for (const f of fs.readdirSync(recordingsDir).filter((f) => AUDIO.test(f))) {
    const st = fs.statSync(path.join(recordingsDir, f));
    if (st.size !== size) continue;
    const known = state.local[f];
    if (!known || known.size !== st.size || known.mtimeMs !== st.mtimeMs) state.local[f] = { size: st.size, mtimeMs: st.mtimeMs, hash: await hashFile(path.join(recordingsDir, f)) };
    if (state.local[f].hash === hash && fs.existsSync(path.join(dataDir, path.parse(f).name.toLowerCase(), 'meta.json'))) return path.parse(f).name.toLowerCase();
  }
  return null;
}

/** Thrown when another process is transcribing the recording right now: try again next pass, not a failure. */
class Busy extends Error {}

/** Runs a script or command and fails loudly; output goes to this run's log. */
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} ${args.slice(0, 2).join(' ')} exited ${r.status ?? r.error?.code}`);
}

function writeStatus(dayDir, lines) {
  const dir = path.join(dayDir, RESULTS);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, STATUS), [...lines, '', `עודכן: ${new Date().toLocaleString('he-IL')}`].join('\n'));
  fs.rmSync(path.join(dir, 'מצב.txt'), { force: true });
}

/** Has Claude read every transcript chunk? Writes claude_flags.json through a headless session. */
function claudeReview(id) {
  const prompt = [
    `Review the kindergarten recording "${id}" for the parent, following scripts/REVIEW.md exactly.`,
    `Read scripts/REVIEW.md, data/settings.json and every file in data/${id}/chunks/ in order.`,
    `Write all your flags, across all chunks, as one JSON array to data/${id}/claude_flags.json (an empty array if nothing stands out).`,
    `Then run: node scripts/analyze.mjs ${id}`,
    'Do not read or change anything else.',
  ].join('\n');
  run(process.env.CLAUDE_CLI || 'claude', [
    '-p', prompt,
    '--permission-mode', 'dontAsk',
    '--allowedTools', 'Read', 'Glob', `Edit(./data/${id}/claude_flags.json)`, `Bash(node scripts/analyze.mjs ${id})`,
    '--no-session-persistence',
  ]);
  const flags = read(path.join(dataDir, id, 'claude_flags.json'), null);
  if (!Array.isArray(flags)) throw new Error('Claude did not write claude_flags.json');
  run(process.execPath, [path.join(root, 'scripts', 'analyze.mjs'), id]);
  return flags.length;
}

/**
 * Rebuilds the day's results: one HTML file with everything inside. Built locally first, then copied over, so Drive
 * syncs a whole file. The same export id every time keeps what the person marked when they download an update.
 */
function exportDay(dayName, dayDir, ids) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'listner-day-'));
  try {
    const name = `אוזן קשבת - ${dayName}.html`;
    const count = buildSingleFile(path.join(tmp, name), ids, { exportId: `drive-${dayName}` });
    const out = path.join(dayDir, RESULTS);
    fs.mkdirSync(out, { recursive: true });
    for (const entry of [...OLD_FILES, ...fs.readdirSync(out).filter((f) => f.endsWith('.html'))]) fs.rmSync(path.join(out, entry), { recursive: true, force: true });
    fs.copyFileSync(path.join(tmp, name), path.join(out, name));
    return { count, name, mb: Math.round(fs.statSync(path.join(out, name)).size / 1024 / 1024) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** What the results folder's text file says once the day is ready: how to open it, for people who aren't technical. */
export function howToOpen({ count, name, mb }, waiting = []) {
  return [
    `אוזן קשבת: הניתוח של היום הזה מוכן (${count} הקלטות).`,
    ...(waiting.length ? [`עוד לא נכנסו: ${waiting.join(', ')}. כשיהיו מוכנות, הקובץ יתעדכן.`] : []),
    '',
    'איך פותחים (צריך מחשב, לא טלפון; לא צריך להתקין כלום):',
    '',
    `1. בתיקייה הזאת יש קובץ אחד: "${name}".`,
    '   לחצו עליו לחיצה ימנית ובחרו "הורדה".',
    '   (לחיצה רגילה רק מציגה תצוגה מקדימה, ולא את התוכנה. אם זה קרה, סגרו וחזרו לשלב 1.)',
    '',
    `2. הקובץ גדול (בערך ${mb} מגה), כי ההקלטות בתוכו. ההורדה יכולה לקחת כמה דקות.`,
    '   אם מופיעה הודעה שאי אפשר לסרוק את הקובץ לאיתור וירוסים, לחצו "הורדה בכל זאת".',
    '   ההודעה מופיעה רק בגלל הגודל של הקובץ.',
    '',
    '3. כשההורדה מסתיימת, פתחו את תיקיית "הורדות" (Downloads) ולחצו פעמיים על הקובץ.',
    '   הוא נפתח בדפדפן.',
    '',
    '4. חכו עד דקה, עד שהמסך נטען. אחר כך בחרו הקלטה מהרשימה בצד והתחילו להאזין.',
    '   הרגעים שכדאי לשמוע נמצאים ברשימה "רגעים לבדיקה". לחיצה על רגע מנגנת אותו.',
    '',
    'אם משהו לא עובד:',
    '- הכי טוב לפתוח ב־Google Chrome. אם הקובץ נפתח בדפדפן אחר ולא עובד:',
    '  לחיצה ימנית על הקובץ ← "פתח באמצעות" ← Google Chrome.',
    '- אם המסך נשאר על "טוען" יותר מכמה דקות, סגרו את הדפדפן ונסו שוב.',
    '',
    'טוב לדעת:',
    '- אחרי ההורדה לא צריך אינטרנט. ההקלטות לא נשלחות לשום מקום.',
    '- מה שתסמנו (נבדק, חשוד, רגעים שמורים) נשמר במחשב הזה ובדפדפן הזה.',
    '- אם יתווספו הקלטות ליום הזה, הקובץ כאן יתעדכן. הורידו אותו שוב; הסימונים שלכם יישארו.',
    '',
    'התמלול אוטומטי וייתכנו בו טעויות. האזינו בעצמכם לפני כל מסקנה.',
  ];
}

async function processFile(state, dayName, dayDir, file) {
  const key = `${dayName}/${file}`;
  const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  const source = path.join(dayDir, file);
  const size = fs.statSync(source).size;
  // The same audio already here (a duplicate upload, or a file you added yourself) reuses that recording's work.
  let entry = state.files[key];
  if (!entry?.hash || entry.size !== size) {
    const hash = await hashFile(source);
    entry = state.files[key] = { id: (await sameRecording(state, size, hash)) ?? idFor(dayName, file), hash, size };
    save();
  }
  const { id } = entry;

  // A recording this watcher didn't create (added by hand, or by another Claude session) belongs to whoever is working
  // on it: never transcribe or review it here. Wait until it is transcribed and reviewed, then only export it.
  if (!id.startsWith('d-')) {
    const a = read(path.join(dataDir, id, 'analysis.json'), {});
    const t = read(path.join(dataDir, id, 'transcribe-status.json'), {});
    if (t.state !== 'done' || !a.claudeReviewed) throw new Busy(`${id} is still being worked on elsewhere (transcription ${t.state ?? 'not started'}, Claude ${a.claudeReviewed ? 'done' : 'not yet'})`);
    entry.done = new Date().toISOString();
    delete entry.error;
    save();
    log(`[${id}] already analysed here, reusing it`);
    return;
  }
  const status = (step) => writeStatus(dayDir, [`בעיבוד: ${file}`, `שלב: ${step}`, '', 'התוצאות יופיעו בתיקייה הזאת בסיום. הקלטה של כמה שעות לוקחת בערך שעה.']);
  log(`[${id}] start (${key})`);

  // 1. Copy in under the recording's id, then prepare.
  const ext = path.extname(file).toLowerCase();
  const local = path.join(recordingsDir, `${id}${ext}`);
  if (!fs.existsSync(path.join(dataDir, id, 'meta.json'))) {
    status('העתקה והכנה');
    fs.copyFileSync(path.join(dayDir, file), local);
    run(process.execPath, [path.join(root, 'scripts', 'prepare.mjs'), path.basename(local)]);
    const metaFile = path.join(dataDir, id, 'meta.json');
    fs.writeFileSync(metaFile, JSON.stringify({ ...read(metaFile, {}), name: `${dayName} · ${file}`, driveDay: dayName }, null, 2));
  }

  // 2. Transcribe (resumes where a stopped run left off), unless another process is on it right now.
  // One transcription at a time on this computer: two would each run at half speed.
  const t0 = read(path.join(dataDir, id, 'transcribe-status.json'), {});
  if (t0.state !== 'done') {
    // Any transcription running on this computer, even between two of its recordings, comes first.
    if (spawnSync('pgrep', ['-f', 'scripts/transcribe.mjs']).status === 0) throw new Busy('another transcription is running');
    for (const other of fs.readdirSync(dataDir)) {
      const s = read(path.join(dataDir, other, 'transcribe-status.json'), {});
      if (s.state === 'running' && Date.now() - new Date(s.updatedAt).getTime() < 10 * 60 * 1000) throw new Busy(`${other} is being transcribed (${s.done}/${s.total})`);
    }
  }
  status('תמלול');
  run(process.execPath, [path.join(root, 'scripts', 'transcribe.mjs'), id]);
  const t = read(path.join(dataDir, id, 'transcribe-status.json'), {});
  if (t.state !== 'done') throw new Error(`transcription ${t.state ?? 'missing'} (${t.done}/${t.total})`);

  // 3. Claude reads the transcript.
  if (!read(path.join(dataDir, id, 'analysis.json'), {}).claudeReviewed) {
    status('קריאה של Claude');
    entry.claudeFlags = claudeReview(id);
  }
  entry.done = new Date().toISOString();
  delete entry.error;
  save();
  log(`[${id}] analysed`);
}

async function main() {
  const config = read(configFile, null);
  if (!config?.inbox) throw new Error(`set the shared folder in ${path.relative(root, configFile)}: { "inbox": "…" }`);
  if (!fs.existsSync(config.inbox)) throw new Error(`shared folder not found (is Google Drive for Desktop running?): ${config.inbox}`);

  const state = read(stateFile, { files: {} });
  const days = fs
    .readdirSync(config.inbox, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

  // New files: audio straight in a day folder, not done yet, and not failed 3 times.
  const sizes = new Map();
  for (const day of days) {
    const dayDir = path.join(config.inbox, day);
    for (const f of fs.readdirSync(dayDir)) {
      const e = state.files[`${day}/${f}`];
      if (!AUDIO.test(f) || e?.done || (e?.failures ?? 0) >= 3) continue;
      sizes.set(`${day}/${f}`, fs.statSync(path.join(dayDir, f)).size);
    }
  }
  if (!sizes.size) return;
  // Skip files still being written: the size must hold for 20 seconds.
  if (!dry) await sleep(20_000);
  const ready = [...sizes].filter(([key, size]) => dry || fs.statSync(path.join(config.inbox, key)).size === size).map(([key]) => key);
  if (dry) return ready.forEach((k) => log(`would process ${k} as ${idFor(...k.split('/'))}`));

  const touched = new Set();
  for (const key of ready) {
    const [day, file] = key.split('/');
    const dayDir = path.join(config.inbox, day);
    touched.add(day);
    try {
      await processFile(state, day, dayDir, file);
    } catch (e) {
      const entry = (state.files[key] ??= { id: idFor(day, file) });
      // Google Drive hasn't downloaded the file to this computer yet, and a background job can't make it: the
      // shared folder must be set to "Available offline" in Finder. Not a failure; try again next pass.
      if (e.errno === -11 || /system error -11/.test(e.message)) {
        log(`[${entry.id}] waiting for Google Drive to download ${key}`);
        writeStatus(dayDir, [`ממתין להורדה מ־Google Drive: ${file}`]);
        continue;
      }
      if (e instanceof Busy) {
        log(`[${entry.id}] waiting: ${e.message}`);
        writeStatus(dayDir, [`בעיבוד: ${file}`, 'שלב: תמלול']);
        continue;
      }
      entry.failures = (entry.failures ?? 0) + 1;
      entry.error = e.message;
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
      log(`[${entry.id}] FAILED (${entry.failures}/3): ${e.message}`);
      writeStatus(dayDir, [`העיבוד של ${file} נכשל, ננסה שוב בהמשך (ניסיון ${entry.failures} מתוך 3).`]);
    }
  }

  // Rebuild each touched day with every recording of that day that is done.
  writeIndex();
  for (const day of touched) {
    const dayDir = path.join(config.inbox, day);
    // A file uploaded twice is in the results once.
    const ids = [...new Set(Object.entries(state.files).filter(([key, e]) => key.startsWith(`${day}/`) && e.done).map(([, e]) => e.id))];
    if (!ids.length) continue;
    const result = exportDay(day, dayDir, ids);
    const failed = Object.entries(state.files).filter(([key, e]) => key.startsWith(`${day}/`) && !e.done).map(([key]) => key.split('/')[1]);
    writeStatus(dayDir, howToOpen(result, failed));
    log(`[${day}] results updated (${result.count} recordings, ${result.mb} MB)`);
  }
}

/** macOS: run a pass every 10 minutes from login on (launchd), logging to data/drive-sync.log. */
function install() {
  const label = 'com.ozen-kashevet.drive-sync';
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
  // launchd starts with a bare PATH: give it the folders of node, ffmpeg, whisper-cli and claude as found now.
  const which = (cmd) => spawnSync('which', [cmd], { encoding: 'utf8' }).stdout.trim();
  const dirs = [process.execPath, which('ffmpeg'), which('whisper-cli'), which('claude')].filter(Boolean).map((p) => path.dirname(p));
  const PATH = [...new Set([...dirs, '/usr/bin', '/bin'])].join(':');
  const logFile = path.join(dataDir, 'drive-sync.log');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.writeFileSync(
    plist,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${esc(process.execPath)}</string><string>${esc(fileURLToPath(import.meta.url))}</string></array>
  <key>WorkingDirectory</key><string>${esc(root)}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${esc(PATH)}</string></dict>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${esc(logFile)}</string>
  <key>StandardErrorPath</key><string>${esc(logFile)}</string>
</dict></plist>
`,
  );
  spawnSync('launchctl', ['bootout', `gui/${process.getuid()}/${label}`], { stdio: 'ignore' });
  run('launchctl', ['bootstrap', `gui/${process.getuid()}`, plist]);
  console.log(`installed: runs every 10 minutes, log in ${path.relative(root, logFile)}`);
}

// One run at a time: a long transcription outlasts the launchd interval.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--install')) {
  install();
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pid = fs.existsSync(lockFile) ? Number(fs.readFileSync(lockFile, 'utf8')) : 0;
  let running = false;
  try {
    if (pid) running = process.kill(pid, 0);
  } catch {}
  if (running) process.exit(0);
  fs.writeFileSync(lockFile, String(process.pid));
  try {
    await main();
  } catch (e) {
    log(`error: ${e.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
}
