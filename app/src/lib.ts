import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { FlagType, Moment, MomentTag, RecordingMeta, RecordingState, ReviewState, Severity } from './types';

export const FLAG_TYPES: Record<FlagType, { label: string; icon: string }> = {
  danger: { label: 'חשש לבטיחות', icon: '🚩' },
  yelling: { label: 'רעש / צעקות', icon: '📢' },
  harsh: { label: 'מילים קשות', icon: '⚠️' },
  crying: { label: 'בכי', icon: '😢' },
  bang: { label: 'חבטה חזקה', icon: '💥' },
  name: { label: 'הילד/ה שלך', icon: '🧒' },
  custom: { label: 'מילים שבחרת', icon: '🔎' },
  sound: { label: 'קולות אחרים', icon: '🔊' },
  unclear: { label: 'דיבור לא ברור', icon: '❔' },
  silence: { label: 'שקט ממושך', icon: '🤫' },
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  high: 'להאזין קודם',
  medium: 'כדאי להאזין',
  low: 'אם יש זמן',
};

export function formatTime(sec: number, withHours = true): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  if (h > 0 || withHours) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h > 0) return m > 0 ? `${h} ש׳ ${m} ד׳` : `${h} ש׳`;
  return `${m} ד׳`;
}

export async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('json')) return null;
  return (await res.json()) as T;
}

/** What you did with a recording (checked flags, saved moments), saved to data/<id>/state.json. */
export function useRecordingState(recordingId: string, onSaved?: () => void) {
  const [state, setState] = useState<RecordingState>({ reviews: {}, moments: [] });
  const loaded = useRef(false);

  useEffect(() => {
    loaded.current = false;
    setState({ reviews: {}, moments: [] });
    void fetch(`/api/state/${recordingId}`)
      .then((r) => r.json() as Promise<RecordingState>)
      .then((s) => {
        // One-time move of checks made before they were saved to disk.
        const legacyKey = `listner.reviews.${recordingId}`;
        const legacy = JSON.parse(localStorage.getItem(legacyKey) ?? '{}') as Record<string, ReviewState>;
        const merged = { ...s, reviews: { ...legacy, ...s.reviews }, moments: s.moments ?? [] };
        setState(merged);
        loaded.current = true;
        if (Object.keys(legacy).length) {
          void save(recordingId, merged);
          localStorage.removeItem(legacyKey);
        }
      });
  }, [recordingId]);

  const update = useCallback(
    (fn: (prev: RecordingState) => RecordingState, refreshList = true) => {
      setState((prev) => {
        const next = fn(prev);
        if (loaded.current) void save(recordingId, next).then(() => refreshList && onSaved?.());
        return next;
      });
    },
    [recordingId, onSaved],
  );

  const setReview = useCallback(
    (flagId: string, review: ReviewState | null) =>
      update((prev) => {
        const reviews = { ...prev.reviews };
        if (review) reviews[flagId] = review;
        else delete reviews[flagId];
        return { ...prev, reviews };
      }),
    [update],
  );

  const addMoment = useCallback(
    (time: number, note = '') => {
      const moment: Moment = { id: `m${Date.now()}`, time: Math.round(time * 10) / 10, note, createdAt: new Date().toISOString() };
      update((prev) => ({ ...prev, moments: [...prev.moments, moment].sort((a, b) => a.time - b.time) }));
      return moment;
    },
    [update],
  );

  const updateMoment = useCallback(
    (id: string, patch: { note?: string; tag?: MomentTag | undefined }) =>
      update((prev) => ({ ...prev, moments: prev.moments.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
    [update],
  );

  /** Remember what you listened to and where you stopped. */
  const recordListening = useCallback(
    (range: [number, number] | null, position: number) =>
      update((prev) => ({ ...prev, lastPosition: Math.round(position), heard: range ? mergeRanges([...(prev.heard ?? []), range]) : prev.heard }), true),
    [update],
  );

  const removeMoment = useCallback((id: string) => update((prev) => ({ ...prev, moments: prev.moments.filter((m) => m.id !== id) })), [update]);

  return { reviews: state.reviews, moments: state.moments, heard: state.heard ?? [], lastPosition: state.lastPosition ?? 0, loaded: loaded.current, setReview, addMoment, updateMoment, removeMoment, recordListening };
}

/** Join overlapping or touching ranges (within 2 s). */
export function mergeRanges(ranges: [number, number][]): [number, number][] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1] + 2) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

export const MOMENT_TAGS: Record<MomentTag, { label: string; color: string }> = {
  important: { label: 'חשוב', color: '--sev-high' },
  recheck: { label: 'לבדוק שוב', color: '--sev-medium' },
  ok: { label: 'תקין', color: '--ok' },
};

function save(recordingId: string, state: RecordingState) {
  return fetch(`/api/state/${recordingId}`, { method: 'PUT', body: JSON.stringify(state) });
}

/** Canvas helper: size the backing store to the element and device pixel ratio. */
export function prepareCanvas(canvas: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Map loudness in dBFS to 0..1 bar height. */
export function dbToHeight(db: number): number {
  return Math.min(1, Math.max(0.02, (db + 65) / 60));
}

/**
 * Turns "seconds into the recording" into what you see. With a known start it shows the clock time
 * (10:42:05), otherwise the position in the file (1:57:00).
 */
export const ClockContext = createContext<string | null | undefined>(null);

export function clockFormatter(recordedAt: string | null | undefined) {
  const start = recordedAt ? new Date(recordedAt).getTime() : null;
  return (sec: number) => {
    if (start === null || Number.isNaN(start)) return formatTime(sec);
    const d = new Date(start + sec * 1000);
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };
}

export function useClock() {
  const recordedAt = useContext(ClockContext);
  return useMemo(() => clockFormatter(recordedAt), [recordedAt]);
}

export function formatRecordedDate(recordedAt: string | null | undefined, duration: number) {
  if (!recordedAt) return null;
  const start = new Date(recordedAt);
  const end = new Date(start.getTime() + duration * 1000);
  const day = start.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const hm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return { day, range: `${hm(start)}–${hm(end)}` };
}

export type TranscriptionView = { kind: 'waiting' | 'running' | 'stopped' | 'done'; label: string; detail: string; percent: number };

/** One clear status per recording: not started, transcribing, stopped partway, or done. */
export function transcriptionView(meta: RecordingMeta): TranscriptionView {
  const t = meta.transcription ?? { state: 'waiting', done: 0, total: 0 };
  const percent = t.total ? Math.round((t.done / t.total) * 100) : 0;
  // A run that hasn't reported for 10 minutes has stopped, even if it never said so.
  const stale = t.state === 'running' && t.updatedAt && Date.now() - new Date(t.updatedAt).getTime() > 10 * 60 * 1000;
  if (t.state === 'done') return { kind: 'done', label: 'תומלל', detail: 'התמלול הסתיים', percent: 100 };
  if (t.state === 'running' && !stale) return { kind: 'running', label: `מתמלל ${percent}%`, detail: `חלק ${t.done + 1} מתוך ${t.total} (כל חלק 10 דקות)`, percent };
  if (t.state === 'stopped' || t.state === 'failed' || stale)
    return { kind: 'stopped', label: `נעצר ב־${percent}%`, detail: 'התמלול לא הסתיים. אפשר להפעיל אותו שוב והוא ימשיך מאותה נקודה.', percent };
  return { kind: 'waiting', label: 'לא התחיל', detail: 'ממתין בתור לתמלול', percent: 0 };
}
