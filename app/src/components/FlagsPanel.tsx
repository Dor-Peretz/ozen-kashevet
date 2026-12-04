import { useEffect, useMemo, useRef, useState } from 'react';
import { FLAG_TYPES, MOMENT_TAGS, SEVERITY_LABEL, useClock } from '../lib';
import { SkeletonRows } from './Skeleton';
import type { Flag, FlagType, Moment, MomentTag, ReviewState, Severity } from '../types';

interface Props {
  flags: Flag[];
  reviews: Record<string, ReviewState>;
  activeFlagId: string | null;
  /** Changes each time a flag is picked or marked from the timeline, so its card is brought into view. */
  focusKey?: number;
  analyzed: boolean;
  loading: boolean;
  onOpen: (f: Flag) => void;
  onReview: (id: string, state: ReviewState | null) => void;
  moments: Moment[];
  justSaved: string | null;
  onOpenMoment: (m: Moment) => void;
  onUpdateMoment: (id: string, patch: { note?: string; tag?: MomentTag }) => void;
  onRemoveMoment: (id: string) => void;
}

type View = 'todo' | 'suspicious' | 'checked' | 'saved';

const REVIEW_LABEL: Record<ReviewState, string> = { reviewed: '✓ נבדק', dismissed: 'נדחה', suspicious: '🚩 חשוד' };

