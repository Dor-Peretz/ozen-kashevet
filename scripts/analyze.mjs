// Builds data/<id>/analysis.json from:
//   whisper.json       Hebrew transcript (whisper.cpp, ivrit.ai model)
//   levels.json        loudness, 10 values per second
//   claude_flags.json  flags Claude wrote after reading the transcript (optional)
// Also writes data/<id>/chunks/*.txt: the transcript in 20-minute pieces for Claude to read.
// Usage: node scripts/analyze.mjs [id ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeIndex } from './prepare.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const CHUNK_SECONDS = 20 * 60;

// Phrases Whisper invents over silence or noise (subtitle credits and the like).
const HALLUCINATIONS = [/^\s*תודה רבה\.?\s*$/, /^\s*תודה\.?\s*$/, /מתרגם/, /תורגם/, /כתוביות/, /תודה שצפיתם/, /תודה רבה שצפיתם/, /הירשמו לערוץ/, /subtitles/i, /translated by/i, /amara/i, /היושב[- ]?ראש/, /כנסת/, /חברות וחברי/, /בקריאה ה(ראשונה|שנייה|שלישית)/];
// Words that can signal danger to a child: secrecy, isolating a child, hiding things from parents.
// Matching is loose on purpose; the parent listens to every hit. See scripts/REVIEW.md.
const SAFETY = [
  // Whole words only (with common prefixes ו/ה/ב/ש/כ/ל/מ), so “חסודות” doesn't match “סוד”.
  { re: /(^|[^\u05d0-\u05ea])[ובהשכלמ]{0,2}סוד(י|ית|ות|ות|ה)?(?![\u05d0-\u05ea])/, why: 'יש אזכור של סוד' },
  { re: /אל\s*(ת[ס]פר|תספרי|תגיד|תגידי|תגלה|תגלי)/, why: 'מישהו אומר לא לספר' },
  { re: /(לא|אסור)\s*(ל)?(ספר|להגיד|לגלות)/, why: 'נאמר שאסור לספר' },
  { re: /(אמא|אבא|הורים|ההורים|לאמא|לאבא|להורים)\s*(לא\s*)?(צריכ|יודע|ידע|ידעו|לדעת)/, why: 'מדברים על מה שההורים יודעים' },
  { re: /(^|[^\u05d0-\u05ea])בינינו|רק אני ואת|רק אני ואתה|אף אחד לא (יודע|ידע|צריך)/, why: 'משהו „רק בינינו”' },
];

const SOUND_ONLY = /^\s*(\([^)]*\)\s*|\[[^\]]*\]\s*)+$/;

const SOUND_NAMES = [
  { re: /בכי|בוכה|יבבה|crying|sob/i, type: 'crying', label: 'בכי' },
  { re: /צעק|צריח|צווח|scream|shout|yell/i, type: 'yelling', label: 'צעקות' },
  { re: /צחוק|laugh/i, type: 'sound', label: 'צחוק' },
  { re: /מוזיק|שיר|שירה|music|sing/i, type: 'sound', label: 'מוזיקה / שירה' },
  { re: /דפיק|טריק|נפיל|בום|חבטה|bang|slam|thud/i, type: 'bang', label: 'חבטה' },
];

const round = (x) => Math.round(x * 10) / 10;
const fmt = (sec) => {
  const s = Math.floor(sec);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function loadJson(file, fallback = null) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}

function meanDb(db, perSecond, start, end) {
  const a = Math.max(0, Math.floor(start * perSecond));
  const b = Math.min(db.length, Math.max(a + 1, Math.ceil(end * perSecond)));
  let p = 0;
  for (let i = a; i < b; i++) p += 10 ** (db[i] / 10);
  return 10 * Math.log10(p / (b - a));
}

