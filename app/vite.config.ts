import react from '@vitejs/plugin-react';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// LISTNER_DATA points the app at another data folder, relative to app/ (the demo video uses ../demo-video/data: invented data).
const dataDir = process.env.LISTNER_DATA ? path.resolve(process.env.LISTNER_DATA) : path.resolve(__dirname, '../data');

/** Keeps the sidebar counts to flags you haven't checked or dismissed yet. */
function updateIndexCounts(id: string, reviews: Record<string, string>, heard: [number, number][] = []) {
  const analysisFile = path.join(dataDir, id, 'analysis.json');
  const indexFile = path.join(dataDir, 'index.json');
  if (!fs.existsSync(analysisFile) || !fs.existsSync(indexFile)) return;
  const flags = (JSON.parse(fs.readFileSync(analysisFile, 'utf8')).flags ?? []) as { id: string; severity: 'high' | 'medium' | 'low' }[];
  const flagCounts = { high: 0, medium: 0, low: 0 };
  for (const f of flags) if (!reviews[f.id]) flagCounts[f.severity] += 1;
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { id: string; duration: number }[];
  const heardSeconds = heard.reduce((sum, [s, e]) => sum + (e - s), 0);
  fs.writeFileSync(
    indexFile,
    JSON.stringify(index.map((r) => (r.id === id ? { ...r, flagCounts, totalFlags: flags.length, suspiciousCount: flags.filter((f) => reviews[f.id] === 'suspicious').length, heardPercent: Math.min(100, Math.round((heardSeconds / r.duration) * 100)) } : r)), null, 2),
  );
}

