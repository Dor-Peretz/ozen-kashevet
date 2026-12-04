import { useEffect, useRef, useState } from 'react';
import { cssVar, dbToHeight, prepareCanvas, useClock } from '../lib';
import type { Flag, Levels, Moment, RecordingSource, ReviewState } from '../types';
import { MOMENT_TAGS } from '../lib';

interface Props {
  duration: number;
  levels: Levels | null;
  flags: Flag[];
  analyzedUntil: number;
  getTime: () => number;
  onSeek: (t: number) => void;
  activeFlagId: string | null;
  windowSeconds: number;
  reviews: Record<string, ReviewState>;
  moments: Moment[];
  heard: [number, number][];
  sources?: RecordingSource[];
  onMenu: (e: { x: number; y: number; t: number; flag: Flag | null }) => void;
}

/** The whole recording at a glance: loudness, flags and where you are. Click or drag to jump. */
export function Overview({ duration, levels, flags, analyzedUntil, getTime, onSeek, activeFlagId, windowSeconds, reviews, moments, heard, sources, onMenu }: Props) {
  const clock = useClock();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const dragging = useRef(false);

  // Pre-compute the loudest value per pixel column once per size change.
  const columnsRef = useRef<{ width: number; cols: Float32Array } | null>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const prepared = canvas && prepareCanvas(canvas);
      if (prepared) {
        const { ctx, width, height } = prepared;
        const trackH = 10;
        const top = trackH + 6;
        const heardH = 4;
        const waveH = height - top - heardH - 3;
        const mid = top + waveH / 2;
        const barW = 2;
        const gap = 1;
        const n = Math.floor(width / (barW + gap));

        if (levels && (!columnsRef.current || columnsRef.current.width !== n)) {
          const cols = new Float32Array(n);
          const per = levels.db.length / n;
          for (let i = 0; i < n; i++) {
            // Average energy per column, so busy and quiet stretches read differently.
            let power = 0;
            let count = 0;
            const from = Math.floor(i * per);
            const to = Math.max(from + 1, Math.floor((i + 1) * per));
            for (let j = from; j < to && j < levels.db.length; j++, count++) power += 10 ** (levels.db[j] / 10);
            cols[i] = count ? 10 * Math.log10(power / count) : -90;
          }
          columnsRef.current = { width: n, cols };
        }

        const t = getTime();
        const playedX = (t / duration) * width;
        const muted = cssVar('--wave');
        const played = cssVar('--accent');

        // Analysed range: a thin band so you can see how far analysis got.
        if (analyzedUntil < duration) {
          ctx.fillStyle = cssVar('--pending');
          const ax = (analyzedUntil / duration) * width;
          ctx.fillRect(ax, top, width - ax, waveH);
        }

        // Waveform
        const cols = columnsRef.current?.cols;
        for (let i = 0; i < n; i++) {
          const x = i * (barW + gap);
          const h = cols ? dbToHeight(cols[i]) * (waveH - 4) : 2;
          ctx.fillStyle = x < playedX ? played : muted;
          ctx.fillRect(x, mid - h / 2, barW, Math.max(1, h));
        }

        // The window the detail view shows
        const wx = ((t - windowSeconds / 2) / duration) * width;
        const ww = Math.max(4, (windowSeconds / duration) * width);
        ctx.strokeStyle = cssVar('--accent');
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.max(0.5, wx) + 0.5, top + 0.5, ww - 1, waveH - 1);
        ctx.globalAlpha = 1;

        // Flags track (low first so high paints on top)
        const order = { low: 0, medium: 1, high: 2 } as const;
        for (const f of [...flags].sort((a, b) => order[a.severity] - order[b.severity])) {
          const x = (f.start / duration) * width;
          const w = Math.max(3, ((f.end - f.start) / duration) * width);
          // Checked flags turn green; dismissed ones fade.
          const review = reviews[f.id];
          ctx.fillStyle = review === 'reviewed' ? cssVar('--ok') : review === 'suspicious' ? cssVar('--suspect') : review === 'dismissed' ? cssVar('--wave') : cssVar(`--sev-${f.severity}`);
          const active = f.id === activeFlagId;
          ctx.beginPath();
          ctx.roundRect(x, active ? 0 : 2, w, active ? trackH : trackH - 4, 2);
          ctx.fill();
        }

        // What you already listened to: a green strip under the waveform
        ctx.fillStyle = cssVar('--surface-2');
        ctx.fillRect(0, height - heardH, width, heardH);
        ctx.fillStyle = cssVar('--ok');
        for (const [s, e] of heard) ctx.fillRect((s / duration) * width, height - heardH, Math.max(1, ((e - s) / duration) * width), heardH);

        // Your saved moments: pins in the colour of their tag (green if untagged)
        for (const m of moments) {
          ctx.fillStyle = cssVar(m.tag ? MOMENT_TAGS[m.tag].color : '--ok');
          const x = (m.time / duration) * width;
          ctx.fillRect(Math.round(x) - 1, top, 2, waveH);
          ctx.beginPath();
          ctx.arc(x, top + waveH - 4, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Playhead
        ctx.fillStyle = cssVar('--text');
        ctx.fillRect(Math.round(playedX) - 1, top - 2, 2, waveH + 2);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [levels, flags, duration, getTime, activeFlagId, analyzedUntil, windowSeconds, reviews, moments, heard]);

  const timeAt = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, Math.min(duration, ((clientX - rect.left) / rect.width) * duration));
  };

  const ticks = [];
  const step = duration > 4 * 3600 ? 3600 : duration > 3600 ? 1800 : 600;
  for (let s = step; s < duration; s += step) ticks.push(s);

  if (!levels) return <div className="sk sk-wave" aria-busy="true" aria-label="טוען את ציר הזמן…" />;

  return (
    <div className="overview">
      <canvas
        ref={canvasRef}
        className="overview-canvas"
        role="slider"
        aria-label="מיקום בהקלטה"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(getTime())}
        onPointerDown={(e) => {
          if (e.button !== 0) return; // right-click opens the menu instead
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onSeek(timeAt(e.clientX));
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHover({ x: e.clientX - rect.left, t: timeAt(e.clientX) });
          if (dragging.current) onSeek(timeAt(e.clientX));
        }}
        onPointerUp={() => (dragging.current = false)}
        onContextMenu={(e) => {
          e.preventDefault();
          const t = timeAt(e.clientX);
          const slack = (5 / e.currentTarget.getBoundingClientRect().width) * duration;
          const flag = flags.filter((f) => t >= f.start - slack && t <= f.end + slack).sort((a, b) => Math.abs(a.start - t) - Math.abs(b.start - t))[0] ?? null;
          onMenu({ x: e.clientX, y: e.clientY, t, flag });
        }}
        onPointerLeave={() => setHover(null)}
      />
      {sources?.slice(1).map((s) => (
        <div key={s.id} className="source-line" style={{ left: `${(s.offset / duration) * 100}%` }} title={`כאן מתחילה ${s.name.replace(/\.[^.]+$/, '')}`}>
          <span>{s.name.replace(/\.[^.]+$/, '')}</span>
        </div>
      ))}
      {hover && (
        <div className="hover-time" style={{ left: hover.x }}>
          {clock(hover.t)}
        </div>
      )}
      <div className="ticks">
        {ticks.map((s) => (
          <span key={s} style={{ left: `${(s / duration) * 100}%` }}>
            {clock(s).replace(/:00$/, '')}
          </span>
        ))}
      </div>
    </div>
  );
}