function segmentsFrom(whisper, levels) {
  const out = [];
  for (const s of whisper.transcription ?? []) {
    // Drop direction marks and the subtitle-style dashes the model adds at the start of a speaker turn.
    const text = s.text.replace(/[\u202a-\u202e]/g, '').replace(/(^|\s)-(?=\S)/g, '$1').trim();
    if (!text) continue;
    const start = s.offsets.from / 1000;
    const end = s.offsets.to / 1000;
    const tokens = (s.tokens ?? []).filter((t) => !t.text.startsWith('[_') && t.text.trim());
    const conf = tokens.length ? tokens.reduce((a, t) => a + t.p, 0) / tokens.length : 0;
    const sound = SOUND_ONLY.test(text);
    if (!sound && HALLUCINATIONS.some((re) => re.test(text))) continue;
    // Text over near-silence is almost always invented.
    if (!sound && meanDb(levels.db, levels.perSecond, start, end) < -55) continue;
    // The same word repeated many times is a decoding loop, not speech.
    const words = text.split(/\s+/);
    if (words.length >= 4 && new Set(words.map((w) => w.replace(/[.,!?]/g, ''))).size <= 1 && !sound) continue;
    if (/(.)\1{5,}/.test(text) && !sound) continue;
    out.push({ start: round(start), end: round(end), text, conf: Math.round(conf * 100) / 100, ...(sound ? { sound: true } : {}) });
  }
  return out;
}

/** Merge time ranges of the same kind that are close together. */
function mergeRanges(items, gap) {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  const out = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && it.start - last.end <= gap) {
      last.end = Math.max(last.end, it.end);
      last.count = (last.count ?? 1) + 1;
      last.peak = Math.max(last.peak ?? -90, it.peak ?? -90);
      if (it.text) last.texts = [...(last.texts ?? []), it.text];
    } else out.push({ ...it, count: 1, texts: it.text ? [it.text] : [] });
  }
  return out;
}

function loudnessFlags(levels) {
  const { db, perSecond } = levels;
  const flags = [];

  // Loud bangs: a sharp spike well above the previous two seconds.
  const bangs = [];
  const win = 2 * perSecond;
  for (let i = win; i < db.length; i++) {
    if (db[i] < -8) continue;
    const prev = db.slice(i - win, i).sort((a, b) => a - b)[Math.floor(win / 2)];
    if (db[i] - prev >= 18) bangs.push({ start: i / perSecond, end: (i + 1) / perSecond, peak: db[i], jump: db[i] - prev });
  }
  for (const b of mergeRanges(bangs, 2)) {
    flags.push({
      start: b.start,
      end: Math.max(b.end, b.start + 1),
      type: 'bang',
      severity: b.peak >= -4 ? 'medium' : 'low',
      title: b.count > 1 ? `${b.count} חבטות חזקות` : 'חבטה חזקה',
      reason: `קול פתאומי ${b.peak >= -4 ? 'כמעט בעוצמה מלאה' : 'חזק בהרבה מהרגע שלפניו'}. יכול להיות דלת, נפילה או משהו שנזרק.`,
    });
  }

  // Sustained loud stretches: candidate shouting. Two seconds averaging above -14 dBFS.
  const loud = [];
  for (let i = 0; i + 2 * perSecond <= db.length; i += perSecond / 2) {
    const m = meanDb(db, perSecond, i / perSecond, i / perSecond + 2);
    if (m > -14) loud.push({ start: i / perSecond, end: i / perSecond + 2, peak: m });
  }
  for (const l of mergeRanges(loud, 5)) {
    const long = l.end - l.start >= 6;
    flags.push({
      start: l.start,
      end: l.end,
      type: 'yelling',
      severity: long ? 'medium' : 'low',
      title: long ? 'רעש חזק וממושך' : 'רגע רועש',
      reason: `חזק מאוד במשך ${Math.round(l.end - l.start)} שניות. יכול להיות מישהו שצועק, או ילדים שמשחקים ברעש.`,
    });
  }

  // Long silences: 10+ minutes where 90% of the time is near-silent.
  let runStart = null;
  const minute = 60 * perSecond;
  for (let i = 0; i <= db.length; i += minute) {
    const slice = db.slice(i, i + minute);
    const quiet = slice.length > 0 && [...slice].sort((a, b) => a - b)[Math.floor(slice.length * 0.9)] < -55;
    if (quiet && runStart === null) runStart = i / perSecond;
    if (!quiet && runStart !== null) {
      const end = i / perSecond;
      if (end - runStart >= 600)
        flags.push({
          start: runStart,
          end,
          type: 'silence',
          severity: 'low',
          title: `${Math.round((end - runStart) / 60)} דקות של כמעט שקט`,
          reason: 'יכול להיות שעת מנוחה, או שהמקליט היה מכוסה או רחוק מהילדים.',
        });
      runStart = null;
    }
  }
  return flags;
}