export function FlagsPanel({ flags, reviews, activeFlagId, focusKey, analyzed, loading, onOpen, onReview, moments, justSaved, onOpenMoment, onUpdateMoment, onRemoveMoment }: Props) {
  const clock = useClock();
  const [view, setView] = useState<View>('todo');
  const [types, setTypes] = useState<Set<FlagType>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    const c = new Map<FlagType, number>();
    for (const f of flags) c.set(f.type, (c.get(f.type) ?? 0) + 1);
    return c;
  }, [flags]);

  const inView = (f: Flag) => {
    const r = reviews[f.id];
    if (view === 'todo') return !r;
    if (view === 'suspicious') return r === 'suspicious';
    return r === 'reviewed' || r === 'dismissed';
  };
  const shown = flags.filter((f) => inView(f) && (types.size === 0 || types.has(f.type)));
  const done = flags.filter((f) => reviews[f.id]).length;
  const suspicious = flags.filter((f) => reviews[f.id] === 'suspicious').length;
  const checked = done - suspicious;
  const left = flags.length - done;
  const leftPercent = flags.length ? Math.round((left / flags.length) * 100) : 0;

  // After saving a moment, show it so a note can be typed straight away.
  useEffect(() => {
    if (!justSaved) return;
    setView('saved');
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLInputElement>(`[data-moment="${justSaved}"] input`)?.focus());
  }, [justSaved]);

  // The picked flag's card: switch to the tab that holds it, clear filters that hide it, then scroll to it.
  useEffect(() => {
    const f = flags.find((x) => x.id === activeFlagId);
    if (!f) return;
    const r = reviews[f.id];
    setView(!r ? 'todo' : r === 'suspicious' ? 'suspicious' : 'checked');
    setTypes((t) => (t.size && !t.has(f.type) ? new Set() : t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFlagId, focusKey]);

  useEffect(() => {
    requestAnimationFrame(() => listRef.current?.querySelector('.flag.active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, [activeFlagId, view, focusKey]);

  if (loading) {
    return (
      <section className="panel">
        <header className="panel-head">
          <h2>רגעים לבדיקה</h2>
        </header>
        <SkeletonRows />
      </section>
    );
  }

  if (!analyzed && moments.length === 0 && !justSaved) {
    return (
      <section className="panel">
        <header className="panel-head">
          <h2>רגעים לבדיקה</h2>
        </header>
        <div className="empty">
          <div className="spinner" aria-hidden="true" />
          <p className="empty-title">עדיין לא נותח</p>
          <p>ציר הזמן כבר מציג את עוצמת הקול. הסימונים יופיעו כאן אחרי שההקלטה תנותח.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>רגעים לבדיקה</h2>
        <div className="progress" title={`נבדקו ${done} מתוך ${flags.length}. נשארו ${left}.`}>
          <span className="progress-left">{left === 0 ? (flags.length ? 'הכול נבדק' : '') : `נשאר ${leftPercent}% לבדוק`}</span>
          <div className="progress-bar">
            <div style={{ width: `${flags.length ? (done / flags.length) * 100 : 0}%` }} />
          </div>
          <span>
            {left}/{flags.length}
          </span>
        </div>
      </header>

      <div className="filters">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={view === 'todo'} className={view === 'todo' ? 'on' : ''} onClick={() => setView('todo')}>
            לבדיקה
          </button>
          <button role="tab" aria-selected={view === 'suspicious'} className={view === 'suspicious' ? 'on' : ''} onClick={() => setView('suspicious')} title="מה שסימנת כחשוד, כדי לחזור אליו">
            חשודים{suspicious > 0 && <span className="tab-count suspect">{suspicious}</span>}
          </button>
          <button role="tab" aria-selected={view === 'checked'} className={view === 'checked' ? 'on' : ''} onClick={() => setView('checked')} title="כל מה שכבר בדקת. לחיצה על שורה מנגנת אותה שוב.">
            נבדקו{checked > 0 && <span className="tab-count">{checked}</span>}
          </button>
          <button role="tab" aria-selected={view === 'saved'} className={view === 'saved' ? 'on' : ''} onClick={() => setView('saved')}>
            שמורים{moments.length > 0 && <span className="tab-count">{moments.length}</span>}
          </button>
        </div>
        {view !== 'saved' && (
        <div className="chips">
          {(Object.keys(FLAG_TYPES) as FlagType[])
            .filter((t) => counts.get(t))
            .map((t) => (
              <button
                key={t}
                className={`chip ${types.has(t) ? 'on' : ''}`}
                aria-pressed={types.has(t)}
                onClick={() =>
                  setTypes((prev) => {
                    const next = new Set(prev);
                    if (next.has(t)) next.delete(t);
                    else next.add(t);
                    return next;
                  })
                }
              >
                <span aria-hidden="true">{FLAG_TYPES[t].icon}</span> {FLAG_TYPES[t].label}
                <span className="chip-count">{counts.get(t)}</span>
              </button>
            ))}
        </div>
        )}
      </div>

      <div className={`flag-list view-${view}`} ref={listRef}>
        {view === 'saved' ? (
          <>
            {moments.length === 0 && (
              <div className="empty small">
                <p className="empty-title">אין רגעים שמורים</p>
                <p>
                  לחצו <kbd>M</kbd> או „שמירת רגע” תוך כדי האזנה כדי לשמור נקודה ולהוסיף הערה.
                </p>
              </div>
            )}
            {moments.map((m) => (
              <div key={m.id} className="moment" data-moment={m.id}>
                <button className="flag-time" onClick={() => onOpenMoment(m)} title="ניגון הרגע הזה">
                  ▶ {clock(m.time)}
                </button>
                <input dir="auto" placeholder="הוספת הערה…" defaultValue={m.note} onBlur={(e) => e.target.value !== m.note && onUpdateMoment(m.id, { note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label="הערה" />
                <div className="tag-picker" role="group" aria-label="תגית">
                  {(Object.keys(MOMENT_TAGS) as MomentTag[]).map((t) => (
                    <button
                      key={t}
                      className={`tag ${t} ${m.tag === t ? 'on' : ''}`}
                      aria-pressed={m.tag === t}
                      title={MOMENT_TAGS[t].label}
                      onClick={() => onUpdateMoment(m.id, { tag: m.tag === t ? undefined : t })}
                    >
                      {MOMENT_TAGS[t].label}
                    </button>
                  ))}
                </div>
                <button className="ghost" onClick={() => onRemoveMoment(m.id)} title="מחיקת הרגע">
                  מחיקה
                </button>
              </div>
            ))}
          </>
        ) : (
          <>
        {shown.length === 0 && (
          <div className="empty small">
            <p className="empty-title">{EMPTY[flags.length === 0 ? 'none' : view].title}</p>
            <p>{EMPTY[flags.length === 0 ? 'none' : view].text}</p>
          </div>
        )}
        {shown.map((f) => (
          <FlagRow key={f.id} flag={f} state={reviews[f.id]} active={f.id === activeFlagId} onOpen={onOpen} onReview={onReview} />
        ))}
          </>
        )}
      </div>
    </section>
  );
}

function FlagRow({ flag, state, active, onOpen, onReview }: { flag: Flag; state?: ReviewState; active: boolean; onOpen: (f: Flag) => void; onReview: (id: string, s: ReviewState | null) => void }) {
  const clock = useClock();
  return (
    <article className={`flag sev-${flag.severity} ${active ? 'active' : ''} ${state ?? ''}`}>
      <button className="flag-main" onClick={() => onOpen(flag)} title={SEVERITY_LABEL[flag.severity as Severity]}>
        <span className="flag-time">{clock(flag.start)}</span>
        <span className="flag-body">
          <span className="flag-title">
            <span className="sev-dot" aria-label={SEVERITY_LABEL[flag.severity]} />
            {flag.title}
            <span className="flag-type">{FLAG_TYPES[flag.type].label}</span>
          </span>
          <span className="flag-reason">{flag.reason}</span>
          {flag.quote && (
            <span className="flag-quote" dir="auto">
              “{flag.quote}”
            </span>
          )}
        </span>
      </button>
      <div className="flag-actions">
        {state ? (
          <>
            <span className={`review-state ${state}`}>{REVIEW_LABEL[state]}</span>
            {state === 'suspicious' && (
              <button className="soft" onClick={() => onReview(flag.id, 'reviewed')} title="בדקתי שוב והכול בסדר">
                ✓ בסדר
              </button>
            )}
            {state !== 'suspicious' && (
              <button className="ghost" onClick={() => onReview(flag.id, 'suspicious')} title="להעביר לחשודים">
                🚩 חשוד
              </button>
            )}
            <button className="ghost" onClick={() => onReview(flag.id, null)} title="להחזיר לרשימת הבדיקה">
              ביטול
            </button>
          </>
        ) : (
          <>
            <button className="ghost" onClick={() => onReview(flag.id, 'dismissed')} title="לא מדאיג">
              דחייה
            </button>
            <button className="ghost suspect-btn" onClick={() => onReview(flag.id, 'suspicious')} title="לחזור לזה אחר כך (S)">
              🚩 חשוד
            </button>
            <button className="soft" onClick={() => onReview(flag.id, 'reviewed')} title="האזנתי (R)">
              ✓ נבדק
            </button>
          </>
        )}
      </div>
    </article>
  );
}

const EMPTY: Record<View | 'none', { title: string; text: string }> = {
  none: { title: 'לא סומן כלום', text: 'שום דבר בהקלטה הזו לא בלט.' },
  todo: { title: 'הכול נבדק 🎉', text: 'מה שבדקת נמצא ב„נבדקו”, ומה שסימנת כחשוד ב„חשודים”.' },
  suspicious: { title: 'אין חשודים', text: 'סמנו רגע כ„🚩 חשוד” (או מקש S) כדי לחזור אליו אחר כך.' },
  checked: { title: 'עוד לא נבדק כלום', text: 'כל רגע שתסמנו כנבדק או תדחו יופיע כאן, ואפשר ללחוץ עליו כדי לשמוע שוב.' },
  saved: { title: '', text: '' },
};