/** Saves what you do in the app (checked flags, your own moments) to data/<id>/state.json. */
function stateApi(): Plugin {
  return {
    name: 'listner-state',
    configureServer(server) {
      // Your child's names and words you want flagged: { childNames?: string[], customWords?: string[] }.
      // Saving re-runs the analysis so the new flags appear.
      server.middlewares.use('/api/settings', (req, res) => {
        const file = path.join(dataDir, 'settings.json');
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            try {
              const update = JSON.parse(body) as Record<string, unknown>;
              const clean = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((n) => String(n).trim()).filter(Boolean))].slice(0, 50) : []);
              const current = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string[]>) : {};
              const next = { childNames: current.childNames ?? [], customWords: current.customWords ?? [] };
              if ('childNames' in update) next.childNames = clean(update.childNames);
              if ('customWords' in update) next.customWords = clean(update.customWords);
              fs.writeFileSync(file, JSON.stringify(next, null, 2));
              execFile(process.execPath, [path.resolve(__dirname, '../scripts/analyze.mjs')], () => {
                res.statusCode = 204;
                res.end();
              });
            } catch {
              res.statusCode = 400;
              res.end();
            }
          });
          return;
        }
        res.setHeader('content-type', 'application/json');
        res.end(fs.existsSync(file) ? fs.readFileSync(file) : '{"childNames":[],"customWords":[]}');
      });

      // Set when a recording started (the files carry no date): { recordedAt: ISO string | null }
      // Recording files, read from disk on every request so recordings added or joined while the app runs show up.
      // (Vite's own public folder only knows the files that existed when it started.) Audio supports seeking.
      const types: Record<string, string> = { '.json': 'application/json', '.m4a': 'audio/mp4' };
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0]);
        const m = /^\/(?:([a-z0-9_-]+)\/)?(index\.json|audio\.m4a|levels\.json|analysis\.json|meta\.json)$/i.exec(url);
        if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        const file = path.join(dataDir, m[1] ?? '', m[2]);
        if (!fs.existsSync(file)) return next();
        const size = fs.statSync(file).size;
        res.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
        res.setHeader('accept-ranges', 'bytes');
        res.setHeader('cache-control', 'no-store');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (range) {
          const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
          if (start >= size || start > end) {
            res.statusCode = 416;
            res.setHeader('content-range', `bytes */${size}`);
            return res.end();
          }
          res.statusCode = 206;
          res.setHeader('content-range', `bytes ${start}-${end}/${size}`);
          res.setHeader('content-length', end - start + 1);
          if (req.method === 'HEAD') return res.end();
          return fs.createReadStream(file, { start, end }).pipe(res);
        }
        res.setHeader('content-length', size);
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(file).pipe(res);
      });

      // A piece of a recording as its own small audio file, to send without the whole recording.
      // GET /api/clip?id=rec001&start=476&end=550 (at most 10 minutes).
      server.middlewares.use('/api/clip', (req, res) => {
        const q = new URL(req.url ?? '', 'http://x').searchParams;
        const id = q.get('id') ?? '';
        const start = Number(q.get('start'));
        const end = Number(q.get('end'));
        const metaFile = path.join(dataDir, id, 'meta.json');
        if (!/^[a-z0-9_-]+$/i.test(id) || !fs.existsSync(metaFile) || !(start >= 0) || !(end > start) || end - start > 600) {
          res.statusCode = 400;
          return res.end();
        }
        const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as { name: string; recordedAt?: string | null };
        // Named by the clock time when the recording's start is known, otherwise by the position in the file.
        const stamp = (sec: number) => {
          if (meta.recordedAt) return new Date(new Date(meta.recordedAt).getTime() + sec * 1000).toTimeString().slice(0, 8).replace(/:/g, '-');
          const s = Math.floor(sec);
          return `${Math.floor(s / 3600)}-${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}-${String(s % 60).padStart(2, '0')}`;
        };
        const name = `${meta.name.replace(/\.[^.]+$/, '')}_${stamp(start)}_${stamp(end)}.m4a`;
        const tmp = path.join(os.tmpdir(), `listner-clip-${process.pid}-${Date.now()}.m4a`);
        execFile(
          'ffmpeg',
          ['-v', 'error', '-y', '-ss', String(start), '-i', path.join(dataDir, id, 'audio.m4a'), '-t', String(end - start), '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp],
          (err) => {
            if (err) {
              res.statusCode = 500;
              return res.end();
            }
            res.setHeader('content-type', 'audio/mp4');
            res.setHeader('content-disposition', `attachment; filename="clip.m4a"; filename*=UTF-8''${encodeURIComponent(name)}`);
            res.setHeader('content-length', fs.statSync(tmp).size);
            const stream = fs.createReadStream(tmp);
            stream.on('close', () => fs.rm(tmp, () => {}));
            stream.pipe(res);
          },
        );
      });

      // Join recordings into one day, or split one back: runs scripts/merge.mjs.
      server.middlewares.use('/api/merge', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 404;
          return res.end();
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          let args: string[];
          try {
            const req = JSON.parse(body) as { action: 'join' | 'split'; name?: string; ids?: string[]; id?: string };
            const safe = (id: unknown) => typeof id === 'string' && /^[a-z0-9_-]+$/i.test(id);
            if (req.action === 'join' && Array.isArray(req.ids) && req.ids.length >= 2 && req.ids.every(safe)) args = ['join', String(req.name || 'יום').slice(0, 60), ...req.ids];
            else if (req.action === 'split' && safe(req.id)) args = ['split', req.id as string];
            else throw new Error('bad request');
          } catch {
            res.statusCode = 400;
            return res.end();
          }
          execFile(process.execPath, [path.resolve(__dirname, '../scripts/merge.mjs'), ...args], { maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
            res.setHeader('content-type', 'application/json');
            if (err) {
              res.statusCode = 500;
              const reason = /still being transcribed/.test(stderr) ? 'busy' : 'failed';
              return res.end(JSON.stringify({ error: reason }));
            }
            const joined = /joined .* into (\S+)/.exec(stdout)?.[1] ?? null;
            res.end(JSON.stringify({ id: joined }));
          });
        });
      });

      // Everything you marked, in all recordings: saved moments and flags you marked as suspicious.
      server.middlewares.use('/api/marks', (_req, res) => {
        const indexFile = path.join(dataDir, 'index.json');
        const index = fs.existsSync(indexFile) ? (JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { id: string; name: string; recordedAt?: string | null }[]) : [];
        const read = (file: string) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
        const out = index.map((r) => {
          const state = read(path.join(dataDir, r.id, 'state.json')) ?? {};
          const flags = (read(path.join(dataDir, r.id, 'analysis.json'))?.flags ?? []) as { id: string }[];
          const reviews = (state.reviews ?? {}) as Record<string, string>;
          return { id: r.id, name: r.name, recordedAt: r.recordedAt ?? null, moments: state.moments ?? [], suspicious: flags.filter((f) => reviews[f.id] === 'suspicious') };
        });
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(out));
      });

      server.middlewares.use('/api/meta/', (req, res) => {
        const id = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]);
        const metaFile = path.join(dataDir, id, 'meta.json');
        if (req.method !== 'PUT' || !/^[a-z0-9_-]+$/i.test(id) || !fs.existsSync(metaFile)) {
          res.statusCode = 404;
          return res.end();
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const { recordedAt } = JSON.parse(body) as { recordedAt: string | null };
            const meta = { ...JSON.parse(fs.readFileSync(metaFile, 'utf8')), recordedAt };
            fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2));
            const indexFile = path.join(dataDir, 'index.json');
            const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { id: string }[];
            fs.writeFileSync(indexFile, JSON.stringify(index.map((r) => (r.id === id ? { ...r, recordedAt } : r)), null, 2));
            res.statusCode = 204;
          } catch {
            res.statusCode = 400;
          }
          res.end();
        });
      });

      server.middlewares.use('/api/state/', (req, res) => {
        const id = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]);
        if (!/^[a-z0-9_-]+$/i.test(id) || !fs.existsSync(path.join(dataDir, id))) {
          res.statusCode = 404;
          return res.end();
        }
        const file = path.join(dataDir, id, 'state.json');
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            try {
              const state = JSON.parse(body) as { reviews?: Record<string, string>; heard?: [number, number][] };
              fs.writeFileSync(file, body);
              updateIndexCounts(id, state.reviews ?? {}, state.heard ?? []);
              res.statusCode = 204;
            } catch {
              res.statusCode = 400;
            }
            res.end();
          });
          return;
        }
        res.setHeader('content-type', 'application/json');
        res.end(fs.existsSync(file) ? fs.readFileSync(file) : '{"reviews":{},"moments":[]}');
      });
    },
  };
}

// The app serves the prepared recordings straight from ../data (audio, loudness, analysis).
export default defineConfig(({ mode }) =>
  // `vite build --mode copy` makes the shared copy (scripts/export.mjs): plain files that open from a folder, with no
  // server and no data (the export script adds those).
  mode === 'copy'
    ? {
        plugins: [react()],
        base: './',
        publicDir: false,
        build: {
          outDir: 'dist-copy',
          emptyOutDir: true,
          modulePreload: false,
          rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
        },
      }
    : {
        plugins: [react(), stateApi()],
        publicDir: dataDir,
        server: { port: 5178, watch: { ignored: [`${dataDir}/**`] } },
      },
);