/** A name with optional Hebrew prefixes (ו/ה/ל/ש/כ/מ/ב), as a whole word. */
export function nameRegex(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\u05d0-\\u05ea\\w])[ובהלשכמ]{0,2}(${escaped})(?![\\u05d0-\\u05ea\\w])`, 'i');
}

function transcriptFlags(segments, levels, childNames = [], customWords = []) {
  const flags = [];

  // Your child's name: every time it is said, grouped when close together.
  const names = childNames.map((n) => ({ n, re: nameRegex(n) }));
  if (names.length) {
    const hits = segments
      .filter((s) => !s.sound && names.some(({ re }) => re.test(s.text)))
      .map((s) => ({ start: s.start, end: s.end, text: s.text }));
    for (const g of mergeRanges(hits, 20)) {
      const said = [...new Set(names.filter(({ re }) => g.texts.some((t) => re.test(t))).map(({ n }) => n))];
      flags.push({
        start: g.start,
        end: g.end,
        type: 'name',
        severity: 'medium',
        title: g.count > 1 ? `השם „${said.join('/')}” נאמר ${g.count} פעמים` : `נאמר השם „${said.join('/')}”`,
        reason: 'כדאי להקשיב מה נאמר לילד/ה או עליו/ה, ובאיזה טון.',
        quote: g.texts.slice(0, 2).join(' … '),
      });
    }
  }

  // Sound tags from the model, grouped.
  for (const kind of SOUND_NAMES) {
    const hits = segments.filter((s) => s.sound && kind.re.test(s.text)).map((s) => ({ start: s.start, end: s.end, text: s.text }));
    for (const g of mergeRanges(hits, kind.type === 'crying' ? 45 : 60)) {
      const secs = g.end - g.start;
      let severity = 'low';
      if (kind.type === 'crying') severity = secs >= 120 ? 'high' : secs >= 30 ? 'medium' : 'low';
      if (kind.type === 'yelling') severity = 'medium';
      flags.push({
        start: g.start,
        end: g.end,
        type: kind.type,
        severity,
        title: kind.type === 'crying' ? (secs >= 60 ? `בכי במשך כ־${Math.round(secs / 60)} דקות` : 'בכי') : kind.label,
        reason: kind.type === 'crying' ? 'מודל התמלול שמע כאן בכי. כדאי להקשיב אם מישהו מגיב לילד/ה.' : `מודל התמלול שמע: ${[...new Set(g.texts)].slice(0, 3).join(' ')}`,
      });
    }
  }

  // Words you asked to watch for.
  const words = customWords.map((w) => ({ w, re: nameRegex(w) }));
  if (words.length) {
    const hits = segments
      .filter((s) => !s.sound && words.some(({ re }) => re.test(s.text)))
      .map((s) => ({ start: s.start, end: s.end, text: s.text }));
    for (const g of mergeRanges(hits, 20)) {
      const said = [...new Set(words.filter(({ re }) => g.texts.some((t) => re.test(t))).map(({ w }) => w))];
      flags.push({
        start: g.start,
        end: g.end,
        type: 'custom',
        severity: 'medium',
        title: `נאמר: „${said.join('”, „')}”`,
        reason: 'מילה שביקשת לעקוב אחריה. ייתכן שהתמלול שמע לא נכון, כדאי להקשיב.',
        quote: g.texts.slice(0, 2).join(' … '),
      });
    }
  }

  // Possible safety concerns: always high, the parent decides.
  for (const seg of segments) {
    if (seg.sound) continue;
    const hit = SAFETY.find((k) => k.re.test(seg.text));
    if (!hit) continue;
    flags.push({
      start: seg.start,
      end: seg.end,
      type: 'danger',
      severity: 'high',
      title: 'אולי דיבור על סוד',
      reason: `בתמלול ${hit.why}. ייתכן שהמילים נשמעו לא נכון. כדאי להקשיב מי אומר, למי ובאיזה טון.`,
      quote: seg.text,
    });
  }

  // Other sound tags the model wrote that are not in the list above.
  const otherHits = segments
    .filter((s) => s.sound && !SOUND_NAMES.some((k) => k.re.test(s.text)))
    .map((s) => ({ start: s.start, end: s.end, text: s.text }));
  for (const g of mergeRanges(otherHits, 60))
    flags.push({ start: g.start, end: g.end, type: 'sound', severity: 'low', title: 'קול', reason: `מודל התמלול שמע: ${[...new Set(g.texts)].slice(0, 3).join(' ')}` });

  // Unclear speech: something was said loudly enough to matter, but the model was unsure.
  const unclear = segments
    .filter((s) => !s.sound && s.conf < 0.5 && meanDb(levels.db, levels.perSecond, s.start, s.end) > -35)
    .map((s) => ({ start: s.start, end: s.end, text: s.text }));
  for (const g of mergeRanges(unclear, 20)) {
    if (g.count < 2 && g.end - g.start < 4) continue;
    flags.push({
      start: g.start,
      end: g.end,
      type: 'unclear',
      severity: 'low',
      title: 'דיבור שלא הצלחנו להבין',
      reason: 'מישהו מדבר מספיק ברור כדי שזה ישנה, אבל התמלול לא בטוח. כדאי להקשיב בעצמך.',
      quote: g.texts.slice(0, 2).join(' … '),
    });
  }
  return flags;
}

function writeChunks(id, segments, duration) {
  const dir = path.join(dataDir, id, 'chunks');
  fs.mkdirSync(dir, { recursive: true });
  for (let c = 0, start = 0; start < duration; c++, start += CHUNK_SECONDS) {
    const lines = segments
      .filter((s) => s.start >= start && s.start < start + CHUNK_SECONDS)
      .map((s) => `[${fmt(s.start)}] ${s.sound ? '' : `(${Math.round(s.conf * 100)}%) `}${s.text}`);
    fs.writeFileSync(path.join(dir, `${String(c).padStart(2, '0')}.txt`), `# ${id} ${fmt(start)}–${fmt(Math.min(duration, start + CHUNK_SECONDS))}\n${lines.join('\n')}\n`);
  }
}

