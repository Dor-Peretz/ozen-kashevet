/**
 * The shared copy: a folder made by scripts/export.mjs that someone opens by double-clicking an HTML file, with no
 * server. Everything the app would ask the server for comes from data/data.js instead, and whatever the person marks
 * is kept in this browser (localStorage).
 */
import type { Analysis, Levels, RecordingMarks, RecordingMeta, RecordingState } from './types';

interface OfflineData {
  exportId: string;
  exportedAt: string;
  index: RecordingMeta[];
  settings: { childNames: string[]; customWords: string[] };
  recordings: Record<string, { analysis: Analysis | null; levels: Levels | null }>;
  states: Record<string, RecordingState>;
}

declare global {
  interface Window {
    LISTNER_DATA?: OfflineData;
  }
}

const data = typeof window !== 'undefined' ? window.LISTNER_DATA : undefined;

/** True in the shared copy. Features that need the computer the recordings came from are hidden there. */
export const OFFLINE = !!data;
export const exportedAt = data?.exportedAt ?? null;

const embedded = new Map<string, string>();

/**
 * The single-file copy keeps each recording's audio inside the page, as base64 in
 * <script type="application/octet-stream" id="audio-<id>">. It is turned into a playable file the first time the
 * recording is opened, in pieces so a long recording never needs one huge string.
 */
function embeddedAudio(id: string): string | null {
  const cached = embedded.get(id);
  if (cached) return cached;
  const el = typeof document !== 'undefined' ? document.getElementById(`audio-${id}`) : null;
  if (!el?.textContent) return null;
  const b64 = el.textContent.replace(/\s+/g, '');
  const parts: Uint8Array[] = [];
  const step = 4 * 1024 * 1024; // a multiple of 4 base64 characters
  for (let i = 0; i < b64.length; i += step) {
    const bin = atob(b64.slice(i, i + step));
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    parts.push(bytes);
  }
  el.textContent = ''; // the decoded copy is enough; free the text
  const url = URL.createObjectURL(new Blob(parts as BlobPart[], { type: 'audio/mp4' }));
  embedded.set(id, url);
  return url;
}

export const audioUrl = (id: string) => (OFFLINE ? (embeddedAudio(id) ?? `data/${id}/audio.m4a`) : `/${id}/audio.m4a`);

const key = (name: string) => `listner.copy.${data?.exportId}.${name}`;
const load = <T,>(name: string): T | null => JSON.parse(localStorage.getItem(key(name)) ?? 'null') as T | null;
const store = (name: string, value: unknown) => localStorage.setItem(key(name), JSON.stringify(value));

const stateOf = (id: string): RecordingState => load<RecordingState>(`state.${id}`) ?? data?.states[id] ?? { reviews: {}, moments: [] };

/** The recording list with counts worked out from the marks made in this browser. */
function index(): RecordingMeta[] {
  return (data?.index ?? []).map((r) => {
    const state = stateOf(r.id);
    const flags = data?.recordings[r.id]?.analysis?.flags ?? [];
    const flagCounts = { high: 0, medium: 0, low: 0 };
    for (const f of flags) if (!state.reviews[f.id]) flagCounts[f.severity] += 1;
    const heard = (state.heard ?? []).reduce((s, [a, b]) => s + b - a, 0);
    const recordedAt = load<{ recordedAt: string | null }>(`meta.${r.id}`)?.recordedAt;
    return {
      ...r,
      ...(recordedAt !== undefined ? { recordedAt } : {}),
      flagCounts: data?.recordings[r.id]?.analysis ? flagCounts : null,
      totalFlags: flags.length,
      suspiciousCount: flags.filter((f) => state.reviews[f.id] === 'suspicious').length,
      heardPercent: Math.min(100, Math.round((heard / r.duration) * 100)),
    };
  });
}

function marks(): RecordingMarks[] {
  return index().map((r) => {
    const state = stateOf(r.id);
    const flags = data?.recordings[r.id]?.analysis?.flags ?? [];
    return { id: r.id, name: r.name, recordedAt: r.recordedAt ?? null, moments: state.moments ?? [], suspicious: flags.filter((f) => state.reviews[f.id] === 'suspicious') };
  });
}

const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

/** Answers the app's requests from the bundled data, so the same app code runs with or without a server. */
export function installOfflineFetch() {
  if (!data) return;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^[a-z]+:\/\/[^/]*/i, '').split('?')[0];
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = () => JSON.parse(String(init?.body ?? 'null'));
    let m: RegExpExecArray | null;
    if (path === '/index.json') return json(index());
    if (path === '/api/marks') return json(marks());
    if (path === '/api/settings') {
      if (method === 'PUT') {
        store('settings', { ...(load<OfflineData['settings']>('settings') ?? data.settings), ...(body() as Partial<OfflineData['settings']>) });
        return new Response(null, { status: 204 });
      }
      return json(load('settings') ?? data.settings);
    }
    if ((m = /^\/api\/state\/([\w-]+)$/.exec(path))) {
      if (method === 'PUT') {
        store(`state.${m[1]}`, body());
        return new Response(null, { status: 204 });
      }
      return json(stateOf(m[1]));
    }
    if ((m = /^\/api\/meta\/([\w-]+)$/.exec(path)) && method === 'PUT') {
      store(`meta.${m[1]}`, body());
      return new Response(null, { status: 204 });
    }
    if ((m = /^\/([\w-]+)\/(analysis|levels)\.json$/.exec(path))) {
      const value = data.recordings[m[1]]?.[m[2] as 'analysis' | 'levels'];
      return value ? json(value) : new Response(null, { status: 404 });
    }
    if (path.startsWith('/api/')) return new Response(null, { status: 404 });
    return realFetch(input, init);
  };
}
