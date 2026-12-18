// Makes a copy of everything to send to someone else: the app, all recordings, the transcripts, the flags and your
// marks. They open it by double-clicking an HTML file — no install, no internet, no server. What they mark is kept
// in their own browser.
//
//   node scripts/export.mjs            -> exports/ozen-kashevet-<date>.zip   (a folder, zipped)
//   node scripts/export.mjs --single   -> exports/ozen-kashevet-<date>.html  (one file, audio inside)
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
/** Builds the app to open from a file, with no server. Returns the build folder. */
function buildApp() {
  // Vite's own entry file through this Node, because `npx` is a .cmd file on Windows that execFile can't start.
  execFileSync(process.execPath, [path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'copy', '--logLevel', 'warn'], {
    cwd: appDir,
    stdio: 'inherit',
  });
  return path.join(appDir, 'dist-copy');
}

/** The recordings' analysis and marks, as the app reads them from window.LISTNER_DATA. */
function collectData(ids, exportId) {
  const day = new Date().toISOString().slice(0, 10);
  const index = read(path.join(dataDir, 'index.json'), []).filter((r) => !ids || ids.includes(r.id));
  const data = {
    exportId: exportId ?? `${day}-${Date.now().toString(36)}`,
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
  }
  return data;
}

/**
 * Builds one HTML file with everything inside it: the app, the analysis and the audio (base64). The person downloads
 * that one file and double-clicks it. `exportId` keeps their marks when they download an updated file for the same
 * day. Returns the number of recordings in it.
 */
export function buildSingleFile(file, ids = null, { exportId } = {}) {
  const built = buildApp();
  const data = collectData(ids, exportId);
  const html = fs.readFileSync(path.join(built, 'index.html'), 'utf8');
  const scriptTag = /<script type="module" crossorigin src="([^"]+)"><\/script>/;
  const m = scriptTag.exec(html);
  if (!m) throw new Error('could not find the app script in index.html');
  // Inside an inline script, "</script" would end it early.
  const inline = (text) => text.replace(/<\/script/gi, '<\\/script');
  const app = inline(fs.readFileSync(path.join(built, m[1]), 'utf8'));
  const head = html
    .replace(scriptTag, `<script>window.LISTNER_DATA = ${inline(JSON.stringify(data))};</script>`)
    .split('<body>')[0];

  // Written piece by piece: the audio makes the file hundreds of MB.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'w');
  try {
    fs.writeSync(fd, `${head}<body>\n    <div id="root"><p style="font:18px system-ui,sans-serif;text-align:center;margin-top:30vh;color:#555">טוען את ההקלטות… זה יכול לקחת עד דקה.</p></div>\n`);
    for (const r of data.index) {
      fs.writeSync(fd, `    <script type="application/octet-stream" id="audio-${r.id}">`);
      fs.writeSync(fd, fs.readFileSync(path.join(dataDir, r.id, 'audio.m4a')).toString('base64'));
      fs.writeSync(fd, '</script>\n');
    }
    fs.writeSync(fd, `    <script>${app}</script>\n  </body>\n</html>\n`);
  } finally {
    fs.closeSync(fd);
  }
  return data.index.length;
}

export function buildCopy(out, ids = null) {
  // 1. The app, built to open from a folder.
  const built = buildApp();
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
  const data = collectData(ids);
  const { index } = data;
  for (const r of index) {
    const dir = path.join(dataDir, r.id);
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
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--single')) {
  const file = path.join(root, 'exports', `ozen-kashevet-${new Date().toISOString().slice(0, 10)}.html`);
  const count = buildSingleFile(file);
  console.log(`ready: ${file} (${(fs.statSync(file).size / 1024 / 1024).toFixed(0)} MB, ${count} recordings)`);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = `ozen-kashevet-${new Date().toISOString().slice(0, 10)}`;
  const out = path.join(root, 'exports', name);
  const count = buildCopy(out);
  const zip = path.join(root, 'exports', `${name}.zip`);
  fs.rmSync(zip, { force: true });
  zipFolder(out, zip);
  const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(0);
  console.log(`ready: ${zip} (${mb} MB, ${count} recordings)`);
}