function analyze(id) {
  const dir = path.join(dataDir, id);
  const meta = loadJson(path.join(dir, 'meta.json'));
  const levels = loadJson(path.join(dir, 'levels.json'));
  // Transcript pieces written by transcribe.mjs, each with its offset into the recording.
  const partsDir = path.join(dir, 'parts');
  const parts = fs.existsSync(partsDir)
    ? fs.readdirSync(partsDir).filter((f) => f.endsWith('.json')).sort().map((f) => loadJson(path.join(partsDir, f)))
    : [];
  const whisper = parts.length
    ? {
        transcription: parts.flatMap((p) =>
          p.transcription.map((s) => ({
            ...s,
            offsets: { from: s.offsets.from + p.offset * 1000, to: s.offsets.to + p.offset * 1000 },
          })),
        ),
      }
    : null;
  // How far transcription got without gaps.
  let transcribedUntil = 0;
  for (const p of [...parts].sort((a, b) => a.offset - b.offset)) if (Math.abs(p.offset - transcribedUntil) < 1) transcribedUntil = p.offset + p.length;
  if (!meta || !levels) return console.log(`[${id}] not prepared yet`);

  const segments = whisper ? segmentsFrom(whisper, levels) : [];
  if (whisper) writeChunks(id, segments, transcribedUntil);
  const claude = loadJson(path.join(dir, 'claude_flags.json'), []);
  const { childNames = [], customWords = [] } = loadJson(path.join(dataDir, 'settings.json'), {});

  const flags = [...loudnessFlags(levels), ...(whisper ? transcriptFlags(segments, levels, childNames, customWords) : []), ...claude]
    .map((f) => ({ ...f, start: round(f.start), end: round(f.end) }))
    .sort((a, b) => a.start - b.start || a.type.localeCompare(b.type));
  // Stable ids (type + start time), so a check you made survives re-analysis as more transcript arrives.
  const seen = new Map();
  for (const f of flags) {
    const base = `${f.type}-${Math.round(f.start * 10)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    f.id = n ? `${base}-${n + 1}` : base;
  }

  const analysis = {
    id,
    model: whisper ? 'ivrit-ai/whisper-large-v3-turbo + loudness + Claude review' : 'loudness only',
    analyzedUntil: whisper ? Math.min(meta.duration, transcribedUntil) : 0,
    transcribed: !!whisper,
    claudeReviewed: fs.existsSync(path.join(dir, 'claude_flags.json')),
    segments,
    flags,
  };
  fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify(analysis));
  const by = flags.reduce((m, f) => ((m[f.type] = (m[f.type] ?? 0) + 1), m), {});
  console.log(`[${id}] ${segments.length} lines, ${flags.length} flags`, by);
}

const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(dataDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
for (const id of ids) analyze(id);
writeIndex();
