import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClockContext, clockFormatter, formatDuration, formatRecordedDate, getJson, transcriptionView, useRecordingState } from '../lib';
import type { Analysis, Flag, Levels, Moment, RecordingMeta } from '../types';
import { usePlayer } from '../usePlayer';
import { Detail } from './Detail';
import { FlagsPanel } from './FlagsPanel';
import { Overview } from './Overview';
import { TranscriptPanel } from './TranscriptPanel';
import { Transport } from './Transport';
import { TranscriptionBadge } from './Sidebar';
import { TimelineMenu, type MenuTarget } from './TimelineMenu';
import { OFFLINE, audioUrl } from '../offline';

const WINDOW_SECONDS = 90;
/** A flag plays from a moment before it to a moment after it, then stops. */
const LEAD_IN = 3;
const TAIL = 2;
/** A saved moment plays from a few seconds before it. */
const MOMENT_BEFORE = 5;
const MOMENT_AFTER = 10;

export function RecordingView({ meta, onMetaChange, childNames, customWords, analysisVersion, startAt, onSplit }: { meta: RecordingMeta; onMetaChange: () => void; childNames: string[]; customWords: string[]; analysisVersion: number; startAt?: number | null; onSplit?: (id: string) => void }) {
  const player = usePlayer(audioUrl(meta.id));
  const [levels, setLevels] = useState<Levels | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(true);
  const [activeFlagId, setActiveFlagId] = useState<string | null>(null);
  const { reviews, moments, heard, lastPosition, setReview, addMoment, updateMoment, removeMoment, recordListening } = useRecordingState(meta.id, onMetaChange);
  const [resumeDismissed, setResumeDismissed] = useState(false);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [focusKey, setFocusKey] = useState(0);

  useEffect(() => {
    setLevels(null);
    setActiveFlagId(null);
    void getJson<Levels>(`/${meta.id}/levels.json`).then(setLevels);
  }, [meta.id]);

  useEffect(() => {
    void getJson<Analysis>(`/${meta.id}/analysis.json`).then((a) => {
      setAnalysis(a);
      setAnalysisLoading(false);
    });
  }, [meta.id, meta.updatedAt, analysisVersion]);

  const flags = useMemo(() => [...(analysis?.flags ?? [])].sort((a, b) => a.start - b.start), [analysis]);
  const segments = analysis?.segments ?? [];

  const openFlag = useCallback(
    (f: Flag) => {
      setActiveFlagId(f.id);
      player.playRange(f.start - LEAD_IN, f.end + TAIL);
    },
    [player],
  );

  /** A flag clicked on the timeline: show its card and jump to where you clicked. */
  const selectFlag = useCallback(
    (f: Flag, t: number) => {
      setActiveFlagId(f.id);
      setFocusKey((k) => k + 1);
      player.seek(t);
    },
    [player],
  );

  // Track what you listen to: a continuous stretch of playback becomes a "heard" range, saved every 15 s and on pause.
  const listenRef = useRef<{ from: number; last: number } | null>(null);
  const flushListening = useCallback(() => {
    const l = listenRef.current;
    if (l && l.last - l.from >= 1) recordListening([Math.floor(l.from), Math.ceil(l.last)], l.last);
    else if (l) recordListening(null, l.last);
    listenRef.current = null;
  }, [recordListening]);

  useEffect(() => {
    if (!player.playing) {
      flushListening();
      return;
    }
    let lastFlush = Date.now();
    const timer = setInterval(() => {
      const t = player.getTime();
      const l = listenRef.current;
      // A jump (seek) ends the current stretch and starts a new one.
      if (!l || t < l.last - 1 || t > l.last + 3 * player.rate) {
        if (l) flushListening();
        listenRef.current = { from: t, last: t };
      } else l.last = t;
      if (Date.now() - lastFlush > 15000) {
        lastFlush = Date.now();
        const cur = listenRef.current;
        flushListening();
        if (cur) listenRef.current = { from: cur.last, last: cur.last };
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [player.playing, player.getTime, player.rate, flushListening]);

  const openMoment = useCallback((m: Moment) => player.playRange(m.time - MOMENT_BEFORE, m.time + MOMENT_AFTER), [player]);

  // Opened from "הסימונים שלי" with a time: play that moment.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startAt == null || startedRef.current) return;
    startedRef.current = true;
    setResumeDismissed(true);
    player.playRange(startAt - MOMENT_BEFORE, startAt + MOMENT_AFTER);
  }, [startAt, player]);

  const saveMoment = useCallback(() => {
    const m = addMoment(player.getTime());
    setJustSaved(m.id);
  }, [addMoment, player]);

  const jumpFlag = useCallback(
    (dir: 1 | -1) => {
      const t = player.getTime() + LEAD_IN;
      const todo = flags.filter((f) => !reviews[f.id]);
      const pool = todo.length ? todo : flags;
      const next = dir === 1 ? pool.find((f) => f.start > t + 1) : [...pool].reverse().find((f) => f.start < t - 2);
      if (next) openFlag(next);
    },
    [flags, reviews, player, openFlag],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
      const big = e.shiftKey ? 30 : 10;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          player.toggle();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          player.seek(player.getTime() - big);
          break;
        case 'ArrowRight':
          e.preventDefault();
          player.seek(player.getTime() + big);
          break;
        case 'n':
        case 'N':
          jumpFlag(1);
          break;
        case 'p':
        case 'P':
          jumpFlag(-1);
          break;
        case 'm':
        case 'M':
          saveMoment();
          break;
        case 'r':
        case 'R':
          if (activeFlagId) setReview(activeFlagId, 'reviewed');
          break;
        case 's':
        case 'S':
          if (activeFlagId) setReview(activeFlagId, 'suspicious');
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, jumpFlag, activeFlagId, setReview, saveMoment]);

  const analyzed = !!analysis;
  const high = flags.filter((f) => f.severity === 'high' && !reviews[f.id]).length;

  return (
    <ClockContext.Provider value={meta.recordedAt}>
    <div className="recording">
      <header className="rec-head">
        <div>
          <h1>{meta.name.replace(/\.[^.]+$/, '')}</h1>
          <RecordedDate meta={meta} onSaved={onMetaChange} />
          {meta.sources && (
            <p className="rec-sources">
              📅 יום מחובר: {meta.sources.map((s) => s.name.replace(/\.[^.]+$/, '')).join(' + ')}
              {onSplit && !OFFLINE && (
                <button className="ghost" onClick={() => onSplit(meta.id)} title="להחזיר להקלטות נפרדות. הסימונים שלך נשמרים.">
                  פירוק
                </button>
              )}
            </p>
          )}
          <p className="rec-sub">
            {formatDuration(meta.duration)}
            {analyzed ? (
              <>
                {' · '}
                {flags.length} רגעים סומנו
                {high > 0 && <span className="pill high">{high} להאזין קודם</span>}
                <TranscriptionBadge view={transcriptionView(meta)} />
                {heard.length > 0 && <HeardPill heard={heard} duration={meta.duration} />}
                {analysis.transcribed && !analysis.claudeReviewed && <span className="pill">ממתין לקריאה של Claude</span>}
              </>
            ) : (
              <span className="pill">ממתין לניתוח</span>
            )}
          </p>
        </div>
        <div className="kbd-hint" aria-hidden="true">
          <kbd>רווח</kbd> ניגון <kbd>N</kbd>/<kbd>P</kbd> סימון הבא/קודם <kbd>R</kbd> נבדק <kbd>M</kbd> שמירת רגע
        </div>
      </header>

      {menu && (
        <TimelineMenu
          target={menu}
          recordingId={meta.id}
          recordingName={meta.name}
          duration={meta.duration}
          review={menu.flag ? reviews[menu.flag.id] : undefined}
          onClose={() => setMenu(null)}
          onOpenFlag={(f) => {
            setActiveFlagId(f.id);
            setFocusKey((k) => k + 1);
            openFlag(f);
          }}
          onReview={(f, r) => {
            setActiveFlagId(f.id);
            setReview(f.id, r);
            setFocusKey((k) => k + 1);
          }}
          onSaveMoment={(t) => setJustSaved(addMoment(t).id)}
        />
      )}
      <div className="card player-card">
        <Overview
          duration={meta.duration}
          levels={levels}
          flags={flags}
          analyzedUntil={analyzed ? analysis.analyzedUntil : 0}
          getTime={player.getTime}
          onSeek={player.seek}
          activeFlagId={activeFlagId}
          windowSeconds={WINDOW_SECONDS}
          reviews={reviews}
          moments={moments}
          heard={heard}
          sources={meta.sources}
          onMenu={setMenu}
        />
        <Detail levels={levels} flags={flags} duration={meta.duration} windowSeconds={WINDOW_SECONDS} getTime={player.getTime} onSeek={player.seek} reviews={reviews} moments={moments} stopAt={player.stopAt} onSelectFlag={selectFlag} onMenu={setMenu} />
        <Transport player={player} duration={meta.duration} onPrevFlag={() => jumpFlag(-1)} onNextFlag={() => jumpFlag(1)} hasFlags={flags.length > 0} onSaveMoment={saveMoment} />
        {!resumeDismissed && lastPosition > 30 && player.time < 1 && !player.playing && (
          <div className="moment-bar resume">
            עצרת בפעם הקודמת ב־{clockFormatter(meta.recordedAt)(lastPosition)}
            <button
              className="soft"
              onClick={() => {
                setResumeDismissed(true);
                player.seek(lastPosition - 3);
                player.play();
              }}
            >
              ▶ להמשיך משם
            </button>
            <button className="ghost" onClick={() => setResumeDismissed(true)}>
              להתחיל מההתחלה
            </button>
          </div>
        )}
        {player.stopAt !== null && player.playing && (
          <div className="moment-bar">
            מנגן רק את הרגע הזה · ייעצר ב־ {clockFormatter(meta.recordedAt)(player.stopAt)}
            <button className="ghost" onClick={player.clearStop}>
              להמשיך לנגן
            </button>
          </div>
        )}
      </div>

      <div className="panels">
        <FlagsPanel
          flags={flags}
          reviews={reviews}
          activeFlagId={activeFlagId}
          focusKey={focusKey}
          analyzed={analyzed}
          loading={analysisLoading}
          onOpen={openFlag}
          onReview={setReview}
          moments={moments}
          justSaved={justSaved}
          onOpenMoment={openMoment}
          onUpdateMoment={updateMoment}
          onRemoveMoment={removeMoment}
        />
        <TranscriptPanel segments={segments} time={player.time} analyzed={!!analysis?.transcribed} loading={analysisLoading} onSeek={player.seek} childNames={childNames} customWords={customWords} />
      </div>
    </div>
    </ClockContext.Provider>
  );
}

/** The files carry no date, so you set when the recording started; every time in the app then shows the clock. */
function RecordedDate({ meta, onSaved }: { meta: RecordingMeta; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const shown = formatRecordedDate(meta.recordedAt, meta.duration);
  const toLocalInput = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const save = async (value: string | null) => {
    await fetch(`/api/meta/${meta.id}`, { method: 'PUT', body: JSON.stringify({ recordedAt: value ? new Date(value).toISOString() : null }) });
    setEditing(false);
    onSaved();
  };

  if (editing)
    return (
      <form
        className="date-edit"
        onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget).get('start') as string;
          void save(v || null);
        }}
      >
        <label>
          תחילת ההקלטה
          <input name="start" type="datetime-local" defaultValue={meta.recordedAt ? toLocalInput(meta.recordedAt) : ''} autoFocus required />
        </label>
        <button className="soft" type="submit">
          שמירה
        </button>
        {meta.recordedAt && (
          <button className="ghost" type="button" onClick={() => void save(null)}>
            ניקוי
          </button>
        )}
        <button className="ghost" type="button" onClick={() => setEditing(false)}>
          ביטול
        </button>
      </form>
    );

  return (
    <button className={`date-btn ${shown ? '' : 'unset'}`} onClick={() => setEditing(true)} title="מתי ההקלטה התחילה">
      📅 {shown ? `${shown.day} · ${shown.range}` : 'הגדרת תאריך ושעת התחלה'}
    </button>
  );
}

/** How much of the recording you have listened to: a percent, or minutes while it is still under 1%. */
function HeardPill({ heard, duration }: { heard: [number, number][]; duration: number }) {
  const seconds = heard.reduce((a, [s, e]) => a + e - s, 0);
  const percent = Math.min(100, Math.round((seconds / duration) * 100));
  const text = percent >= 1 ? `${percent}%` : seconds < 60 ? 'פחות מדקה' : formatDuration(seconds);
  return (
    <span className="pill heard" title="החלקים ששמעת מסומנים בפס הירוק מתחת לציר הזמן">
      🎧 שמעת {text}
    </span>
  );
}
