// Makes a copy of everything to send to someone else: the app, all recordings, the transcripts, the flags and your
// marks, in one zip. They unzip it and double-click "פתחו אותי.html" — no install, no internet, no server.
// What they mark is kept in their own browser.
//
//   node scripts/export.mjs            -> exports/ozen-kashevet-<date>.zip
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipFolder } from './zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const appDir = path.join(root, 'app');
const read = (file, fallback = null) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);

/**
 * Builds the shareable copy (the app plus the given recordings) in `out`, replacing what was there.
 * `ids` defaults to every recording in data/index.json. Returns the number of recordings in it.
 */
export function buildCopy(out, ids = null) {
  // 1. The app, built to open from a folder.
  // Vite's own entry file through this Node, because `npx` is a .cmd file on Windows that execFile can't start.
  execFileSync(process.execPath, [path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'copy', '--logLevel', 'warn'], {
    cwd: appDir,
    stdio: 'inherit',
  });
  const built = path.join(appDir, 'dist-copy');

  const day = new Date().toISOString().slice(0, 10);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'data'), { recursive: true });
  fs.cpSync(path.join(built, 'assets'), path.join(out, 'assets'), { recursive: true });

  // A page opened from a folder can't load module scripts or "crossorigin" files, so load the app as a plain script,
  // after the data.
  const html = fs
    .readFileSync(path.join(built, 'index.html'), 'utf8')
    .replace(/ crossorigin/g, '')
    .replace(/<script type="module" src="([^"]+)"><\/script>/, '<script src="data/data.js"></script>\n    <script defer src="$1"></script>');
  if (!html.includes('data/data.js')) throw new Error('could not find the app script in index.html');
  fs.writeFileSync(path.join(out, 'פתחו אותי.html'), html);

  // 2. Recordings, analysis and marks.
  const index = read(path.join(dataDir, 'index.json'), []).filter((r) => !ids || ids.includes(r.id));
  const data = {
    exportId: `${day}-${Date.now().toString(36)}`,
    exportedAt: new Date().toISOString(),
    index,
    settings: read(path.join(dataDir, 'settings.json'), { childNames: [], customWords: [] }),
    recordings: {},
    states: {},
  };
  for (const r of index) {
    const dir = path.join(dataDir, r.id);
    data.recordings[r.id] = { analysis: read(path.join(dir, 'analysis.json')), levels: read(path.join(dir, 'levels.json')) };
    data.states[r.id] = read(path.join(dir, 'state.json'), { reviews: {}, moments: [] });
    fs.mkdirSync(path.join(out, 'data', r.id));
    // Cloned on the same disk where the file system supports it (macOS APFS); otherwise a plain copy.
    fs.copyFileSync(path.join(dir, 'audio.m4a'), path.join(out, 'data', r.id, 'audio.m4a'), fs.constants.COPYFILE_FICLONE);
  }
  fs.writeFileSync(path.join(out, 'data', 'data.js'), `window.LISTNER_DATA = ${JSON.stringify(data)};\n`);

  fs.writeFileSync(
    path.join(out, 'קראו אותי.txt'),
    [
      'אוזן קשבת: עותק לשיתוף',
      '',
      '1. פתחו (חלצו) את קובץ ה־zip.',
      '2. לחצו פעמיים על "פתחו אותי.html". הוא ייפתח בדפדפן (מומלץ Chrome).',
      '3. בחרו הקלטה מהרשימה והתחילו להאזין. הרגעים שסומנו נמצאים ברשימה "רגעים לבדיקה".',
      '',
      'לא צריך להתקין כלום ולא צריך אינטרנט. ההקלטות לא נשלחות לשום מקום.',
      'מה שתסמנו (נבדק, חשוד, רגעים שמורים) נשמר בדפדפן שבו פתחתם, במחשב הזה בלבד.',
      'אל תזיזו את הקבצים מתוך התיקייה: הדף צריך את התיקיות data ו־assets שלידו.',
      '',
      'התמלול אוטומטי וייתכנו בו טעויות. האזינו בעצמכם לפני כל מסקנה.',
    ].join('\n'),
  );
  return index.length;
}

// 3. One file to send.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = `ozen-kashevet-${new Date().toISOString().slice(0, 10)}`;
  const out = path.join(root, 'exports', name);
  const count = buildCopy(out);
  const zip = path.join(root, 'exports', `${name}.zip`);
  fs.rmSync(zip, { force: true });
  zipFolder(out, zip);
  const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(0);
  console.log(`ready: ${zip} (${mb} MB, ${count} recordings)`);
}
