import { useEffect, useRef } from 'react';
import { MOMENT_TAGS, cssVar, dbToHeight, prepareCanvas, useClock } from '../lib';
import type { Flag, Levels, Moment, ReviewState } from '../types';

interface Props {
  levels: Levels | null;
  flags: Flag[];
  duration: number;
  windowSeconds: number;
  getTime: () => number;
  onSeek: (t: number) => void;
  reviews: Record<string, ReviewState>;
  moments: Moment[];
  stopAt: number | null;
  /** Click on a flag: show its card (and jump there). */
  onSelectFlag: (f: Flag, t: number) => void;
  /** Right-click: open the menu for this point (and the flag under it, if any). */
  onMenu: (e: { x: number; y: number; t: number; flag: Flag | null }) => void;
}

/** A close-up around the playhead. The playhead stays centred and the sound scrolls past it. */
export function Detail({ levels, flags, duration, windowSeconds, getTime, onSeek, reviews, moments, stopAt, onSelectFlag, onMenu }: Props) {
  const clock = useClock();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const prepared = canvas && prepareCanvas(canvas);
      if (prepared && levels) {
        const { ctx, width, height } = prepared;
        const labelH = 18;
        const waveH = height - labelH;
        const mid = waveH / 2;
        const t = getTime();
        const start = t - windowSeconds / 2;
        const pxPerSec = width / windowSeconds;
        const xOf = (s: number) => (s - start) * pxPerSec;

        // Flag regions
        for (const f of flags) {
          if (f.end < start || f.start > start + windowSeconds) continue;
          const x = xOf(f.start);
          const w = Math.max(4, (f.end - f.start) * pxPerSec);
          const review = reviews[f.id];
          ctx.fillStyle = review === 'reviewed' ? cssVar('--ok') : review === 'suspicious' ? cssVar('--suspect') : review === 'dismissed' ? cssVar('--wave') : cssVar(`--sev-${f.severity}`);
          ctx.globalAlpha = 0.14;
          ctx.fillRect(x, 0, w, waveH);
          ctx.globalAlpha = 1;
          ctx.fillRect(x, 0, w, 3);
        }

        // Grid + labels: every 10 s, or wider apart when the screen is narrow, so labels never touch.
        ctx.font = '11px -apple-system, system-ui, sans-serif';
        ctx.textAlign = 'center';
        const labelW = ctx.measureText(clock(0)).width + 16;
        const gridStep = [10, 15, 30, 45, 90].find((g) => g * pxPerSec >= labelW) ?? 90;
        for (let s = Math.ceil(start / gridStep) * gridStep; s < start + windowSeconds; s += gridStep) {
          if (s < 0 || s > duration) continue;
          const x = xOf(s);
          ctx.fillStyle = cssVar('--grid');
          ctx.fillRect(Math.round(x), 0, 1, waveH);
          ctx.fillStyle = cssVar('--muted');
          ctx.fillText(clock(s), x, height - 4);
        }

        // Bars, one per level sample (0.1 s)
        const step = 1 / levels.perSecond;
        const barW = Math.max(1, step * pxPerSec - 1);
        const first = Math.max(0, Math.floor(start * levels.perSecond));
        const last = Math.min(levels.db.length - 1, Math.ceil((start + windowSeconds) * levels.perSecond));
        const wave = cssVar('--wave-strong');
        const played = cssVar('--accent');
        for (let i = first; i <= last; i++) {
          const s = i * step;
          const x = xOf(s);
          const h = dbToHeight(levels.db[i]) * (waveH - 8);
          ctx.fillStyle = s <= t ? played : wave;
          ctx.fillRect(x, mid - h / 2, barW, Math.max(1, h));
        }

        // Saved moments
        ctx.textAlign = 'left';
        for (const m of moments) {
          if (m.time < start || m.time > start + windowSeconds) continue;
          const x = xOf(m.time);
          ctx.fillStyle = cssVar(m.tag ? MOMENT_TAGS[m.tag].color : '--ok');
          ctx.fillRect(Math.round(x) - 1, 0, 2, waveH);
          ctx.beginPath();
          ctx.arc(x, 6, 5, 0, Math.PI * 2);
          ctx.fill();
          if (m.note) ctx.fillText(m.note.slice(0, 40), x + 8, 10);
        }

        // Where a single moment will stop
        if (stopAt !== null && stopAt > start && stopAt < start + windowSeconds) {
          const x = xOf(stopAt);
          ctx.fillStyle = cssVar('--muted');
          for (let y = 0; y < waveH; y += 6) ctx.fillRect(Math.round(x), y, 1, 3);
        }

        // Centre playhead
        ctx.fillStyle = cssVar('--text');
        ctx.fillRect(Math.round(width / 2) - 1, 0, 2, waveH);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [levels, flags, duration, windowSeconds, getTime, reviews, moments, stopAt, clock]);

  /** The time under the pointer and the flag there (flags narrower than a few pixels count a little wider). */
  const hit = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = getTime() - windowSeconds / 2 + ((e.clientX - rect.left) / rect.width) * windowSeconds;
    const slack = (4 / rect.width) * windowSeconds;
    const under = flags.filter((f) => t >= f.start - slack && t <= f.end + slack);
    // The shortest one wins, so a small flag inside a long one can still be picked.
    const flag = under.sort((a, b) => a.end - a.start - (b.end - b.start))[0] ?? null;
    return { t, flag };
  };

  if (!levels) return <div className="sk sk-wave detail" aria-busy="true" />;

  return (
    <canvas
      ref={canvasRef}
      className="detail-canvas"
      aria-label="תקריב של הקול סביב נקודת הניגון"
      onClick={(e) => {
        const { t, flag } = hit(e);
        if (flag) onSelectFlag(flag, t);
        else onSeek(t);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        const { t, flag } = hit(e);
        onMenu({ x: e.clientX, y: e.clientY, t, flag });
      }}
      onMouseMove={(e) => (e.currentTarget.style.cursor = hit(e).flag ? 'pointer' : 'crosshair')}
    />
  );
}
