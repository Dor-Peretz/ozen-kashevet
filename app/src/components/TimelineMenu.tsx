import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FLAG_TYPES, useClock } from '../lib';
import type { Flag, ReviewState } from '../types';
import { OFFLINE } from '../offline';

export interface MenuTarget {
  x: number;
  y: number;
  /** Seconds into the recording that was right-clicked */
  t: number;
  /** The flag under the pointer, if any */
  flag: Flag | null;
}

interface Props {
  target: MenuTarget;
  recordingId: string;
  recordingName: string;
  duration: number;
  review?: ReviewState;
  onClose: () => void;
  onOpenFlag: (f: Flag) => void;
  onReview: (f: Flag, r: ReviewState | null) => void;
  onSaveMoment: (t: number) => void;
}

/** Seconds kept before and after a flag when it is exported as a clip. */
const CLIP_PAD = 5;

/** Downloads a piece of the recording as its own small audio file, to send without the whole recording. */
export function downloadClip(recordingId: string, start: number, end: number) {
  const a = document.createElement('a');
  a.href = `/api/clip?id=${encodeURIComponent(recordingId)}&start=${start.toFixed(1)}&end=${end.toFixed(1)}`;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Right-click menu on the timeline: mark the flag there, save a moment, or export a clip. */
export function TimelineMenu({ target, recordingId, duration, review, onClose, onOpenFlag, onReview, onSaveMoment }: Props) {
  const clock = useClock();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: target.x, top: target.y });
  const { flag, t } = target;

  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(target.x, innerWidth - width - 8)), top: Math.max(8, Math.min(target.y, innerHeight - height - 8)) });
  }, [target]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const around = (half: number) => [Math.max(0, t - half), Math.min(duration, t + half)] as const;

  return (
    <div ref={ref} className="ctx-menu" role="menu" style={pos} onContextMenu={(e) => e.preventDefault()}>
      <div className="ctx-head">
        {flag ? (
          <>
            <span className="ctx-title">{flag.title}</span>
            <span className="ctx-sub">
              {FLAG_TYPES[flag.type].label} · {clock(flag.start)}
            </span>
          </>
        ) : (
          <span className="ctx-sub">{clock(t)}</span>
        )}
      </div>

      {flag && (
        <>
          <button role="menuitem" onClick={act(() => onOpenFlag(flag))}>
            ▶ ניגון והצגת הכרטיס
          </button>
          {review !== 'reviewed' && (
            <button role="menuitem" onClick={act(() => onReview(flag, 'reviewed'))}>
              ✓ נבדק
            </button>
          )}
          {review !== 'suspicious' && (
            <button role="menuitem" className="suspect" onClick={act(() => onReview(flag, 'suspicious'))}>
              🚩 חשוד
            </button>
          )}
          {review !== 'dismissed' && (
            <button role="menuitem" onClick={act(() => onReview(flag, 'dismissed'))}>
              דחייה
            </button>
          )}
          {review && (
            <button role="menuitem" onClick={act(() => onReview(flag, null))}>
              ↺ להחזיר לבדיקה
            </button>
          )}
          <hr />
        </>
      )}

      <button role="menuitem" onClick={act(() => onSaveMoment(t))}>
        🔖 שמירת רגע כאן
      </button>
      {!OFFLINE && (
        <>
      <hr />
      <div className="ctx-label">ייצוא קטע (קובץ שמע קטן לשליחה)</div>
      {flag && (
        <button role="menuitem" onClick={act(() => downloadClip(recordingId, Math.max(0, flag.start - CLIP_PAD), Math.min(duration, flag.end + CLIP_PAD)))}>
          ⬇ הקטע המסומן ({Math.round(flag.end - flag.start + 2 * CLIP_PAD)} שנ׳)
        </button>
      )}
      <button role="menuitem" onClick={act(() => downloadClip(recordingId, ...around(30)))}>
        ⬇ דקה סביב הנקודה
      </button>
      <button role="menuitem" onClick={act(() => downloadClip(recordingId, ...around(150)))}>
        ⬇ 5 דקות סביב הנקודה
      </button>
        </>
      )}
    </div>
  );
}
