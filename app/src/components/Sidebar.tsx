import { useState } from 'react';
import { formatDuration, formatRecordedDate, transcriptionView } from '../lib';
import { WordList } from './WordList';
import { OFFLINE } from '../offline';
import { Logo } from './Logo';
import type { RecordingMeta } from '../types';

interface Props {
  recordings: RecordingMeta[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  childNames: string[];
  customWords: string[];
  onSaveSettings: (update: { childNames?: string[]; customWords?: string[] }) => Promise<void>;
  onMerge: (body: { action: 'join'; name: string; ids: string[] }) => Promise<string | null>;
}

export function Sidebar({ recordings, selectedId, onSelect, childNames, customWords, onSaveSettings, onMerge }: Props) {
  // Joining recordings into one day: pick them, name the day, join.
  const [joining, setJoining] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [dayName, setDayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const stopJoining = () => {
    setJoining(false);
    setPicked([]);
    setDayName('');
    setJoinError(null);
  };
  const join = async () => {
    setBusy(true);
    setJoinError(null);
    // Keep the recordings in the order they appear in the list (their recording order).
    const ids = recordings.map((r) => r.id).filter((id) => picked.includes(id));
    const error = await onMerge({ action: 'join', name: dayName.trim() || 'יום', ids });
    setBusy(false);
    if (error) setJoinError(error);
    else stopJoining();
  };
  const totalHours = recordings.reduce((s, r) => s + r.duration, 0) / 3600;
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo />
        <div>
          <div className="brand-name">אוזן קשבת</div>
          <div className="brand-tagline">מקשיבים בשבילכם, אתם מחליטים</div>
          <div className="brand-sub">
            {recordings.length} הקלטות · {totalHours.toFixed(1)} שעות
          </div>
        </div>
      </div>

      <div className="side-actions">
        <button className={`side-link ${selectedId === 'marks' ? 'on' : ''}`} onClick={() => onSelect('marks')} aria-current={selectedId === 'marks'}>
          ⭐ הסימונים שלי
        </button>
        {!OFFLINE && <button className={`side-link ${joining ? 'on' : ''}`} onClick={() => (joining ? stopJoining() : setJoining(true))} title="לחבר כמה הקלטות של אותו יום להקלטה אחת">
          📅 חיבור הקלטות ליום
        </button>}
      </div>

      {joining && (
        <div className="join-box">
          <p>בחרו את ההקלטות של אותו יום, לפי הסדר. הן יתנגנו ברצף כהקלטה אחת, עם כל הסימונים שלכם.</p>
          <input value={dayName} onChange={(e) => setDayName(e.target.value)} placeholder="שם היום, למשל: יום ראשון 1.12" aria-label="שם היום" />
          {joinError && <p className="join-error">{joinError}</p>}
          <div className="join-actions">
            <button className="ghost" onClick={stopJoining}>
              ביטול
            </button>
            <button className="soft" disabled={picked.length < 2 || busy} onClick={() => void join()}>
              {busy ? 'מחבר…' : `חיבור ${picked.length || ''} הקלטות`}
            </button>
          </div>
        </div>
      )}

      <nav className="rec-list" aria-label="הקלטות">
        {recordings.map((r) => {
          const c = r.flagCounts;
          const isPicked = picked.includes(r.id);
          return (
            <button
              key={r.id}
              className={`rec-item ${r.id === selectedId && !joining ? 'on' : ''} ${joining && isPicked ? 'picked' : ''}`}
              onClick={() => (joining ? setPicked((p) => (isPicked ? p.filter((x) => x !== r.id) : [...p, r.id])) : onSelect(r.id))}
              aria-current={r.id === selectedId}
              aria-pressed={joining ? isPicked : undefined}
            >
              <div className="rec-item-top">
                <span className="rec-name">
                  {joining && <span className="pick-box" aria-hidden="true">{isPicked ? '☑' : '☐'}</span>}
                  {r.sources && <span aria-hidden="true">📅 </span>}
                  {r.name.replace(/\.[^.]+$/, '')}
                </span>
                <span className="rec-dur">{formatDuration(r.duration)}</span>
              </div>
              {r.sources && <div className="rec-date">{r.sources.length} הקלטות ברצף</div>}
              {r.recordedAt && <div className="rec-date">{formatRecordedDate(r.recordedAt, r.duration)?.day}</div>}
              <div className="rec-item-bottom">
                <TranscriptionBadge view={transcriptionView(r)} />
                {c && c.high + c.medium + c.low > 0 && (
                  <>
                    {c.high > 0 && <span className="count high">{c.high}</span>}
                    {c.medium > 0 && <span className="count medium">{c.medium}</span>}
                    {c.low > 0 && <span className="count low">{c.low}</span>}
                  </>
                )}
                {r.suspiciousCount ? <span className="status suspect">🚩 {r.suspiciousCount === 1 ? 'חשוד אחד' : `${r.suspiciousCount} חשודים`}</span> : null}
                {r.heardPercent ? <span className="status heard">🎧 {r.heardPercent}%</span> : null}
                {c && c.high + c.medium + c.low === 0 && <span className="status ok">{r.totalFlags ? '✓ הכול נבדק' : 'לא סומן כלום'}</span>}
              </div>
            </button>
          );
        })}
      </nav>

      <div className="watch-lists">
        <WordList
          title="🧒 הילד/ה שלי"
          editTitle="🧒 שם וכינויים"
          emptyText="הוסיפו את שם הילד/ה וכינויים, ונסמן כל פעם שהשם נאמר"
          hint="התמלול לפעמים כותב שם בצורה אחרת. כדאי להוסיף גם כתיב אחר וכינויים (למשל: נועה, נועל׳ה, נוני)."
          placeholder="שם או כינוי…"
          tone="name"
          words={childNames}
          onSave={(childNames) => onSaveSettings({ childNames })}
        />
        <WordList
          title="🔎 מילים למעקב"
          editTitle="🔎 מילים וביטויים למעקב"
          emptyText="הוסיפו מילים או ביטויים שתרצו שנסמן בכל פעם שהם נאמרים"
          hint="כל מילה או ביטוי שתוסיפו יסומנו בכל ההקלטות (למשל: מכה, עונש, אל תספרי). אפשר להוסיף כמה בבת אחת, מופרדים בפסיק."
          placeholder="מילה או ביטוי…"
          tone="word"
          words={customWords}
          onSave={(customWords) => onSaveSettings({ customWords })}
        />
      </div>

      <div className="legend">
        <div><span className="dot high" /> להאזין קודם</div>
        <div><span className="dot medium" /> כדאי להאזין</div>
        <div><span className="dot low" /> אם יש זמן</div>
        <ThemeToggle />
      </div>
    </aside>
  );
}

type Theme = 'light' | 'dark';

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
  const choose = (t: Theme) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('listner.theme', t);
    setTheme(t);
  };
  return (
    <div className="theme-toggle" role="group" aria-label="מצב תצוגה">
      <button className={theme === 'light' ? 'on' : ''} aria-pressed={theme === 'light'} onClick={() => choose('light')}>
        ☀️ מואר
      </button>
      <button className={theme === 'dark' ? 'on' : ''} aria-pressed={theme === 'dark'} onClick={() => choose('dark')}>
        🌙 חשוך
      </button>
    </div>
  );
}

export function TranscriptionBadge({ view }: { view: ReturnType<typeof transcriptionView> }) {
  return (
    <span className={`tx-badge ${view.kind}`} title={view.detail}>
      {view.kind === 'running' && <span className="tx-spin" aria-hidden="true" />}
      {view.kind === 'done' && '✓ '}
      {view.kind === 'stopped' && '⚠ '}
      {view.kind === 'waiting' && '⏸ '}
      {view.label}
    </span>
  );
}
