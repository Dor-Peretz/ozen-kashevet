// Makes an invented kindergarten day for the demo video. Nothing here is real: names, words and events are made up.
// Usage: node demo-video/make-mock-data.mjs <outDataDir>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, { recursive: true });
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const CHILD = 'נועה';
fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify({ childNames: [CHILD], customWords: ['מכה', 'לבד בחדר'] }, null, 2));

const calm = [
  'בוקר טוב ילדים, בואו נשב במעגל', 'מי רוצה לספר מה עשה בשבת?', 'עכשיו נשיר את שיר הבוקר', 'יופי, כל הכבוד לכולם',
  'בואו נשטוף ידיים לפני האוכל', 'מי עוד לא קיבל כריך?', 'אפשר עוד מים בבקשה?', 'עכשיו יוצאים לחצר, לשים כובעים',
  'תורך בנדנדה, אחר כך שלו', 'איזה מגדל יפה בניתם', 'מי רוצה לצייר עם צבעי מים?', 'נאסוף את הקוביות לקופסה',
  'שקט, עכשיו סיפור', 'הדובי הלך ליער וחיפש דבש', 'מה לדעתכם קרה אחר כך?', 'יופי של רעיון',
  'עכשיו מנוחה, כולם על המזרנים', 'עוד חמש דקות ההורים מגיעים', 'מי רוצה לעזור לסדר?', 'תודה רבה, אתם עוזרים מצוינים',
];
const day = (dur) => {
  const segments = [];
  for (let t = 4; t < dur - 10; ) {
    const len = 2 + rnd() * 5;
    if (rnd() < 0.08) segments.push({ start: t, end: t + 2, text: rnd() < 0.5 ? '(צחוק)' : '(מוזיקה)', conf: 0.9, sound: true });
    else segments.push({ start: Math.round(t), end: +(t + len).toFixed(2), text: calm[Math.floor(rnd() * calm.length)], conf: +(0.6 + rnd() * 0.38).toFixed(2) });
    t += len + 1 + rnd() * (rnd() < 0.15 ? 40 : 6);
  }
  return segments;
};

const recs = [
  { id: 'demo1', name: 'יום ראשון', dur: 9 * 3600, recordedAt: '2026-11-29T07:45:00', state: 'done', main: true },
  { id: 'demo2', name: 'יום שני', dur: 4 * 3600 + 40 * 60, recordedAt: '2026-11-30T07:40:00', state: 'done' },
  { id: 'demo3', name: 'יום שלישי', dur: 3 * 3600 + 55 * 60, recordedAt: '2026-12-01T07:50:00', state: 'running' },
];

// Moments in the main day that the app flags (all invented).
const story = [
  { t: 1260, type: 'name', sev: 'medium', title: `שמעתי את השם ${CHILD}`, reason: 'השם שלה נאמר בשיחה', quote: `${CHILD}, בואי לשבת ליד חברים`, loud: 0 },
  { t: 2710, type: 'crying', sev: 'medium', title: 'בכי של ילד', reason: 'נשמע בכי ממושך, כ־40 שניות', quote: '(בכי)', loud: 8, len: 40 },
  { t: 3950, type: 'yelling', sev: 'medium', title: 'צעקה של מבוגר', reason: 'קול חזק בהרבה מהרגיל בחדר', quote: 'די! לשבת עכשיו במקום!', loud: 22, len: 6 },
  { t: 5420, type: 'bang', sev: 'low', title: 'חבטה חזקה', reason: 'קפיצה פתאומית בעוצמה', loud: 30, len: 1 },
  { t: 6630, type: 'harsh', sev: 'medium', title: 'מילים קשות', reason: 'פנייה בטון פוגעני לילד', quote: 'אתה תמיד עושה בלגן', loud: 12, len: 5 },
  { t: 8110, type: 'danger', sev: 'high', title: 'ילדה לבד בחדר', reason: 'נאמר שילדה נשארה לבד בחדר. כדאי להאזין ולוודא', quote: 'רגע, מי נשאר לבד בחדר השני?', loud: 6, len: 8 },
  { t: 9040, type: 'custom', sev: 'medium', title: 'מילה שבחרת: מכה', reason: 'המילה "מכה" נאמרה', quote: 'הוא נתן לי מכה', loud: 4, len: 4 },
  { t: 10380, type: 'name', sev: 'medium', title: `שמעתי את השם ${CHILD}`, reason: 'השם שלה נאמר', quote: `${CHILD} אכלה יפה היום`, loud: 0 },
  { t: 11900, type: 'silence', sev: 'low', title: 'שקט ממושך', reason: '12 דקות כמעט בלי קול', loud: -20, len: 720 },
  { t: 13300, type: 'unclear', sev: 'low', title: 'דיבור לא ברור', reason: 'התמלול לא בטוח במה שנאמר', loud: 0, len: 6 },
];
// Spread the story over the 9-hour day.
for (const e of story) e.t = Math.round(e.t * 2.25);
const sid = (i) => `${story[i].type}-${story[i].t}`;

