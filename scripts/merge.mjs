// Joins recordings into one (a whole day), or splits a joined one back.
//
//   node scripts/merge.mjs join "<name>" rec001 rec002 ...
//   node scripts/merge.mjs split <joinedId>
//
// Join makes a new recording data/day-<ids>/ with the audio played back to back, the transcript, Claude's flags and
// everything you marked (checks, saved moments, heard parts) moved to the new times. The originals stay on disk,
// hidden from the list (meta.json gets mergedInto). Split copies your marks back to the originals and removes the
// joined recording.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const read = (file, fallback = null) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const dir = (id) => path.join(dataDir, id);
const analyze = (id) => execFileSync(process.execPath, [path.join(root, 'scripts/analyze.mjs'), id], { stdio: 'inherit' });

/** The new id of a flag after it moved by `shift` seconds: the flag of the same type that now starts there. */
function flagIdMap(oldFlags, newFlags, shift, keep = () => true) {
  const map = new Map();
  for (const f of oldFlags) {
    if (!keep(f)) continue;
    const match = newFlags.find((n) => n.type === f.type && Math.abs(n.start - (f.start + shift)) < 0.06);
    if (match) map.set(f.id, match.id);
  }
  return map;
}

function join(name, ids) {
  if (ids.length < 2) throw new Error('need at least two recordings');
  const metas = ids.map((id) => read(path.join(dir(id), 'meta.json')));
  metas.forEach((m, i) => {
    if (!m) throw new Error(`${ids[i]} not found`);
    if (m.mergedInto) throw new Error(`${ids[i]} is already part of ${m.mergedInto}`);
    const status = read(path.join(dir(ids[i]), 'transcribe-status.json'), {});
    if (status.state !== 'done') throw new Error(`${ids[i]} is still being transcribed`);
  });
  const id = `day-${ids.join('-')}`;
  const out = dir(id);
  fs.rmSync(out, { recursive: true, force: true }); // a half-made one from a failed run
  fs.mkdirSync(path.join(out, 'parts'), { recursive: true });

  // Audio, back to back, without re-encoding.
  const list = path.join(out, 'concat.txt');
  fs.writeFileSync(list, ids.map((i) => `file '${path.join(dir(i), 'audio.m4a').replace(/'/g, "'\\''")}'`).join('\n'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', path.join(out, 'audio.m4a')]);
  fs.rmSync(list);

  const offsets = [];
  let total = 0;
  for (const m of metas) {
    offsets.push(total);
    total += m.duration;
  }

  // Loudness: each recording padded or cut to exactly its length so later ones line up.
  const perSecond = read(path.join(dir(ids[0]), 'levels.json')).perSecond;
  const db = [];
  ids.forEach((i, k) => {
    const levels = read(path.join(dir(i), 'levels.json'));
    const want = Math.round(metas[k].duration * perSecond);
    const values = levels.db.slice(0, want);
    while (values.length < want) values.push(-90);
    for (const v of values) db.push(v);
  });
  write(path.join(out, 'levels.json'), { perSecond, db });

  // Transcript pieces and Claude's flags, moved to the new times.
  let n = 0;
  const claude = [];
  ids.forEach((i, k) => {
    const partsDir = path.join(dir(i), 'parts');
    for (const f of fs.readdirSync(partsDir).filter((f) => f.endsWith('.json')).sort()) {
      const part = read(path.join(partsDir, f));
      write(path.join(out, 'parts', `${String(n++).padStart(3, '0')}.json`), { ...part, offset: part.offset + offsets[k] });
    }
    for (const f of read(path.join(dir(i), 'claude_flags.json'), [])) claude.push({ ...f, start: f.start + offsets[k], end: f.end + offsets[k] });
  });
  if (claude.length || ids.some((i) => fs.existsSync(path.join(dir(i), 'claude_flags.json')))) write(path.join(out, 'claude_flags.json'), claude);

  write(path.join(out, 'meta.json'), {
    id,
    name,
    duration: total,
    recordedAt: metas[0].recordedAt ?? null,
    sources: ids.map((i, k) => ({ id: i, name: metas[k].name, offset: offsets[k], duration: metas[k].duration })),
  });
  write(path.join(out, 'transcribe-status.json'), { state: 'done', done: n, total: n, updatedAt: new Date().toISOString() });
  analyze(id);

  // Your marks, moved to the new times.
  const newFlags = read(path.join(out, 'analysis.json')).flags;
  const state = { reviews: {}, moments: [], heard: [], lastPosition: 0 };
  ids.forEach((i, k) => {
    const s = read(path.join(dir(i), 'state.json'), { reviews: {}, moments: [] });
    const oldFlags = read(path.join(dir(i), 'analysis.json'), { flags: [] }).flags;
    const map = flagIdMap(oldFlags, newFlags, offsets[k], (f) => s.reviews?.[f.id]);
    for (const [from, to] of map) state.reviews[to] = s.reviews[from];
    for (const m of s.moments ?? []) state.moments.push({ ...m, id: `${m.id}-${k}`, time: m.time + offsets[k] });
    for (const [a, b] of s.heard ?? []) state.heard.push([a + offsets[k], b + offsets[k]]);
    if (s.lastPosition) state.lastPosition = s.lastPosition + offsets[k];
  });
  write(path.join(out, 'state.json'), state);

  for (const i of ids) {
    const metaFile = path.join(dir(i), 'meta.json');
    write(metaFile, { ...read(metaFile), mergedInto: id });
  }
  analyze(id); // refreshes the list counts with the moved marks
  console.log(`joined ${ids.join(' + ')} into ${id}`);
  return id;
}

function split(id) {
  const meta = read(path.join(dir(id), 'meta.json'));
  if (!meta?.sources) throw new Error(`${id} is not a joined recording`);
  const state = read(path.join(dir(id), 'state.json'), { reviews: {}, moments: [] });
  const flags = read(path.join(dir(id), 'analysis.json'), { flags: [] }).flags;
  for (const src of meta.sources) {
    const inside = (t) => t >= src.offset && t < src.offset + src.duration;
    const oldFlags = read(path.join(dir(src.id), 'analysis.json'), { flags: [] }).flags;
    const back = flagIdMap(flags, oldFlags, -src.offset, (f) => state.reviews?.[f.id] && inside(f.start));
    const reviews = {};
    for (const [from, to] of back) reviews[to] = state.reviews[from];
    const clip = ([a, b]) => [Math.max(a, src.offset) - src.offset, Math.min(b, src.offset + src.duration) - src.offset];
    write(path.join(dir(src.id), 'state.json'), {
      reviews,
      moments: (state.moments ?? []).filter((m) => inside(m.time)).map((m) => ({ ...m, id: m.id.replace(/-\d+$/, ''), time: m.time - src.offset })),
      heard: (state.heard ?? []).filter(([a, b]) => b > src.offset && a < src.offset + src.duration).map(clip),
      lastPosition: state.lastPosition && inside(state.lastPosition) ? state.lastPosition - src.offset : 0,
    });
    const metaFile = path.join(dir(src.id), 'meta.json');
    const { mergedInto, ...rest } = read(metaFile);
    write(metaFile, rest);
  }
  fs.rmSync(dir(id), { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(root, 'scripts/analyze.mjs'), ...meta.sources.map((s) => s.id)], { stdio: 'inherit' });
  console.log(`split ${id} back into ${meta.sources.map((s) => s.id).join(', ')}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'join') join(args[0], args.slice(1));
else if (cmd === 'split') split(args[0]);
else console.log('usage: merge.mjs join "<name>" id1 id2 ... | merge.mjs split <id>');
