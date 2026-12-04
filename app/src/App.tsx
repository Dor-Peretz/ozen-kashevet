import { useCallback, useEffect, useState } from 'react';
import { RecordingView } from './components/RecordingView';
import { Footer } from './components/Footer';
import { Sidebar } from './components/Sidebar';
import { AppSkeleton } from './components/Skeleton';
import { MarksView } from './components/MarksView';
import { getJson } from './lib';
import type { RecordingMeta } from './types';

/** #/rec001 opens a recording, #/rec001?t=476 plays that moment, #/marks shows all your marks. */
const parseHash = () => {
  const [id, query] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('?');
  const t = new URLSearchParams(query ?? '').get('t');
  return { id: id || null, t: t !== null && !Number.isNaN(Number(t)) ? Number(t) : null };
};

export default function App() {
  const [recordings, setRecordings] = useState<RecordingMeta[] | null>(null);
  const [route, setRoute] = useState(parseHash);
  const selectedId = route.id;
  const [settings, setSettings] = useState<{ childNames: string[]; customWords: string[] }>({ childNames: [], customWords: [] });
  const [analysisVersion, setAnalysisVersion] = useState(0);

  const load = useCallback(() => void getJson<RecordingMeta[]>('/index.json').then((r) => r && setRecordings(r)), []);

  useEffect(() => {
    void getJson<{ childNames: string[]; customWords?: string[] }>('/api/settings').then((s) => s && setSettings({ childNames: s.childNames ?? [], customWords: s.customWords ?? [] }));
  }, []);

  const saveSettings = async (update: { childNames?: string[]; customWords?: string[] }) => {
    await fetch('/api/settings', { method: 'PUT', body: JSON.stringify(update) });
    setSettings((s) => ({ ...s, ...update }));
    load();
    setAnalysisVersion((v) => v + 1);
  };

  useEffect(() => {
    // Refresh the list while analysis runs in the background, so new results appear on their own.
    load();
    const timer = setInterval(load, 15000);
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => {
      clearInterval(timer);
      window.removeEventListener('hashchange', onHash);
    };
  }, [load]);

  const select = (id: string) => {
    location.hash = `/${id}`;
  };

  /** Joins recordings into one day, or splits one back. Returns an error text, or null. */
  const merge = async (body: { action: 'join'; name: string; ids: string[] } | { action: 'split'; id: string }) => {
    const res = await fetch('/api/merge', { method: 'POST', body: JSON.stringify(body) });
    const out = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok) return out.error === 'busy' ? 'אחת ההקלטות עדיין בתמלול. אפשר לחבר אותה כשהתמלול יסתיים.' : 'החיבור לא הצליח.';
    load();
    location.hash = `/${body.action === 'join' ? out.id : ''}`;
    return null;
  };

  if (!recordings) return <AppSkeleton />;

  const showMarks = selectedId === 'marks';
  const meta = recordings.find((r) => r.id === selectedId) ?? recordings[0];

  return (
    <div className="app">
      <Sidebar recordings={recordings} selectedId={showMarks ? 'marks' : (meta?.id ?? null)} onSelect={select} onMerge={merge} childNames={settings.childNames} customWords={settings.customWords} onSaveSettings={saveSettings} />
      <main className="main">
        {showMarks ? (
          <MarksView recordings={recordings} />
        ) : meta ? (
          <RecordingView
            key={`${meta.id}@${route.t ?? ''}`}
            meta={meta}
            onMetaChange={load}
            childNames={settings.childNames}
            customWords={settings.customWords}
            analysisVersion={analysisVersion}
            startAt={meta.id === selectedId ? route.t : null}
            onSplit={(id) => {
              if (confirm('לפרק את היום חזרה להקלטות נפרדות? הסימונים שלך יישמרו בהקלטות המקוריות.')) void merge({ action: 'split', id });
            }}
          />
        ) : (
          <div className="empty">
            <p className="empty-title">עדיין אין הקלטות</p>
            <p>
              שימו קבצי שמע בתיקייה <code>recordings/</code> והריצו <code dir="ltr">node scripts/prepare.mjs</code>.
            </p>
          </div>
        )}
        <Footer />
      </main>
    </div>
  );
}