const silence = path.join(out, '_silence.m4a');
for (const r of recs) {
  const dir = path.join(out, r.id);
  fs.mkdirSync(dir, { recursive: true });
  const perSecond = 10;
  const n = Math.round(r.dur * perSecond);
  const db = new Array(n);
  let base = -40;
  for (let i = 0; i < n; i++) {
    // The shape of a day: busy mornings and yard time, a quiet nap, calmer afternoon.
    const hour = i / perSecond / 3600;
    const target = hour < 0.5 ? -38 : hour < 2 ? -30 : hour < 3.2 ? -22 : hour < 4.5 ? -32 : hour < 6 ? -50 : hour < 7.5 ? -27 : -35;
    base += (target - base) * 0.002 + (rnd() - 0.5) * 1.6;
    db[i] = Math.round(base + (rnd() - 0.5) * 12 + (rnd() < 0.01 ? 12 : 0));
  }
  const events = r.main
    ? story
    : Array.from({ length: 9 }, (_, k) => ({ t: Math.round(r.dur * (0.08 + k * 0.1) + rnd() * 400), type: ['yelling', 'bang', 'name', 'crying', 'sound'][k % 5], sev: k % 4 === 0 ? 'medium' : 'low', title: 'רגע להאזנה', reason: 'עלייה בעוצמה', loud: 15, len: 4 }));
  if (!r.main && r.id === 'demo2') events[3] = { ...events[3], type: 'danger', sev: 'high', title: 'חשש לבטיחות', reason: 'כדאי להאזין' };
  for (const e of events) {
    const len = e.len ?? 3;
    for (let s = (e.t - 20) * perSecond; s < (e.t + len + 20) * perSecond && s < n; s++) {
      const inside = s >= e.t * perSecond && s < (e.t + len) * perSecond;
      db[s] = Math.min(-2, Math.round(db[s] + (inside ? e.loud : e.loud * 0.4) + (rnd() - 0.5) * 4));
    }
  }
  const segments = day(r.dur);
  for (const e of events) if (e.quote) segments.push({ start: e.t, end: e.t + (e.len ?? 3), text: e.quote, conf: e.type === 'unclear' ? 0.31 : 0.88, sound: e.quote.startsWith('(') });
  segments.sort((a, b) => a.start - b.start);
  const flags = events.map((e) => ({ id: `${e.type}-${e.t}`, start: e.t, end: e.t + (e.len ?? 3), type: e.type, severity: e.sev, title: e.title, reason: e.reason, ...(e.quote ? { quote: e.quote } : {}) }));
  // a sprinkle of low "if you have time" flags
  for (let k = 0; k < (r.main ? 14 : 20); k++) {
    const t = Math.round(300 + rnd() * (r.dur - 600));
    flags.push({ id: `sound-${t}`, start: t, end: t + 2, type: rnd() < 0.5 ? 'sound' : 'bang', severity: 'low', title: rnd() < 0.5 ? 'קול חריג' : 'חבטה', reason: 'קפיצה בעוצמה' });
  }
  const analyzedUntil = r.state === 'running' ? r.dur * 0.62 : r.dur;
  fs.writeFileSync(path.join(dir, 'levels.json'), JSON.stringify({ perSecond, db }));
  fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify({ id: r.id, model: 'ivrit-ai turbo', analyzedUntil, transcribed: r.state === 'done', claudeReviewed: r.state === 'done', segments: segments.filter((s) => s.start < analyzedUntil), flags: flags.filter((f) => f.start < analyzedUntil) }));
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ id: r.id, name: r.name, duration: r.dur, recordedAt: r.recordedAt }, null, 2));
  const reviews = r.main ? { [sid(0)]: 'reviewed', [sid(1)]: 'reviewed', [sid(2)]: 'suspicious' } : {};
  const moments = r.main ? [{ id: 'm1', time: story[2].t + 12, note: 'לשאול את הגננת מה קרה כאן', tag: 'recheck', createdAt: '2026-11-29T20:10:00Z' }, { id: 'm2', time: story[6].t + 5, note: 'לדבר עם נועה בערב', tag: 'important', createdAt: '2026-11-29T20:20:00Z' }, { id: 'm3', time: story[5].t + 2, note: 'מי נשארה לבד? לברר מחר בבוקר', tag: 'important', createdAt: '2026-11-29T20:25:00Z' }, { id: 'm4', time: story[7].t, note: 'נועה אכלה יפה 💜', tag: 'ok', createdAt: '2026-11-29T20:30:00Z' }] : [];
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ reviews, moments, lastPosition: r.main ? story[2].t : 0, heard: r.main ? [[0, 3200], [6000, 9100]] : [] }));
  r.flags = flags.filter((f) => f.start < analyzedUntil);
  r.reviews = reviews;
  if (!fs.existsSync(silence)) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', String(9 * 3600), '-c:a', 'aac', '-b:a', '16k', silence]);
  fs.copyFileSync(silence, path.join(dir, 'audio.m4a'));
}

const index = recs.map((r) => {
  const flagCounts = { high: 0, medium: 0, low: 0 };
  for (const f of r.flags) if (!r.reviews[f.id]) flagCounts[f.severity]++;
  return {
    id: r.id, name: r.name, duration: r.dur, recordedAt: r.recordedAt, flagCounts, totalFlags: r.flags.length,
    analyzedUntil: r.state === 'running' ? r.dur * 0.62 : r.dur, updatedAt: Date.now(),
    transcription: r.state === 'running' ? { state: 'running', done: 15, total: 24, updatedAt: '2099-01-01T00:00:00Z' } : { state: 'done', done: 24, total: Math.ceil(r.dur / 600) },
    heardPercent: r.main ? 18 : 0, suspiciousCount: r.main ? 1 : 0,
  };
});
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 2));
console.log('mock data in', out);
