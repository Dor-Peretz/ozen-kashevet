import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useClock } from '../lib';
import { SkeletonRows } from './Skeleton';
import type { Segment } from '../types';

interface Props {
  segments: Segment[];
  time: number;
  analyzed: boolean;
  loading: boolean;
  onSeek: (t: number) => void;
  childNames: string[];
  customWords: string[];
}

const LOW_CONF = 0.55;

export function TranscriptPanel({ segments, time, analyzed, loading, onSeek, childNames, customWords }: Props) {
  const nameRe = useMemo(() => namesRegex(childNames), [childNames]);
  const wordRe = useMemo(() => namesRegex(customWords), [customWords]);
  const [query, setQuery] = useState('');
  const [follow, setFollow] = useState(true);
  const [hideSounds, setHideSounds] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    const q = query.trim();
    return segments
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => (!hideSounds || !s.sound) && (!q || s.text.includes(q)));
  }, [segments, query, hideSounds]);

  // Index of the segment being played (binary search on start time).
  const current = useMemo(() => {
    let lo = 0;
    let hi = segments.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (segments[mid].start <= time) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans >= 0 && time <= segments[ans].end + 2 ? ans : -1;
  }, [segments, time]);

  useEffect(() => {
    if (!follow || current < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-i="${current}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [current, follow]);

  if (loading) {
    return (
      <section className="panel">
        <header className="panel-head">
          <h2>תמלול</h2>
        </header>
        <SkeletonRows count={8} lines={1} />
      </section>
    );
  }

  if (!analyzed) {
    return (
      <section className="panel">
        <header className="panel-head">
          <h2>תמלול</h2>
        </header>
        <div className="empty">
          <p className="empty-title">עדיין אין תמלול</p>
          <p>התמלול לעברית רץ על המק שלך, בחלקים של 10 דקות. השורות יופיעו כאן כשהם מוכנים.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>תמלול</h2>
        <label className="toggle">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          <span>לעקוב אחרי הניגון</span>
        </label>
      </header>
      <div className="filters">
        <div className="search">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input dir="auto" placeholder="חיפוש בתמלול…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="חיפוש בתמלול" />
          {query && <span className="search-count">{visible.length}</span>}
        </div>
        <label className="toggle">
          <input type="checkbox" checked={hideSounds} onChange={(e) => setHideSounds(e.target.checked)} />
          <span>הסתרת תיאורי קולות</span>
        </label>
      </div>
      <div className="transcript" ref={listRef} onWheel={() => follow && setFollow(false)}>
        {visible.length === 0 && <div className="empty small"><p>אין תוצאות.</p></div>}
        {visible.map(({ s, i }) => (
          <Line key={i} seg={s} index={i} active={i === current} query={query.trim()} onSeek={onSeek} nameRe={nameRe} wordRe={wordRe} />
        ))}
      </div>
    </section>
  );
}

const Line = memo(function Line({ seg, index, active, query, onSeek, nameRe, wordRe }: { seg: Segment; index: number; active: boolean; query: string; onSeek: (t: number) => void; nameRe: RegExp | null; wordRe: RegExp | null }) {
  const clock = useClock();
  const unclear = seg.conf < LOW_CONF && !seg.sound;
  return (
    <button data-i={index} className={`line ${active ? 'active' : ''} ${unclear ? 'unclear' : ''} ${seg.sound ? 'sound' : ''}`} onClick={() => onSeek(seg.start)} title={unclear ? 'המודל לא היה בטוח בשורה הזו' : undefined}>
      <span className="line-time">{clock(seg.start)}</span>
      <span className="line-text" dir="rtl">
        {seg.sound ? <span className="sound-tag">{seg.text}</span> : query ? highlight(seg.text, query) : highlightWords(seg.text, nameRe, wordRe)}
      </span>
    </button>
  );
});

function highlight(text: string, q: string) {
  if (!q) return text;
  const parts = text.split(q);
  return parts.flatMap((p, i) => (i === 0 ? [p] : [<mark key={i}>{q}</mark>, p]));
}

/** Same matching as the analyzer: the name as a whole word, with optional Hebrew prefixes. */
function namesRegex(names: string[]) {
  if (!names.length) return null;
  const alt = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(^|[^\\u05d0-\\u05ea\\w])([ובהלשכמ]{0,2}(?:${alt}))(?![\\u05d0-\\u05ea\\w])`, 'g');
}

/** Highlights your child's names (purple) and your watch words (yellow) in a transcript line. */
function highlightWords(text: string, nameRe: RegExp | null, wordRe: RegExp | null) {
  const hits: { start: number; end: number; cls: string }[] = [];
  for (const [re, cls] of [[nameRe, 'name-mark'], [wordRe, 'word-mark']] as const) {
    if (!re) continue;
    for (const m of text.matchAll(re)) {
      const start = (m.index ?? 0) + m[1].length;
      hits.push({ start, end: start + m[2].length, cls });
    }
  }
  if (!hits.length) return text;
  hits.sort((a, b) => a.start - b.start);
  const out: (string | React.ReactElement)[] = [];
  let last = 0;
  for (const h of hits) {
    if (h.start < last) continue;
    out.push(text.slice(last, h.start), <mark key={h.start} className={h.cls}>{text.slice(h.start, h.end)}</mark>);
    last = h.end;
  }
  out.push(text.slice(last));
  return out;
}
