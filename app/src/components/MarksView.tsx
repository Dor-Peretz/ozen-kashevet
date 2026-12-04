import { useEffect, useMemo, useState } from 'react';
import { FLAG_TYPES, MOMENT_TAGS, clockFormatter, getJson } from '../lib';
import { SkeletonRows } from './Skeleton';
import type { RecordingMarks, RecordingMeta } from '../types';

type View = 'important' | 'suspicious' | 'recheck' | 'saved';

const TABS: { view: View; label: string }[] = [
  { view: 'important', label: '⭐ חשובים' },
  { view: 'suspicious', label: '🚩 חשודים' },
  { view: 'recheck', label: 'לבדוק שוב' },
  { view: 'saved', label: 'כל השמורים' },
];

const EMPTY: Record<View, string> = {
  important: 'עוד לא סימנתם רגע כ„חשוב”. שמרו רגע (M) ובחרו לו את התגית „חשוב”.',
  suspicious: 'עוד לא סימנתם שום רגע כ„🚩 חשוד”. אפשר לעשות את זה ברשימת הרגעים של כל הקלטה.',
  recheck: 'אין רגעים שמורים עם התגית „לבדוק שוב”.',
  saved: 'עוד לא שמרתם רגעים. תוך כדי האזנה לחצו M או „שמירת רגע”.',
};

interface Row {
  key: string;
  recording: RecordingMarks;
  time: number;
  title: string;
  detail?: string;
  badge?: { label: string; className: string };
}

/** Everything you marked, across all recordings, in one place. A row opens the recording and plays that moment. */
export function MarksView({ recordings }: { recordings: RecordingMeta[] }) {
  const [marks, setMarks] = useState<RecordingMarks[] | null>(null);
  const [view, setView] = useState<View>('important');

  useEffect(() => {
    void getJson<RecordingMarks[]>('/api/marks').then((m) => setMarks(m ?? []));
  }, [recordings]);

  const rows = useMemo(() => {
    const out: Record<View, Row[]> = { important: [], suspicious: [], recheck: [], saved: [] };
    for (const r of marks ?? []) {
      for (const m of r.moments) {
        const row: Row = {
          key: `${r.id}-${m.id}`,
          recording: r,
          time: m.time,
          title: m.note || 'רגע שמור',
          badge: m.tag ? { label: MOMENT_TAGS[m.tag].label, className: `tag ${m.tag} on` } : undefined,
        };
        out.saved.push(row);
        if (m.tag === 'important') out.important.push(row);
        if (m.tag === 'recheck') out.recheck.push(row);
      }
      for (const f of r.suspicious)
        out.suspicious.push({ key: `${r.id}-${f.id}`, recording: r, time: f.start, title: f.title, detail: f.reason, badge: { label: FLAG_TYPES[f.type].label, className: 'flag-type' } });
    }
    return out;
  }, [marks]);

  const shown = rows[view];
  // Grouped by recording, in list order.
  const groups = useMemo(() => {
    const byId = new Map<string, Row[]>();
    for (const row of shown) byId.set(row.recording.id, [...(byId.get(row.recording.id) ?? []), row]);
    return [...byId.values()].map((list) => list.sort((a, b) => a.time - b.time));
  }, [shown]);

  return (
    <div className="recording marks-page">
      <header className="rec-head">
        <div>
          <h1>הסימונים שלי</h1>
          <p className="rec-sub">כל מה שסימנתם בכל ההקלטות, במקום אחד. לחיצה על שורה פותחת את ההקלטה ומנגנת את הרגע.</p>
        </div>
      </header>

      <section className="panel marks-panel">
        <div className="filters">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.view} role="tab" aria-selected={view === t.view} className={view === t.view ? 'on' : ''} onClick={() => setView(t.view)}>
                {t.label}
                {rows[t.view].length > 0 && <span className={`tab-count ${t.view === 'suspicious' ? 'suspect' : ''}`}>{rows[t.view].length}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="flag-list">
          {!marks && <SkeletonRows />}
          {marks && shown.length === 0 && (
            <div className="empty small">
              <p className="empty-title">אין כאן עדיין כלום</p>
              <p>{EMPTY[view]}</p>
            </div>
          )}
          {groups.map((list) => {
            const r = list[0].recording;
            const clock = clockFormatter(r.recordedAt);
            return (
              <div key={r.id} className="marks-group">
                <h3>
                  {r.name.replace(/\.[^.]+$/, '')} <span>{list.length}</span>
                </h3>
                {list.map((row) => (
                  <button key={row.key} className="mark-row" onClick={() => (location.hash = `/${r.id}?t=${row.time}`)} title="פתיחה וניגון">
                    <span className="flag-time">▶ {clock(row.time)}</span>
                    <span className="mark-body">
                      <span className="mark-title" dir="auto">
                        {row.title}
                      </span>
                      {row.detail && <span className="flag-reason">{row.detail}</span>}
                    </span>
                    {row.badge && <span className={row.badge.className}>{row.badge.label}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
